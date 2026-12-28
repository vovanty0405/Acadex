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

export interface DocumentDetailRecord extends DocumentSummaryRecord {
  storagePath: string;
  mimeType: string;
  fileSizeBytes: number;
  fileHash: string;
  courseLecturerId: string | null;
}

export interface CreateDocumentInput {
  title: string;
  originalFilename: string;
  storagePath: string;
  mimeType: string;
  fileSizeBytes: number;
  fileHash: string;
  docType: DocumentType;
  accessScope: AccessScope;
  facultyId: string | null;
  courseId: string | null;
  uploadedBy: string;
  status: DocumentStatus;
}

export interface ReindexDocumentUpdate {
  version: number;
  status: DocumentStatus;
  progressPercent: number;
  errorMessage: string | null;
  originalFilename?: string;
  storagePath?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  fileHash?: string;
}

export interface CourseOwnershipRecord {
  id: string;
  facultyId: string;
  lecturerId: string | null;
}

export interface DocumentsRepository {
  findAccessibleForManager(ctx: AuthenticatedContext): Promise<DocumentSummaryRecord[]>;
  findById(id: string): Promise<DocumentDetailRecord | null>;
  findCourseById(courseId: string): Promise<CourseOwnershipRecord | null>;
  create(input: CreateDocumentInput): Promise<DocumentDetailRecord>;
  updateForReindex(id: string, data: ReindexDocumentUpdate): Promise<DocumentDetailRecord>;
  deleteById(id: string): Promise<void>;
}

const summarySelect = {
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
} as const;

const detailSelect = {
  ...summarySelect,
  storagePath: true,
  mimeType: true,
  fileSizeBytes: true,
  fileHash: true,
  course: { select: { lecturerId: true } },
} as const;

function mapDetailRecord(raw: {
  id: string;
  title: string;
  originalFilename: string;
  storagePath: string;
  mimeType: string;
  fileSizeBytes: number;
  fileHash: string;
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
  course: { lecturerId: string | null } | null;
}): DocumentDetailRecord {
  return {
    id: raw.id,
    title: raw.title,
    originalFilename: raw.originalFilename,
    storagePath: raw.storagePath,
    mimeType: raw.mimeType,
    fileSizeBytes: raw.fileSizeBytes,
    fileHash: raw.fileHash,
    docType: raw.docType,
    accessScope: raw.accessScope,
    facultyId: raw.facultyId,
    courseId: raw.courseId,
    version: raw.version,
    status: raw.status,
    progressPercent: raw.progressPercent,
    chunkCount: raw.chunkCount,
    errorMessage: raw.errorMessage,
    uploadedBy: raw.uploadedBy,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    courseLecturerId: raw.course?.lecturerId ?? null,
  };
}

export class PrismaDocumentsRepository implements DocumentsRepository {
  constructor(private readonly prisma: Pick<PrismaClient, 'document' | 'course'>) {}

  async findAccessibleForManager(ctx: AuthenticatedContext): Promise<DocumentSummaryRecord[]> {
    const whereClause =
      ctx.role === 'ADMIN'
        ? {}
        : {
            OR: [
              { uploadedBy: ctx.userId },
              ...(ctx.facultyId
                ? [{ accessScope: 'FACULTY' as const, facultyId: ctx.facultyId }]
                : []),
              { course: { lecturerId: ctx.userId } },
            ],
          };

    return this.prisma.document.findMany({
      where: whereClause,
      select: summarySelect,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findById(id: string): Promise<DocumentDetailRecord | null> {
    const record = await this.prisma.document.findUnique({
      where: { id },
      select: detailSelect,
    });
    return record ? mapDetailRecord(record) : null;
  }

  async findCourseById(courseId: string): Promise<CourseOwnershipRecord | null> {
    return this.prisma.course.findUnique({
      where: { id: courseId },
      select: {
        id: true,
        facultyId: true,
        lecturerId: true,
      },
    });
  }

  async create(input: CreateDocumentInput): Promise<DocumentDetailRecord> {
    const created = await this.prisma.document.create({
      data: input,
      select: detailSelect,
    });
    return mapDetailRecord(created);
  }

  async updateForReindex(id: string, data: ReindexDocumentUpdate): Promise<DocumentDetailRecord> {
    const updated = await this.prisma.document.update({
      where: { id },
      data,
      select: detailSelect,
    });
    return mapDetailRecord(updated);
  }

  async deleteById(id: string): Promise<void> {
    await this.prisma.document.delete({ where: { id } });
  }
}
