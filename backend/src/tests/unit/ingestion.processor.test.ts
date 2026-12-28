import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProgressEvent } from '../../modules/documents/progress.pubsub';
import {
  EmbeddingRateLimitError,
  type EmbeddingProvider,
} from '../../shared/ai/embedding.provider';
import { normalizeUploadedFilename } from '../../shared/middlewares/upload.middleware';
import { EmbeddingBatcher } from '../../workers/embedding.batcher';
import {
  IngestionProcessor,
  type ChunkWithEmbedding,
  type DocumentForIngestion,
  type IngestionDocumentStore,
} from '../../workers/ingestion.processor';

describe('IngestionProcessor', () => {
  let tempDir: string;
  let sampleMdPath: string;
  let emptyMdPath: string;

  beforeEach(async () => {
    tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'unimind-ingest-'));
    sampleMdPath = path.join(tempDir, 'quy-che.md');
    emptyMdPath = path.join(tempDir, 'empty.md');

    await fsp.writeFile(
      sampleMdPath,
      [
        '<!-- page: 1 -->',
        '# Điều 1. Điều kiện tốt nghiệp',
        'Sinh viên cần hoàn thành đủ 132 tín chỉ và đạt chuẩn đầu ra tiếng Anh.',
        '<!-- page: 2 -->',
        '# Điều 2. Học cải thiện điểm',
        'Sinh viên được học cải thiện các học phần đã đạt để nâng điểm tích lũy GPA.',
      ].join('\n'),
      'utf-8',
    );
    await fsp.writeFile(emptyMdPath, '   \n\n  ', 'utf-8');
  });

  afterEach(async () => {
    await fsp.rm(tempDir, { recursive: true, force: true });
  });

  it('parses markdown, chunks, embeds in batches, replaces chunks atomically, and invalidates scope cache', async () => {
    const doc: DocumentForIngestion = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      title: 'Quy chế đào tạo',
      storagePath: sampleMdPath,
      mimeType: 'text/markdown',
      docType: 'REGULATION',
      accessScope: 'SCHOOL_WIDE',
      facultyId: null,
      courseId: null,
      version: 2,
    };

    let storedChunks: ChunkWithEmbedding[] = [];
    const progressEvents: ProgressEvent[] = [];
    const invalidateScope = vi.fn(async () => 3);

    const store: IngestionDocumentStore = {
      findDocumentForIngestion: async () => doc,
      updateProgress: vi.fn(async () => {}),
      replaceChunksAndMarkReady: vi.fn(async (_d, chunks) => {
        storedChunks = chunks;
      }),
    };

    const provider: EmbeddingProvider = {
      modelName: 'mock-embed',
      dimensions: 4,
      embedBatch: vi.fn(async (texts: string[]) => texts.map(() => [0.5, 0.5, 0.5, 0.5])),
    };

    const processor = new IngestionProcessor({
      store,
      embeddingBatcher: new EmbeddingBatcher(provider, {
        batchSize: 10,
        minDelayMs: 0,
        maxRetries: 1,
        sleepFn: async () => {},
      }),
      progressPublisher: {
        publish: async (event) => {
          progressEvents.push(event);
        },
      },
      cacheInvalidator: {
        invalidateScope,
      },
    });

    const result = await processor.process(doc.id);

    expect(result.chunkCount).toBe(2);
    expect(result.totalPages).toBe(2);
    expect(storedChunks).toHaveLength(2);
    expect(storedChunks[0]?.pageNumber).toBe(1);
    expect(storedChunks[1]?.pageNumber).toBe(2);
    expect(invalidateScope).toHaveBeenCalledWith('SCHOOL_WIDE', null, null);
    expect(progressEvents.at(-1)?.stage).toBe('READY');
    expect(progressEvents.at(-1)?.progressPercent).toBe(100);
  });

  it('throws clear error for empty documents without touching stored chunks', async () => {
    const emptyDoc: DocumentForIngestion = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      title: 'Empty doc',
      storagePath: emptyMdPath,
      mimeType: 'text/markdown',
      docType: 'REGULATION',
      accessScope: 'SCHOOL_WIDE',
      facultyId: null,
      courseId: null,
      version: 1,
    };

    const replaceMock = vi.fn(async () => {});
    const processor = new IngestionProcessor({
      store: {
        findDocumentForIngestion: async () => emptyDoc,
        updateProgress: async () => {},
        replaceChunksAndMarkReady: replaceMock,
      },
      embeddingBatcher: new EmbeddingBatcher(
        {
          modelName: 'mock-embed',
          dimensions: 4,
          embedBatch: async () => [],
        },
        { batchSize: 10, minDelayMs: 0, maxRetries: 0, sleepFn: async () => {} },
      ),
      progressPublisher: { publish: async () => {} },
      cacheInvalidator: { invalidateScope: async () => 0 },
    });

    await expect(processor.process(emptyDoc.id)).rejects.toThrow('no extractable text');
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it('repairs UTF-8 mojibake filenames and gracefully indexes FTS-only when embedding quota is exhausted', async () => {
    const mojibake = Buffer.from('Slide An toàn hạ tầng và an ninh mạng.pdf', 'utf8').toString('latin1');
    expect(normalizeUploadedFilename(mojibake)).toBe('Slide An toàn hạ tầng và an ninh mạng.pdf');
    expect(normalizeUploadedFilename('plain-ascii.pdf')).toBe('plain-ascii.pdf');

    const doc: DocumentForIngestion = {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      title: 'Slide An toàn mạng',
      storagePath: sampleMdPath,
      mimeType: 'text/markdown',
      docType: 'REGULATION',
      accessScope: 'SCHOOL_WIDE',
      facultyId: null,
      courseId: null,
      version: 1,
    };

    let storedChunks: ChunkWithEmbedding[] = [];
    let storedNote: string | null | undefined;

    const processor = new IngestionProcessor({
      store: {
        findDocumentForIngestion: async () => doc,
        updateProgress: async () => {},
        replaceChunksAndMarkReady: async (_d, chunks, note) => {
          storedChunks = chunks;
          storedNote = note;
        },
      },
      embeddingBatcher: new EmbeddingBatcher(
        {
          modelName: 'gemini-embedding-001',
          dimensions: 4,
          embedBatch: async () => {
            throw new EmbeddingRateLimitError('429 RESOURCE_EXHAUSTED daily limit 1000');
          },
        },
        { batchSize: 10, minDelayMs: 0, maxRetries: 0, sleepFn: async () => {} },
      ),
      progressPublisher: { publish: async () => {} },
      cacheInvalidator: { invalidateScope: async () => 0 },
    });

    const result = await processor.process(doc.id);
    expect(result.chunkCount).toBe(2);
    expect(storedChunks).toHaveLength(2);
    expect(storedChunks.every((c) => c.embedding === null)).toBe(true);
    expect(storedNote).toContain('Full-Text (FTS)');
  });
});
