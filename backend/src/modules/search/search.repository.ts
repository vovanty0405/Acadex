import { Prisma, type AccessScope, type DocumentType, type PrismaClient } from '@prisma/client';
import type { ExecutionContext } from '../../shared/types/auth.types';
import { toPgVectorLiteral } from '../../shared/utils/vector-math';
import { buildOrTsQueryString } from './fts-query.utils';
import { buildDocumentRbacWhereSql, buildOptionalFilterSql } from './rbac-filter.builder';
import {
  formatCitationLabel,
  type CitationDetailRecord,
  type RetrievedChunkRecord,
  type SearchCategory,
} from './search.types';

export interface SearchQueryOptions {
  limit: number;
  category?: SearchCategory;
  courseCode?: string;
}

export interface SearchRepository {
  searchByVector(
    ctx: ExecutionContext,
    queryVector: number[],
    options: SearchQueryOptions,
  ): Promise<RetrievedChunkRecord[]>;
  searchByFullText(
    ctx: ExecutionContext,
    rawQuery: string,
    options: SearchQueryOptions,
  ): Promise<RetrievedChunkRecord[]>;
  findAccessibleChunkById(
    ctx: ExecutionContext,
    chunkId: string,
  ): Promise<CitationDetailRecord | null>;
}

interface RawChunkRow {
  id: string;
  documentId: string;
  documentTitle: string;
  originalFilename: string;
  docType: DocumentType;
  accessScope: AccessScope;
  chunkIndex: number;
  content: string;
  pageNumber: number | null;
  slideNumber: number | null;
  sectionHeading: string | null;
  metadata: unknown;
  vectorScore?: number | string | null;
  ftsScore?: number | string | null;
}

