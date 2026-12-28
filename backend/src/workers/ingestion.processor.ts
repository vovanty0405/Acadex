import {
  Prisma,
  type AccessScope,
  type DocumentStatus,
  type DocumentType,
  type PrismaClient,
} from '@prisma/client';
import { logger } from '../config/logger';
import type {
  IngestionStage,
  ProgressPublisher,
  ScopeCacheInvalidator,
} from '../modules/documents/progress.pubsub';
import {
  EmbeddingRateLimitError,
  EmbeddingTransientError,
} from '../shared/ai/embedding.provider';
import { toPgVectorLiteral } from '../shared/utils/vector-math';
import type { DocumentChunkDraft } from './chunkers/chunker.interface';
import { chunkRegulationDocument } from './chunkers/regulation.chunker';
import { chunkSlideDocument } from './chunkers/slide.chunker';
import type { EmbeddingBatcher } from './embedding.batcher';
import { resolveDocumentParser } from './parsers/parser.factory';
import type { DocumentParser } from './parsers/parser.interface';

export interface DocumentForIngestion {
  id: string;
  title: string;
  storagePath: string;
  mimeType: string;
  docType: DocumentType;
  accessScope: AccessScope;
  facultyId: string | null;
  courseId: string | null;
  version: number;
}

export interface ChunkWithEmbedding extends DocumentChunkDraft {
  embedding: number[] | null;
}

export interface IngestionDocumentStore {
  findDocumentForIngestion(documentId: string): Promise<DocumentForIngestion | null>;
  updateProgress(
    documentId: string,
    data: {
      status: DocumentStatus;
      progressPercent: number;
      chunkCount?: number;
      errorMessage?: string | null;
    },
  ): Promise<void>;
  replaceChunksAndMarkReady(
    doc: DocumentForIngestion,
    chunks: ChunkWithEmbedding[],
    note?: string | null,
  ): Promise<void>;
}

const INSERT_CHUNK_BATCH_SIZE = 50;

export class PrismaIngestionDocumentStore implements IngestionDocumentStore {
  constructor(private readonly prisma: PrismaClient) {}

  async findDocumentForIngestion(documentId: string): Promise<DocumentForIngestion | null> {
    return this.prisma.document.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        title: true,
        storagePath: true,
        mimeType: true,
        docType: true,
        accessScope: true,
        facultyId: true,
        courseId: true,
        version: true,
      },
    });
  }

  async updateProgress(
    documentId: string,
    data: {
      status: DocumentStatus;
      progressPercent: number;
      chunkCount?: number;
      errorMessage?: string | null;
    },
  ): Promise<void> {
    await this.prisma.document.update({
      where: { id: documentId },
      data: {
        status: data.status,
        progressPercent: data.progressPercent,
        ...(data.chunkCount !== undefined ? { chunkCount: data.chunkCount } : {}),
        ...(data.errorMessage !== undefined ? { errorMessage: data.errorMessage } : {}),
      },
    });
  }

  async replaceChunksAndMarkReady(
    doc: DocumentForIngestion,
    chunks: ChunkWithEmbedding[],
    note?: string | null,
  ): Promise<void> {
    await this.prisma.$transaction(
      async (tx) => {
        // Atomic re-indexing: remove old chunks before inserting the new generation
        await tx.$executeRaw(
          Prisma.sql`DELETE FROM "document_chunks" WHERE "document_id" = ${doc.id}::uuid`,
        );

        for (let offset = 0; offset < chunks.length; offset += INSERT_CHUNK_BATCH_SIZE) {
          const batch = chunks.slice(offset, offset + INSERT_CHUNK_BATCH_SIZE);
          const valueRows = batch.map((chunk) => {
            const metadataJson = JSON.stringify(chunk.metadata);
            const facultyParam = doc.facultyId
              ? Prisma.sql`${doc.facultyId}::uuid`
              : Prisma.sql`NULL`;
            const courseParam = doc.courseId
              ? Prisma.sql`${doc.courseId}::uuid`
              : Prisma.sql`NULL`;
            const embeddingParam = chunk.embedding
              ? Prisma.sql`${toPgVectorLiteral(chunk.embedding)}::vector`
              : Prisma.sql`NULL`;

            return Prisma.sql`(
              ${doc.id}::uuid,
              ${chunk.chunkIndex},
              ${chunk.content},
              ${chunk.tokenCount},
              ${chunk.pageNumber},
              ${chunk.slideNumber},
              ${chunk.sectionHeading},
              ${metadataJson}::jsonb,
              ${doc.accessScope}::"AccessScope",
              ${facultyParam},
              ${courseParam},
              ${embeddingParam}
            )`;
          });

          // Note: search_tsv is GENERATED ALWAYS AS (... f_unaccent(...)) STORED by PostgreSQL
          await tx.$executeRaw(
            Prisma.sql`
              INSERT INTO "document_chunks" (
                "document_id",
                "chunk_index",
                "content",
                "token_count",
                "page_number",
                "slide_number",
                "section_heading",
                "metadata",
                "access_scope",
                "faculty_id",
                "course_id",
                "embedding"
              )
              VALUES ${Prisma.join(valueRows)}
            `,
          );
        }

        await tx.document.update({
          where: { id: doc.id },
          data: {
            status: 'READY',
            progressPercent: 100,
            chunkCount: chunks.length,
            errorMessage: note ?? null,
          },
        });
      },
      { timeout: 60000 },
    );
  }
}

