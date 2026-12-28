import bcrypt from 'bcryptjs';
import fsp from 'node:fs/promises';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import type { AuthRepository, AuthUserRecord } from '../../modules/auth/auth.repository';
import type { IngestionQueueProducer } from '../../modules/documents/documents.queue-producer';
import type {
  CourseOwnershipRecord,
  DocumentDetailRecord,
  DocumentsRepository,
} from '../../modules/documents/documents.repository';

const ADMIN_ID = '33333333-3333-4333-8333-333333333333';
const LECTURER_CNTT_ID = '22222222-2222-4222-8222-222222222222';
const LECTURER_KT_ID = '22222222-2222-4222-8222-222222222299';
const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const CNTT_FACULTY_ID = '44444444-4444-4444-8444-444444444444';
const IT3080_COURSE_ID = '88888888-8888-4888-8888-888888888881';
const EC2010_COURSE_ID = '88888888-8888-4888-8888-888888888882';

describe('Stage 2 Documents & DLQ API Integration', () => {
  let usersByEmail: Map<string, AuthUserRecord>;
  let usersById: Map<string, AuthUserRecord>;
  let docsStore: Map<string, DocumentDetailRecord>;
  let coursesStore: Map<string, CourseOwnershipRecord>;
  let uploadedPathsToClean: string[];
  let queueProducer: IngestionQueueProducer;
  let invalidateScopeMock: ReturnType<typeof vi.fn>;

  beforeAll(async () => {
    const passwordHash = await bcrypt.hash('Password123!', 4);
    const admin: AuthUserRecord = {
      id: ADMIN_ID,
      email: 'admin@unimind.edu.vn',
      passwordHash,
      fullName: 'Admin',
      role: 'ADMIN',
      studentCode: null,
      facultyId: null,
      majorId: null,
      cohortYear: null,
      isActive: true,
      faculty: null,
      major: null,
    };
    const gvCntt: AuthUserRecord = {
      id: LECTURER_CNTT_ID,
      email: 'gv.nguyen@unimind.edu.vn',
      passwordHash,
      fullName: 'TS. Nguyễn Văn Minh',
      role: 'LECTURER',
      studentCode: null,
      facultyId: CNTT_FACULTY_ID,
      majorId: null,
      cohortYear: null,
      isActive: true,
      faculty: { code: 'CNTT', name: 'Khoa CNTT' },
      major: null,
    };
    const student: AuthUserRecord = {
      id: STUDENT_ID,
      email: 'sv.an@unimind.edu.vn',
      passwordHash,
      fullName: 'Lê Hoàng An',
      role: 'STUDENT',
      studentCode: 'SV2022001',
      facultyId: CNTT_FACULTY_ID,
      majorId: null,
      cohortYear: 2022,
      isActive: true,
      faculty: { code: 'CNTT', name: 'Khoa CNTT' },
      major: null,
    };

    usersByEmail = new Map([
      [admin.email, admin],
      [gvCntt.email, gvCntt],
      [student.email, student],
    ]);
    usersById = new Map([
      [admin.id, admin],
      [gvCntt.id, gvCntt],
      [student.id, student],
    ]);
  });

  beforeEach(() => {
    docsStore = new Map();
    uploadedPathsToClean = [];
    invalidateScopeMock = vi.fn(async () => 2);
    coursesStore = new Map([
      [IT3080_COURSE_ID, { id: IT3080_COURSE_ID, facultyId: CNTT_FACULTY_ID, lecturerId: LECTURER_CNTT_ID }],
      [EC2010_COURSE_ID, { id: EC2010_COURSE_ID, facultyId: CNTT_FACULTY_ID, lecturerId: LECTURER_KT_ID }],
    ]);

    queueProducer = {
      enqueueDocument: vi.fn(async (data) => `job-${data.documentId}-v${data.version}`),
      listDlqJobs: vi.fn(async () => [
        {
          jobId: 'dlq-1',
          name: 'failed-ingestion',
          data: {
            documentId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            version: 1,
            triggeredBy: ADMIN_ID,
            originalJobId: 'job-1',
            failedReason: 'Gemini 429 exhausted',
            attemptsMade: 3,
            failedAt: '2026-12-28T03:00:00Z',
          },
          timestamp: Date.now(),
        },
      ]),
      retryDlqJob: vi.fn(async (jobId) => {
        const doc = docsStore.values().next().value as DocumentDetailRecord | undefined;
        return {
          newJobId: `retry-${jobId}`,
          documentId: doc?.id ?? 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        };
      }),
    };
  });

  async function cleanupUploads(): Promise<void> {
    for (const filePath of uploadedPathsToClean) {
      await fsp.unlink(filePath).catch(() => {});
    }
    uploadedPathsToClean = [];
  }

  function buildApp() {
    const authRepo: AuthRepository = {
      findUserByEmail: async (email) => usersByEmail.get(email) ?? null,
      findUserById: async (id) => usersById.get(id) ?? null,
      storeRefreshToken: async () => {},
      hasRefreshToken: async () => true,
      revokeRefreshToken: async () => {},
    };

    const docsRepo: DocumentsRepository = {
      findAccessibleForManager: async () => Array.from(docsStore.values()),
      findById: async (id) => docsStore.get(id) ?? null,
      findCourseById: async (id) => coursesStore.get(id) ?? null,
      create: async (input) => {
        uploadedPathsToClean.push(input.storagePath);
        const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        const course = input.courseId ? coursesStore.get(input.courseId) : undefined;
        const record: DocumentDetailRecord = {
          id,
          title: input.title,
          originalFilename: input.originalFilename,
          storagePath: input.storagePath,
          mimeType: input.mimeType,
          fileSizeBytes: input.fileSizeBytes,
          fileHash: input.fileHash,
          docType: input.docType,
          accessScope: input.accessScope,
          facultyId: input.facultyId,
          courseId: input.courseId,
          version: 1,
          status: input.status,
          progressPercent: 0,
          chunkCount: 0,
          errorMessage: null,
          uploadedBy: input.uploadedBy,
          createdAt: new Date(),
          updatedAt: new Date(),
          courseLecturerId: course?.lecturerId ?? null,
        };
        docsStore.set(id, record);
        return record;
      },
      updateForReindex: async (id, data) => {
        const existing = docsStore.get(id);
        if (!existing) throw new Error('Doc missing');
        const updated: DocumentDetailRecord = {
          ...existing,
          ...data,
          updatedAt: new Date(),
        };
        docsStore.set(id, updated);
        return updated;
      },
      deleteById: async (id) => {
        docsStore.delete(id);
      },
    };

    return createApp({
      authRepository: authRepo,
      documentsRepository: docsRepo,
      ingestionQueueProducer: queueProducer,
      cacheInvalidator: { invalidateScope: invalidateScopeMock },
    });
  }

  async function loginAs(app: ReturnType<typeof createApp>, email: string): Promise<string> {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'Password123!' });
    return res.body.accessToken as string;
  }

  it('returns 202 Accepted for valid upload, rejects invalid extension & scope, supports reindex and delete', async () => {
    const app = buildApp();
    const adminToken = await loginAs(app, 'admin@unimind.edu.vn');

    try {
      // Unsupported file extension -> 400
      const badExt = await request(app)
        .post('/api/v1/admin/documents')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('title', 'Invalid EXE')
        .field('docType', 'REGULATION')
        .field('accessScope', 'SCHOOL_WIDE')
        .attach('file', Buffer.from('malware'), { filename: 'bad.exe', contentType: 'application/octet-stream' });
      expect(badExt.status).toBe(400);

      // Scope integrity violation: FACULTY missing facultyId -> 400
      const badScope = await request(app)
        .post('/api/v1/admin/documents')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('title', 'Missing Faculty')
        .field('docType', 'ANNOUNCEMENT')
        .field('accessScope', 'FACULTY')
        .attach('file', Buffer.from('# Hello'), { filename: 'notice.md', contentType: 'text/markdown' });
      expect(badScope.status).toBe(400);

      // Valid ADMIN upload -> 202 Accepted
      const okUpload = await request(app)
        .post('/api/v1/admin/documents')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('title', 'Đề án tuyển sinh 2026')
        .field('docType', 'ADMISSION_DOC')
        .field('accessScope', 'PUBLIC_ADMISSION')
        .attach('file', Buffer.from('# Điều 1\nTuyển sinh đại học 2026'), {
          filename: 'de-an-2026.md',
          contentType: 'text/markdown',
        });
      expect(okUpload.status).toBe(202);
      expect(okUpload.body.document.status).toBe('PROCESSING');
      expect(okUpload.body.jobId).toContain('job-');

      const docId = okUpload.body.document.id as string;

      // Re-index bumps version to 2 -> 202 Accepted
      const reindexRes = await request(app)
        .post(`/api/v1/admin/documents/${docId}/reindex`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(reindexRes.status).toBe(202);
      expect(reindexRes.body.document.version).toBe(2);

      // Delete removes record + invalidates cache scope
      const deleteRes = await request(app)
        .delete(`/api/v1/admin/documents/${docId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteRes.status).toBe(200);
      expect(invalidateScopeMock).toHaveBeenCalledWith('PUBLIC_ADMISSION', null, null);

      // Single upload WITHOUT title auto-derives title from filename -> 202 Accepted
      const noTitleUpload = await request(app)
        .post('/api/v1/admin/documents')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('docType', 'REGULATION')
        .field('accessScope', 'SCHOOL_WIDE')
        .attach('file', Buffer.from('# Quy định trang phục'), {
          filename: 'QD_3460_trang_phuc.md',
          contentType: 'text/markdown',
        });
      expect(noTitleUpload.status).toBe(202);
      expect(noTitleUpload.body.document.title).toBe('QD 3460 trang phuc');

      // Batch upload with 2 files -> 202 Accepted + count: 2
      const batchUpload = await request(app)
        .post('/api/v1/admin/documents/batch')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('docType', 'REGULATION')
        .field('accessScope', 'SCHOOL_WIDE')
        .attach('files', Buffer.from('# File 1'), {
          filename: 'batch_one.md',
          contentType: 'text/markdown',
        })
        .attach('files', Buffer.from('# File 2'), {
          filename: 'batch_two.md',
          contentType: 'text/markdown',
        });
      expect(batchUpload.status).toBe(202);
      expect(batchUpload.body.count).toBe(2);
      expect(batchUpload.body.documents).toHaveLength(2);
      expect(batchUpload.body.jobIds).toHaveLength(2);
    } finally {
      await cleanupUploads();
    }
  });

  it('enforces upload RBAC for GUEST, STUDENT, LECTURER (own vs other course) and ADMIN-only DLQ', async () => {
    const app = buildApp();
    const studentToken = await loginAs(app, 'sv.an@unimind.edu.vn');
    const lecturerToken = await loginAs(app, 'gv.nguyen@unimind.edu.vn');
    const adminToken = await loginAs(app, 'admin@unimind.edu.vn');

    try {
      // GUEST -> 401
      expect((await request(app).post('/api/v1/admin/documents')).status).toBe(401);

      // STUDENT -> 403
      expect(
        (
          await request(app)
            .post('/api/v1/admin/documents')
            .set('Authorization', `Bearer ${studentToken}`)
        ).status,
      ).toBe(403);

      // LECTURER uploading PUBLIC_ADMISSION -> 403
      const forbiddenScope = await request(app)
        .post('/api/v1/admin/documents')
        .set('Authorization', `Bearer ${lecturerToken}`)
        .field('title', 'Forbidden Scope')
        .field('docType', 'ADMISSION_DOC')
        .field('accessScope', 'PUBLIC_ADMISSION')
        .attach('file', Buffer.from('# Test'), { filename: 'test.md', contentType: 'text/markdown' });
      expect(forbiddenScope.status).toBe(403);

      // LECTURER uploading COURSE they do NOT teach -> 403
      const otherCourse = await request(app)
        .post('/api/v1/admin/documents')
        .set('Authorization', `Bearer ${lecturerToken}`)
        .field('title', 'Other Course Slide')
        .field('docType', 'LECTURE_SLIDE')
        .field('accessScope', 'COURSE')
        .field('courseId', EC2010_COURSE_ID)
        .attach('file', Buffer.from('# Slide'), { filename: 'slide.md', contentType: 'text/markdown' });
      expect(otherCourse.status).toBe(403);

      // LECTURER uploading COURSE they DO teach -> 202 Accepted
      const ownCourse = await request(app)
        .post('/api/v1/admin/documents')
        .set('Authorization', `Bearer ${lecturerToken}`)
        .field('title', 'Slide Mạng máy tính Chương 3')
        .field('docType', 'LECTURE_SLIDE')
        .field('accessScope', 'COURSE')
        .field('courseId', IT3080_COURSE_ID)
        .attach('file', Buffer.from('# TCP vs UDP'), { filename: 'ch3.md', contentType: 'text/markdown' });
      expect(ownCourse.status).toBe(202);

      // DLQ endpoints: LECTURER -> 403, ADMIN -> 200 / 202
      expect(
        (
          await request(app)
            .get('/api/v1/admin/queues/dlq')
            .set('Authorization', `Bearer ${lecturerToken}`)
        ).status,
      ).toBe(403);

      const dlqList = await request(app)
        .get('/api/v1/admin/queues/dlq')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(dlqList.status).toBe(200);
      expect(dlqList.body.total).toBe(1);

      const dlqRetry = await request(app)
        .post('/api/v1/admin/queues/dlq/dlq-1/retry')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(dlqRetry.status).toBe(202);
      expect(dlqRetry.body.newJobId).toBe('retry-dlq-1');
    } finally {
      await cleanupUploads();
    }
  });
});