function normalizeMetadata(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function mapRawRow(row: RawChunkRow): RetrievedChunkRecord {
  return {
    id: row.id,
    documentId: row.documentId,
    documentTitle: row.documentTitle,
    originalFilename: row.originalFilename,
    docType: row.docType,
    accessScope: row.accessScope,
    chunkIndex: row.chunkIndex,
    content: row.content,
    pageNumber: row.pageNumber,
    slideNumber: row.slideNumber,
    sectionHeading: row.sectionHeading,
    metadata: normalizeMetadata(row.metadata),
    ...(row.vectorScore !== undefined && row.vectorScore !== null
      ? { vectorScore: Number(row.vectorScore) }
      : {}),
    ...(row.ftsScore !== undefined && row.ftsScore !== null
      ? { ftsScore: Number(row.ftsScore) }
      : {}),
  };
}

let hnswIterativeScanSupported: boolean | null = null;

export class PrismaSearchRepository implements SearchRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async searchByVector(
    ctx: ExecutionContext,
    queryVector: number[],
    options: SearchQueryOptions,
  ): Promise<RetrievedChunkRecord[]> {
    const vecLiteral = toPgVectorLiteral(queryVector);
    const rbacSql = buildDocumentRbacWhereSql(ctx);
    const filterSql = buildOptionalFilterSql({
      category: options.category,
      courseCode: options.courseCode,
    });
    const limit = Math.max(1, Math.min(options.limit, 100));

    const runQuery = (client: Pick<PrismaClient, '$queryRaw'>) =>
      client.$queryRaw<RawChunkRow[]>(Prisma.sql`
        SELECT
          c."id",
          c."document_id" AS "documentId",
          d."title" AS "documentTitle",
          d."original_filename" AS "originalFilename",
          d."doc_type" AS "docType",
          c."access_scope" AS "accessScope",
          c."chunk_index" AS "chunkIndex",
          c."content",
          c."page_number" AS "pageNumber",
          c."slide_number" AS "slideNumber",
          c."section_heading" AS "sectionHeading",
          c."metadata",
          (1.0 - (c."embedding" <=> ${vecLiteral}::vector))::float8 AS "vectorScore"
        FROM "document_chunks" c
        INNER JOIN "documents" d ON d."id" = c."document_id"
        WHERE d."status" = 'READY'::"DocumentStatus"
          AND c."embedding" IS NOT NULL
          AND ${rbacSql}
          AND ${filterSql}
        ORDER BY c."embedding" <=> ${vecLiteral}::vector ASC
        LIMIT ${limit}
      `);

    if (hnswIterativeScanSupported === false) {
      const rows = await runQuery(this.prisma);
      return rows.map(mapRawRow);
    }

    const rows = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SAVEPOINT sp_hnsw_iterative_scan');
      try {
        await tx.$executeRawUnsafe(`SET LOCAL hnsw.iterative_scan = 'strict_order'`);
        await tx.$executeRawUnsafe('RELEASE SAVEPOINT sp_hnsw_iterative_scan');
        hnswIterativeScanSupported = true;
      } catch {
        await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT sp_hnsw_iterative_scan');
        hnswIterativeScanSupported = false;
      }

      return runQuery(tx);
    });

    return rows.map(mapRawRow);
  }

  async searchByFullText(
    ctx: ExecutionContext,
    rawQuery: string,
    options: SearchQueryOptions,
  ): Promise<RetrievedChunkRecord[]> {
    const orTsQuery = buildOrTsQueryString(rawQuery);
    if (!orTsQuery) {
      return [];
    }

    const rbacSql = buildDocumentRbacWhereSql(ctx);
    const filterSql = buildOptionalFilterSql({
      category: options.category,
      courseCode: options.courseCode,
    });
    const limit = Math.max(1, Math.min(options.limit, 100));

    const rows = await this.prisma.$queryRaw<RawChunkRow[]>(Prisma.sql`
      SELECT
        c."id",
        c."document_id" AS "documentId",
        d."title" AS "documentTitle",
        d."original_filename" AS "originalFilename",
        d."doc_type" AS "docType",
        c."access_scope" AS "accessScope",
        c."chunk_index" AS "chunkIndex",
        c."content",
        c."page_number" AS "pageNumber",
        c."slide_number" AS "slideNumber",
        c."section_heading" AS "sectionHeading",
        c."metadata",
        (
          ts_rank_cd(c."search_tsv", to_tsquery('simple', ${orTsQuery}), 32)
          + CASE
              WHEN c."search_tsv" @@ plainto_tsquery('simple', public.f_unaccent(${rawQuery}))
              THEN 0.5
              ELSE 0.0
            END
        )::float8 AS "ftsScore"
      FROM "document_chunks" c
      INNER JOIN "documents" d ON d."id" = c."document_id"
      WHERE d."status" = 'READY'::"DocumentStatus"
        AND c."search_tsv" @@ to_tsquery('simple', ${orTsQuery})
        AND ${rbacSql}
        AND ${filterSql}
      ORDER BY "ftsScore" DESC, c."chunk_index" ASC
      LIMIT ${limit}
    `);

    return rows.map(mapRawRow);
  }

  async findAccessibleChunkById(
    ctx: ExecutionContext,
    chunkId: string,
  ): Promise<CitationDetailRecord | null> {
    const rbacSql = buildDocumentRbacWhereSql(ctx);

    const rows = await this.prisma.$queryRaw<RawChunkRow[]>(Prisma.sql`
      SELECT
        c."id",
        c."document_id" AS "documentId",
        d."title" AS "documentTitle",
        d."original_filename" AS "originalFilename",
        d."doc_type" AS "docType",
        c."access_scope" AS "accessScope",
        c."chunk_index" AS "chunkIndex",
        c."content",
        c."page_number" AS "pageNumber",
        c."slide_number" AS "slideNumber",
        c."section_heading" AS "sectionHeading",
        c."metadata"
      FROM "document_chunks" c
      INNER JOIN "documents" d ON d."id" = c."document_id"
      WHERE c."id" = ${chunkId}::uuid
        AND d."status" = 'READY'::"DocumentStatus"
        AND ${rbacSql}
      LIMIT 1
    `);

    const row = rows[0];
    if (!row) {
      return null;
    }

    const mapped = mapRawRow(row);
    return {
      chunkId: mapped.id,
      documentId: mapped.documentId,
      documentTitle: mapped.documentTitle,
      originalFilename: mapped.originalFilename,
      docType: mapped.docType,
      accessScope: mapped.accessScope,
      chunkIndex: mapped.chunkIndex,
      content: mapped.content,
      pageNumber: mapped.pageNumber,
      slideNumber: mapped.slideNumber,
      sectionHeading: mapped.sectionHeading,
      metadata: mapped.metadata,
      citationLabel: formatCitationLabel(
        mapped.originalFilename || mapped.documentTitle,
        mapped.pageNumber,
        mapped.slideNumber,
      ),
    };
  }
}