export interface IngestionProcessorDependencies {
  store: IngestionDocumentStore;
  embeddingBatcher: EmbeddingBatcher;
  progressPublisher: ProgressPublisher;
  cacheInvalidator: ScopeCacheInvalidator;
  parserResolver?: (filePath: string, mimeType: string) => DocumentParser;
}

export interface IngestionResult {
  documentId: string;
  chunkCount: number;
  totalPages: number;
}

export class IngestionProcessor {
  private readonly resolveParser: (filePath: string, mimeType: string) => DocumentParser;

  constructor(private readonly deps: IngestionProcessorDependencies) {
    this.resolveParser = deps.parserResolver ?? resolveDocumentParser;
  }

  private async emitProgress(
    documentId: string,
    status: DocumentStatus,
    stage: IngestionStage,
    progressPercent: number,
    chunkCount: number,
    errorMessage: string | null = null,
  ): Promise<void> {
    await this.deps.store.updateProgress(documentId, {
      status,
      progressPercent,
      ...(stage === 'READY' ? { chunkCount } : {}),
      errorMessage,
    });

    try {
      await this.deps.progressPublisher.publish({
        documentId,
        status,
        stage,
        progressPercent,
        chunkCount,
        errorMessage,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      logger.warn({ err, documentId, stage }, 'Failed to publish ingestion progress event');
    }
  }

  async process(documentId: string): Promise<IngestionResult> {
    const doc = await this.deps.store.findDocumentForIngestion(documentId);
    if (!doc) {
      throw new Error(`Document ${documentId} not found for ingestion`);
    }

    await this.emitProgress(doc.id, 'PROCESSING', 'PARSING', 10, 0, null);

    const parser = this.resolveParser(doc.storagePath, doc.mimeType);
    const parsed = await parser.parse(doc.storagePath);
    if (parsed.pages.length === 0) {
      throw new Error('Document contains no extractable text content');
    }

    await this.emitProgress(doc.id, 'PROCESSING', 'CHUNKING', 25, 0, null);

    const chunkContext = {
      documentId: doc.id,
      title: doc.title,
      docType: doc.docType,
      accessScope: doc.accessScope,
      facultyId: doc.facultyId,
      courseId: doc.courseId,
    };

    const drafts =
      doc.docType === 'LECTURE_SLIDE'
        ? chunkSlideDocument(parsed.pages, chunkContext)
        : chunkRegulationDocument(parsed.pages, chunkContext);

    if (drafts.length === 0) {
      throw new Error('Chunking produced 0 text chunks from document');
    }

    let vectors: Array<number[] | null>;
    let fallbackNote: string | null = null;

    try {
      vectors = await this.deps.embeddingBatcher.embedAll(
        drafts.map((d) => d.content),
        'RETRIEVAL_DOCUMENT',
        async (completed, total) => {
          const pct = 30 + Math.round((completed / total) * 55);
          await this.emitProgress(doc.id, 'PROCESSING', 'EMBEDDING', pct, drafts.length, null);
        },
      );
    } catch (err) {
      if (err instanceof EmbeddingRateLimitError || err instanceof EmbeddingTransientError) {
        logger.warn(
          { documentId: doc.id, reason: err.message },
          'Embedding quota exhausted during ingestion — falling back to FTS-only indexing',
        );
        vectors = drafts.map(() => null);
        fallbackNote =
          'Đã lập chỉ mục Full-Text (FTS) — tạm hết hạn mức Vector miễn phí trong ngày. Bạn vẫn hỏi đáp được bình thường và có thể bấm Lập chỉ mục lại sau để bổ sung Vector.';
      } else {
        throw err;
      }
    }

    await this.emitProgress(doc.id, 'PROCESSING', 'INDEXING', 90, drafts.length, fallbackNote);

    const chunksWithEmbeddings: ChunkWithEmbedding[] = drafts.map((draft, idx) => ({
      ...draft,
      embedding: vectors[idx] ?? null,
    }));

    await this.deps.store.replaceChunksAndMarkReady(doc, chunksWithEmbeddings, fallbackNote);

    try {
      await this.deps.cacheInvalidator.invalidateScope(
        doc.accessScope,
        doc.facultyId,
        doc.courseId,
      );
    } catch (err) {
      logger.warn({ err, documentId: doc.id }, 'Failed to invalidate semantic cache namespace');
    }

    try {
      await this.deps.progressPublisher.publish({
        documentId: doc.id,
        status: 'READY',
        stage: 'READY',
        progressPercent: 100,
        chunkCount: chunksWithEmbeddings.length,
        errorMessage: fallbackNote,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      logger.warn({ err, documentId: doc.id }, 'Failed to publish READY progress event');
    }

    return {
      documentId: doc.id,
      chunkCount: chunksWithEmbeddings.length,
      totalPages: parsed.totalPages,
    };
  }
}
