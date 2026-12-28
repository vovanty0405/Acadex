import type { AccessScope, DocumentType } from '@prisma/client';

export type SearchCategory = 'ADMISSION' | 'REGULATION' | 'ANNOUNCEMENT' | 'LECTURE_SLIDE';
export type SearchMode = 'hybrid' | 'vector_only' | 'fts_only';

export interface RetrievedChunkRecord {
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
  metadata: Record<string, unknown>;
  vectorScore?: number;
  ftsScore?: number;
}

export interface FusedChunkCandidate extends RetrievedChunkRecord {
  vectorRank: number | null;
  ftsRank: number | null;
  rrfScore: number;
}

export interface RankedSearchResult extends FusedChunkCandidate {
  rerankScore: number | null;
  finalScore: number;
  citationLabel: string;
}

export interface HybridSearchMeta {
  mode: SearchMode;
  rerankerProvider: string;
  rerankerFallback: boolean;
  embeddingFallback: boolean;
  fallbackReason: string | null;
  candidateCounts: {
    vector: number;
    fts: number;
    rrf: number;
  };
  latencyMs: number;
}

export interface HybridSearchResponse {
  results: RankedSearchResult[];
  meta: HybridSearchMeta;
}

export interface CitationDetailRecord {
  chunkId: string;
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
  metadata: Record<string, unknown>;
  citationLabel: string;
}

export function formatCitationLabel(
  docTitleOrFilename: string,
  pageNumber: number | null,
  slideNumber: number | null,
): string {
  if (slideNumber !== null) {
    return `[${docTitleOrFilename} - Slide ${slideNumber}]`;
  }
  if (pageNumber !== null) {
    return `[${docTitleOrFilename} - Trang ${pageNumber}]`;
  }
  return `[${docTitleOrFilename}]`;
}
