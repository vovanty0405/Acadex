import type { AccessScope, DocumentType } from '@prisma/client';

export interface DocumentChunkDraft {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  pageNumber: number | null;
  slideNumber: number | null;
  sectionHeading: string | null;
  metadata: Record<string, string | number | boolean | null>;
}

export interface ChunkingContext {
  documentId: string;
  title: string;
  docType: DocumentType;
  accessScope: AccessScope;
  facultyId: string | null;
  courseId: string | null;
}
