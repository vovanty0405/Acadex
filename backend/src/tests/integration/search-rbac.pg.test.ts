import { Prisma } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../config/prisma';
import { PrismaSearchRepository } from '../../modules/search/search.repository';
import {
  GUEST_CONTEXT,
  type AuthenticatedContext,
} from '../../shared/types/auth.types';
import { toPgVectorLiteral } from '../../shared/utils/vector-math';

const DIM = 768;

function unitBasisVector(index: number): number[] {
  const vec = new Array<number>(DIM).fill(0);
  vec[index] = 1.0;
  return vec;
}

describe('Live PostgreSQL SQL-RBAC & Vietnamese unaccent FTS isolation', () => {
  const repo = new PrismaSearchRepository(prisma);
  const createdDocIds: string[] = [];

  let publicChunkId = '';
  let schoolChunkId = '';
  let facultyChunkId = '';
  let courseChunkId = '';
  let processingChunkId = '';

  let svAnCtx!: AuthenticatedContext;
  let svBinhCtx!: AuthenticatedContext;
  let gvNguyenCtx!: AuthenticatedContext;
  let gvTranCtx!: AuthenticatedContext;
  let adminCtx!: AuthenticatedContext;

  const queryVec = unitBasisVector(0);

  beforeAll(async () => {
    const [admin, svAn, svBinh, gvNguyen, gvTran, cnttFaculty, it3080Course] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { email: 'admin@unimind.edu.vn' } }),
      prisma.user.findUniqueOrThrow({ where: { email: 'sv.an@unimind.edu.vn' } }),
      prisma.user.findUniqueOrThrow({ where: { email: 'sv.binh@unimind.edu.vn' } }),
      prisma.user.findUniqueOrThrow({ where: { email: 'gv.nguyen@unimind.edu.vn' } }),
      prisma.user.findUniqueOrThrow({ where: { email: 'gv.tran@unimind.edu.vn' } }),
      prisma.faculty.findUniqueOrThrow({ where: { code: 'CNTT' } }),
      prisma.course.findUniqueOrThrow({ where: { code: 'IT3080' } }),
    ]);

    svAnCtx = {
      role: 'STUDENT',
      userId: svAn.id,
      email: svAn.email,
      facultyId: svAn.facultyId,
      majorId: svAn.majorId,
      studentCode: svAn.studentCode,
    };
    svBinhCtx = {
      role: 'STUDENT',
      userId: svBinh.id,
      email: svBinh.email,
      facultyId: svBinh.facultyId,
      majorId: svBinh.majorId,
      studentCode: svBinh.studentCode,
    };
    gvNguyenCtx = {
      role: 'LECTURER',
      userId: gvNguyen.id,
      email: gvNguyen.email,
      facultyId: gvNguyen.facultyId,
      majorId: null,
      studentCode: null,
    };
    gvTranCtx = {
      role: 'LECTURER',
      userId: gvTran.id,
      email: gvTran.email,
      facultyId: gvTran.facultyId,
      majorId: null,
      studentCode: null,
    };
    adminCtx = {
      role: 'ADMIN',
      userId: admin.id,
      email: admin.email,
      facultyId: null,
      majorId: null,
      studentCode: null,
    };

    const fixtures = [
      {
        title: '[TEST-S3] Đề án tuyển sinh công khai',
        filename: 'test-s3-admission.pdf',
        docType: 'ADMISSION_DOC' as const,
        accessScope: 'PUBLIC_ADMISSION' as const,
        status: 'READY' as const,
        facultyId: null,
        courseId: null,
        heading: 'Mã ngành 7480201',
        content: 'Ngành Công nghệ thông tin mã 7480201 xét tuyển khối A00 và A01.',
        pageNumber: 8,
        slideNumber: null,
        vector: unitBasisVector(0),
      },
      {
        title: '[TEST-S3] Quy chế học bổng toàn trường',
        filename: 'test-s3-regulation.pdf',
        docType: 'REGULATION' as const,
        accessScope: 'SCHOOL_WIDE' as const,
        status: 'READY' as const,
        facultyId: null,
        courseId: null,
        heading: 'Điều 15. Học bổng',
        content: 'Điều 15 quy định xét học bổng khuyến khích học tập loại Giỏi.',
        pageNumber: 12,
        slideNumber: null,
        vector: unitBasisVector(0),
      },
      {
        title: '[TEST-S3] Thông báo thực tập Khoa CNTT',
        filename: 'test-s3-faculty-cntt.pdf',
        docType: 'ANNOUNCEMENT' as const,
        accessScope: 'FACULTY' as const,
        status: 'READY' as const,
        facultyId: cnttFaculty.id,
        courseId: null,
        heading: 'Thông báo Khoa CNTT',
        content: 'Lịch nộp báo cáo thực tập doanh nghiệp riêng cho sinh viên Khoa CNTT.',
        pageNumber: 1,
        slideNumber: null,
        vector: unitBasisVector(0),
      },
      {
        title: '[TEST-S3] Slide Mạng máy tính IT3080',
        filename: 'test-s3-it3080.pdf',
        docType: 'LECTURE_SLIDE' as const,
        accessScope: 'COURSE' as const,
        status: 'READY' as const,
        facultyId: cnttFaculty.id,
        courseId: it3080Course.id,
        heading: 'Định tuyến OSPF',
        content: 'Giao thức OSPF sử dụng thuật toán Dijkstra để tìm đường đi ngắn nhất.',
        pageNumber: 14,
        slideNumber: 14,
        vector: unitBasisVector(0),
      },
      {
        title: '[TEST-S3] Tài liệu đang xử lý',
        filename: 'test-s3-processing.pdf',
        docType: 'ADMISSION_DOC' as const,
        accessScope: 'PUBLIC_ADMISSION' as const,
        status: 'PROCESSING' as const,
        facultyId: null,
        courseId: null,
        heading: 'Chưa sẵn sàng',
        content: 'Nội dung này không bao giờ được phép xuất hiện khi status là PROCESSING.',
        pageNumber: 1,
        slideNumber: null,
        vector: unitBasisVector(0),
      },
    ];

    for (const f of fixtures) {
      const doc = await prisma.document.create({
        data: {
          title: f.title,
          originalFilename: f.filename,
          storagePath: `./storage/uploads/${f.filename}`,
          mimeType: 'application/pdf',
          fileSizeBytes: 1024,
          fileHash: 'test-hash-stage3',
          docType: f.docType,
          accessScope: f.accessScope,
          facultyId: f.facultyId,
          courseId: f.courseId,
          status: f.status,
          progressPercent: f.status === 'READY' ? 100 : 50,
          chunkCount: 1,
          uploadedBy: admin.id,
        },
      });
      createdDocIds.push(doc.id);

      const vecLiteral = toPgVectorLiteral(f.vector, DIM);
      const inserted = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        INSERT INTO "document_chunks" (
          "document_id", "chunk_index", "content", "token_count",
          "page_number", "slide_number", "section_heading", "metadata",
          "access_scope", "faculty_id", "course_id", "embedding"
        )
        VALUES (
          ${doc.id}::uuid,
          0,
          ${f.content},
          20,
          ${f.pageNumber},
          ${f.slideNumber},
          ${f.heading},
          '{"testSuite":"stage3"}'::jsonb,
          ${f.accessScope}::"AccessScope",
          ${f.facultyId ? Prisma.sql`${f.facultyId}::uuid` : Prisma.sql`NULL`},
          ${f.courseId ? Prisma.sql`${f.courseId}::uuid` : Prisma.sql`NULL`},
          ${vecLiteral}::vector
        )
        RETURNING "id"
      `);

      const chunkId = inserted[0]?.id;
      if (!chunkId) throw new Error('Failed to insert test chunk');

      if (f.status === 'PROCESSING') processingChunkId = chunkId;
      else if (f.accessScope === 'PUBLIC_ADMISSION') publicChunkId = chunkId;
      else if (f.accessScope === 'SCHOOL_WIDE') schoolChunkId = chunkId;
      else if (f.accessScope === 'FACULTY') facultyChunkId = chunkId;
      else if (f.accessScope === 'COURSE') courseChunkId = chunkId;
    }
  });

  afterAll(async () => {
    if (createdDocIds.length > 0) {
      await prisma.document.deleteMany({ where: { id: { in: createdDocIds } } });
    }
    await prisma.$disconnect();
  });

  it('enforces SQL-level RBAC strictly across GUEST, STUDENT (enrolled vs not), LECTURER, and ADMIN', async () => {
    const guestHits = (await repo.searchByVector(GUEST_CONTEXT, queryVec, { limit: 20 })).map((r) => r.id);
    expect(guestHits).toContain(publicChunkId);
    expect(guestHits).not.toContain(schoolChunkId);
    expect(guestHits).not.toContain(facultyChunkId);
    expect(guestHits).not.toContain(courseChunkId);
    expect(guestHits).not.toContain(processingChunkId);

    // sv.an (CNTT, enrolled in IT3080) sees all 4 READY scopes
    const anHits = (await repo.searchByVector(svAnCtx, queryVec, { limit: 20 })).map((r) => r.id);
    expect(anHits).toEqual(expect.arrayContaining([publicChunkId, schoolChunkId, facultyChunkId, courseChunkId]));
    expect(anHits).not.toContain(processingChunkId);

    // sv.binh (KT, NOT enrolled in IT3080) is blocked from FACULTY(CNTT) & COURSE(IT3080)
    const binhHits = (await repo.searchByVector(svBinhCtx, queryVec, { limit: 20 })).map((r) => r.id);
    expect(binhHits).toEqual(expect.arrayContaining([publicChunkId, schoolChunkId]));
    expect(binhHits).not.toContain(facultyChunkId);
    expect(binhHits).not.toContain(courseChunkId);

    // gv.nguyen (CNTT, teaches IT3080) sees IT3080 & FACULTY(CNTT); gv.tran (KT) does not
    const nguyenHits = (await repo.searchByVector(gvNguyenCtx, queryVec, { limit: 20 })).map((r) => r.id);
    expect(nguyenHits).toEqual(expect.arrayContaining([publicChunkId, schoolChunkId, facultyChunkId, courseChunkId]));

    const tranHits = (await repo.searchByVector(gvTranCtx, queryVec, { limit: 20 })).map((r) => r.id);
    expect(tranHits).toEqual(expect.arrayContaining([publicChunkId, schoolChunkId]));
    expect(tranHits).not.toContain(facultyChunkId);
    expect(tranHits).not.toContain(courseChunkId);

    // ADMIN sees all 4 READY scopes, never PROCESSING
    const adminHits = (await repo.searchByVector(adminCtx, queryVec, { limit: 20 })).map((r) => r.id);
    expect(adminHits).toEqual(expect.arrayContaining([publicChunkId, schoolChunkId, facultyChunkId, courseChunkId]));
    expect(adminHits).not.toContain(processingChunkId);
  });

  it('prevents IDOR on direct citation lookup by chunkId', async () => {
    expect(await repo.findAccessibleChunkById(GUEST_CONTEXT, publicChunkId)).not.toBeNull();
    expect(await repo.findAccessibleChunkById(GUEST_CONTEXT, schoolChunkId)).toBeNull();
    expect(await repo.findAccessibleChunkById(GUEST_CONTEXT, courseChunkId)).toBeNull();
    expect(await repo.findAccessibleChunkById(svBinhCtx, courseChunkId)).toBeNull();
    expect(await repo.findAccessibleChunkById(svAnCtx, courseChunkId)).not.toBeNull();
    expect(await repo.findAccessibleChunkById(adminCtx, processingChunkId)).toBeNull();
  });

  it('matches Vietnamese unaccented queries and exact codes via f_unaccent + GIN index', async () => {
    const admissionHits = await repo.searchByFullText(GUEST_CONTEXT, '7480201', { limit: 10 });
    expect(admissionHits.map((r) => r.id)).toContain(publicChunkId);

    // Guest searching "dieu 15 hoc bong" must NOT see SCHOOL_WIDE regulation chunk!
    const guestRegHits = await repo.searchByFullText(GUEST_CONTEXT, 'dieu 15 hoc bong', { limit: 10 });
    expect(guestRegHits.map((r) => r.id)).not.toContain(schoolChunkId);

    // Student searching unaccented "dieu 15 hoc bong" MUST match accented Regulation chunk
    const studentRegHits = await repo.searchByFullText(svBinhCtx, 'dieu 15 hoc bong', { limit: 10 });
    expect(studentRegHits.map((r) => r.id)).toContain(schoolChunkId);

    // Enrolled student matches "giao thuc ospf", non-enrolled student gets blocked
    const anSlideHits = await repo.searchByFullText(svAnCtx, 'giao thuc ospf', {
      limit: 10,
      courseCode: 'IT3080',
    });
    expect(anSlideHits.map((r) => r.id)).toContain(courseChunkId);

    const binhSlideHits = await repo.searchByFullText(svBinhCtx, 'giao thuc ospf', {
      limit: 10,
      courseCode: 'IT3080',
    });
    expect(binhSlideHits).toHaveLength(0);
  });
});
