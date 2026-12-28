import type { AccessScope, DocumentStatus, DocumentType, PrismaClient } from '@prisma/client';
import type { AuthenticatedContext } from '../../shared/types/auth.types';

export interface DocumentSummaryRecord {
  id: string;
  title: string;
  originalFilename: string;
  docType: DocumentType;
  accessScope: AccessScope;
  facultyId: string | null;
  courseId: string | null;
  version: number;
  status: DocumentStatus;
  progressPercent: number;
  chunkCount: number;
  errorMessage: string | null;
  uploadedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface DocumentsRepository {
  findAccessibleForManager(ctx: AuthenticatedContext): Promise<DocumentSummaryRecord[]>;
}

export class PrismaDocumentsRepository implements DocumentsRepository {
  constructor(private readonly prisma: Pick<PrismaClient, 'document'>) {}

  async findAccessibleForManager(ctx: AuthenticatedContext): Promise<DocumentSummaryRecord[]> {
    const whereClause =
      ctx.role === 'ADMIN'
        ? {}
        : {
            OR: [
              { uploadedBy: ctx.userId },
              ...(ctx.facultyId ? [{ accessScope: 'FACULTY' as const, facultyId: ctx.facultyId }] : []),
              { course: { lecturerId: ctx.userId } },
            ],
          };

    return this.prisma.document.findMany({
      where: whereClause,
      select: {
        id: true,
        title: true,
        originalFilename: true,
        docType: true,
        accessScope: true,
        facultyId: true,
        courseId: true,
        version: true,
        status: true,
        progressPercent: true,
        chunkCount: true,
        errorMessage: true,
        uploadedBy: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
