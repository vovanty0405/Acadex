import { logger } from '../../config/logger';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error';
import {
  deriveTitleFromFilename,
  normalizeUploadedFilename,
} from '../../shared/middlewares/upload.middleware';
import type { AuthenticatedContext } from '../../shared/types/auth.types';
import { computeFileSha256, safeUnlink } from '../../shared/utils/file-hash';
import type { IngestionQueueProducer } from './documents.queue-producer';
import type {
  DocumentDetailRecord,
  DocumentSummaryRecord,
  DocumentsRepository,
} from './documents.repository';
import type { BatchUploadDocumentBody, UploadDocumentBody } from './documents.schema';
import type { ScopeCacheInvalidator } from './progress.pubsub';

export interface UploadedFileInfo {
  originalname: string;
  mimetype: string;
  path: string;
  size: number;
}

function toSummaryDto(doc: DocumentDetailRecord): DocumentSummaryRecord {
  return {
    id: doc.id,
    title: doc.title,
    originalFilename: doc.originalFilename,
    docType: doc.docType,
    accessScope: doc.accessScope,
    facultyId: doc.facultyId,
    courseId: doc.courseId,
    version: doc.version,
    status: doc.status,
    progressPercent: doc.progressPercent,
    chunkCount: doc.chunkCount,
    errorMessage: doc.errorMessage,
    uploadedBy: doc.uploadedBy,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class DocumentsService {
  constructor(
    private readonly repository: DocumentsRepository,
    private readonly queueProducer: IngestionQueueProducer,
    private readonly cacheInvalidator: ScopeCacheInvalidator,
  ) {}

  private canManageDocument(ctx: AuthenticatedContext, doc: DocumentDetailRecord): boolean {
    if (ctx.role === 'ADMIN') return true;
    if (ctx.role !== 'LECTURER') return false;
    if (doc.uploadedBy === ctx.userId) return true;
    if (doc.accessScope === 'FACULTY' && ctx.facultyId && doc.facultyId === ctx.facultyId) {
      return true;
    }
    if (doc.courseLecturerId === ctx.userId) return true;
    return false;
  }

  private async assertUploadPermissionAndResolveScope(
    ctx: AuthenticatedContext,
    input: UploadDocumentBody,
  ): Promise<{ facultyId: string | null; courseId: string | null }> {
    if (ctx.role === 'LECTURER') {
      if (input.accessScope === 'PUBLIC_ADMISSION' || input.accessScope === 'SCHOOL_WIDE') {
        throw new ForbiddenError(
          `Lecturers cannot upload documents with scope ${input.accessScope}`,
        );
      }

      if (input.accessScope === 'FACULTY') {
        if (!ctx.facultyId || input.facultyId !== ctx.facultyId) {
          throw new ForbiddenError('Lecturers can only upload FACULTY documents for their own faculty');
        }
        return { facultyId: ctx.facultyId, courseId: null };
      }

      // COURSE scope for lecturer — must own/teach the course
      if (!input.courseId) {
        throw new BadRequestError('courseId is required when accessScope is COURSE');
      }
      const course = await this.repository.findCourseById(input.courseId);
      if (!course) {
        throw new NotFoundError('Course not found');
      }
      if (course.lecturerId !== ctx.userId) {
        throw new ForbiddenError('Lecturers can only upload materials for courses they teach');
      }
      return { facultyId: course.facultyId, courseId: course.id };
    }

    // ADMIN
    if (input.accessScope === 'COURSE') {
      if (!input.courseId) {
        throw new BadRequestError('courseId is required when accessScope is COURSE');
      }
      const course = await this.repository.findCourseById(input.courseId);
      if (!course) {
        throw new NotFoundError('Course not found');
      }
      return { facultyId: course.facultyId, courseId: course.id };
    }

    if (input.accessScope === 'FACULTY') {
      return { facultyId: input.facultyId ?? null, courseId: null };
    }

    return { facultyId: null, courseId: null };
  }

  async uploadDocument(
    ctx: AuthenticatedContext,
    file: UploadedFileInfo,
    input: UploadDocumentBody,
  ): Promise<{ document: DocumentSummaryRecord; jobId: string }> {
    let createdDocId: string | null = null;

    try {
      const resolvedScope = await this.assertUploadPermissionAndResolveScope(ctx, input);
      const fileHash = await computeFileSha256(file.path);
      const normalizedFilename = normalizeUploadedFilename(file.originalname);
      const resolvedTitle =
        input.title && input.title.trim().length >= 2
          ? input.title.trim()
          : deriveTitleFromFilename(normalizedFilename);

      const created = await this.repository.create({
        title: resolvedTitle,
        originalFilename: normalizedFilename,
        storagePath: file.path,
        mimeType: file.mimetype,
        fileSizeBytes: file.size,
        fileHash,
        docType: input.docType,
        accessScope: input.accessScope,
        facultyId: resolvedScope.facultyId,
        courseId: resolvedScope.courseId,
        uploadedBy: ctx.userId,
        status: 'PROCESSING',
      });
      createdDocId = created.id;

      const jobId = await this.queueProducer.enqueueDocument({
        documentId: created.id,
        version: created.version,
        triggeredBy: ctx.userId,
      });

      return { document: toSummaryDto(created), jobId };
    } catch (err) {
      // Clean up orphan file on validation/RBAC/DB failure before queue handoff
      if (!createdDocId) {
        await safeUnlink(file.path).catch((unlinkErr: unknown) => {
          logger.warn({ unlinkErr, path: file.path }, 'Failed to clean up rejected upload file');
        });
      }
      throw err;
    }
  }

  async uploadDocumentsBatch(
    ctx: AuthenticatedContext,
    files: UploadedFileInfo[],
    input: BatchUploadDocumentBody,
  ): Promise<{ documents: DocumentSummaryRecord[]; jobIds: string[]; count: number }> {
    if (files.length === 0) {
      throw new BadRequestError('At least one document file is required');
    }

    // Validate RBAC & scope once up front; if denied, clean up all uploaded files immediately
    let resolvedScope: { facultyId: string | null; courseId: string | null };
    try {
      resolvedScope = await this.assertUploadPermissionAndResolveScope(ctx, input);
    } catch (err) {
      await Promise.allSettled(files.map((file) => safeUnlink(file.path)));
      throw err;
    }

    const documents: DocumentSummaryRecord[] = [];
    const jobIds: string[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file) continue;

      let createdDocId: string | null = null;
      try {
        const fileHash = await computeFileSha256(file.path);
        const normalizedFilename = normalizeUploadedFilename(file.originalname);
        const resolvedTitle = deriveTitleFromFilename(normalizedFilename);

        const created = await this.repository.create({
          title: resolvedTitle,
          originalFilename: normalizedFilename,
          storagePath: file.path,
          mimeType: file.mimetype,
          fileSizeBytes: file.size,
          fileHash,
          docType: input.docType,
          accessScope: input.accessScope,
          facultyId: resolvedScope.facultyId,
          courseId: resolvedScope.courseId,
          uploadedBy: ctx.userId,
          status: 'PROCESSING',
        });
        createdDocId = created.id;

        const jobId = await this.queueProducer.enqueueDocument({
          documentId: created.id,
          version: created.version,
          triggeredBy: ctx.userId,
        });

        documents.push(toSummaryDto(created));
        jobIds.push(jobId);
      } catch (err) {
        if (!createdDocId) {
          await safeUnlink(file.path).catch(() => {});
        }
        // Clean up remaining unprocessed files in the batch
        const remaining = files.slice(i + 1);
        await Promise.allSettled(remaining.map((f) => safeUnlink(f.path)));
        throw err;
      }
    }

    return { documents, jobIds, count: documents.length };
  }

  async listDocuments(ctx: AuthenticatedContext): Promise<DocumentSummaryRecord[]> {
    return this.repository.findAccessibleForManager(ctx);
  }

  async getDocumentById(
    ctx: AuthenticatedContext,
    documentId: string,
  ): Promise<DocumentSummaryRecord> {
    const doc = await this.repository.findById(documentId);
    if (!doc) {
      throw new NotFoundError('Document not found');
    }
    if (!this.canManageDocument(ctx, doc)) {
      throw new ForbiddenError('You do not have permission to access this document');
    }
    return toSummaryDto(doc);
  }

  async reindexDocument(
    ctx: AuthenticatedContext,
    documentId: string,
    replacementFile?: UploadedFileInfo,
  ): Promise<{ document: DocumentSummaryRecord; jobId: string }> {
    const doc = await this.repository.findById(documentId);
    if (!doc) {
      if (replacementFile) await safeUnlink(replacementFile.path);
      throw new NotFoundError('Document not found');
    }

    if (!this.canManageDocument(ctx, doc)) {
      if (replacementFile) await safeUnlink(replacementFile.path);
      throw new ForbiddenError('You do not have permission to reindex this document');
    }

    const oldStoragePath = doc.storagePath;
    const nextVersion = doc.version + 1;

    const updatePayload = replacementFile
      ? {
          version: nextVersion,
          status: 'PROCESSING' as const,
          progressPercent: 0,
          errorMessage: null,
          originalFilename: normalizeUploadedFilename(replacementFile.originalname),
          storagePath: replacementFile.path,
          mimeType: replacementFile.mimetype,
          fileSizeBytes: replacementFile.size,
          fileHash: await computeFileSha256(replacementFile.path),
        }
      : {
          version: nextVersion,
          status: 'PROCESSING' as const,
          progressPercent: 0,
          errorMessage: null,
        };

    const updated = await this.repository.updateForReindex(doc.id, updatePayload);

    const jobId = await this.queueProducer.enqueueDocument({
      documentId: updated.id,
      version: updated.version,
      triggeredBy: ctx.userId,
    });

    if (replacementFile && oldStoragePath !== replacementFile.path) {
      await safeUnlink(oldStoragePath).catch((unlinkErr: unknown) => {
        logger.warn({ unlinkErr, oldStoragePath }, 'Failed to unlink replaced document file');
      });
    }

    return { document: toSummaryDto(updated), jobId };
  }

  async deleteDocument(ctx: AuthenticatedContext, documentId: string): Promise<void> {
    const doc = await this.repository.findById(documentId);
    if (!doc) {
      throw new NotFoundError('Document not found');
    }
    if (!this.canManageDocument(ctx, doc)) {
      throw new ForbiddenError('You do not have permission to delete this document');
    }

    await this.repository.deleteById(doc.id);

    await safeUnlink(doc.storagePath).catch((unlinkErr: unknown) => {
      logger.warn({ unlinkErr, storagePath: doc.storagePath }, 'Failed to unlink deleted document file');
    });

    try {
      await this.cacheInvalidator.invalidateScope(doc.accessScope, doc.facultyId, doc.courseId);
    } catch (err) {
      logger.warn({ err, documentId: doc.id }, 'Failed to invalidate cache after document delete');
    }
  }

  async listDlqJobs() {
    return this.queueProducer.listDlqJobs();
  }

  async retryDlqJob(jobId: string, triggeredBy: string) {
    const result = await this.queueProducer.retryDlqJob(jobId, triggeredBy);
    await this.repository.updateForReindex(result.documentId, {
      version: ((await this.repository.findById(result.documentId))?.version ?? 0) + 1,
      status: 'PROCESSING',
      progressPercent: 0,
      errorMessage: null,
    });
    return result;
  }
}
