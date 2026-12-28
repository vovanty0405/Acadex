import bcrypt from 'bcryptjs';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import type { AcademicsRepository } from '../../modules/academics/academics.repository';
import type { AdmissionsRepository } from '../../modules/admissions/admissions.repository';
import type { AuthRepository, AuthUserRecord } from '../../modules/auth/auth.repository';
import type { DocumentsRepository } from '../../modules/documents/documents.repository';

const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const LECTURER_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';
const CNTT_FACULTY_ID = '44444444-4444-4444-8444-444444444444';
const CNTT_MAJOR_ID = '55555555-5555-4555-8555-555555555555';

describe('Stage 1 API Integration (mocked DB & Redis)', () => {
  let usersByEmail: Map<string, AuthUserRecord>;
  let usersById: Map<string, AuthUserRecord>;
  let refreshStore: Set<string>;
  let healthQueryMock: ReturnType<typeof vi.fn>;
  let redisPingMock: ReturnType<typeof vi.fn>;

  let authRepo: AuthRepository;
  let admissionsRepo: AdmissionsRepository;
  let academicsRepo: AcademicsRepository;
  let documentsRepo: DocumentsRepository;

  beforeAll(async () => {
    const passwordHash = await bcrypt.hash('Password123!', 4);

    const studentUser: AuthUserRecord = {
      id: STUDENT_ID,
      email: 'sv.an@unimind.edu.vn',
      passwordHash,
      fullName: 'Lê Hoàng An',
      role: 'STUDENT',
      studentCode: 'SV2022001',
      facultyId: CNTT_FACULTY_ID,
      majorId: CNTT_MAJOR_ID,
      cohortYear: 2022,
      isActive: true,
      faculty: { code: 'CNTT', name: 'Khoa Công nghệ Thông tin' },
      major: { code: '7480201', name: 'Công nghệ thông tin', requiredCredits: 132 },
    };

    const lecturerUser: AuthUserRecord = {
      id: LECTURER_ID,
      email: 'gv.nguyen@unimind.edu.vn',
      passwordHash,
      fullName: 'TS. Nguyễn Văn Minh',
      role: 'LECTURER',
      studentCode: null,
      facultyId: CNTT_FACULTY_ID,
      majorId: null,
      cohortYear: null,
      isActive: true,
      faculty: { code: 'CNTT', name: 'Khoa Công nghệ Thông tin' },
      major: null,
    };

    const adminUser: AuthUserRecord = {
      id: ADMIN_ID,
      email: 'admin@unimind.edu.vn',
      passwordHash,
      fullName: 'Quản trị Hệ thống',
      role: 'ADMIN',
      studentCode: null,
      facultyId: null,
      majorId: null,
      cohortYear: null,
      isActive: true,
      faculty: null,
      major: null,
    };

    usersByEmail = new Map([
      [studentUser.email, studentUser],
      [lecturerUser.email, lecturerUser],
      [adminUser.email, adminUser],
    ]);
    usersById = new Map([
      [studentUser.id, studentUser],
      [lecturerUser.id, lecturerUser],
      [adminUser.id, adminUser],
    ]);
  });

  beforeEach(() => {
    refreshStore = new Set<string>();
    healthQueryMock = vi.fn().mockResolvedValue([{ '?column?': 1 }]);
    redisPingMock = vi.fn().mockResolvedValue('PONG');

    authRepo = {
      findUserByEmail: async (email) => usersByEmail.get(email) ?? null,
      findUserById: async (id) => usersById.get(id) ?? null,
      storeRefreshToken: async (userId, jti) => {
        refreshStore.add(`${userId}:${jti}`);
      },
      hasRefreshToken: async (userId, jti) => refreshStore.has(`${userId}:${jti}`),
      revokeRefreshToken: async (userId, jti) => {
        refreshStore.delete(`${userId}:${jti}`);
      },
    };

    admissionsRepo = {
      findMajors: async () => [
        {
          id: CNTT_MAJOR_ID,
          code: '7480201',
          name: 'Công nghệ thông tin',
          requiredCredits: 132,
          tuitionPerYearVnd: 28000000,
          annualQuota: 420,
          description: 'Đào tạo kỹ sư phần mềm.',
          faculty: { code: 'CNTT', name: 'Khoa Công nghệ Thông tin' },
        },
      ],
      findScores: async () => [
        {
          id: '66666666-6666-4666-8666-666666666666',
          year: 2025,
          method: 'THPT',
          subjectCombination: 'A00',
          cutoffScore: '26.15',
          scaleMax: '30.00',
          note: 'Tiêu chí phụ: Toán >= 8.4',
          major: {
            code: '7480201',
            name: 'Công nghệ thông tin',
            faculty: { code: 'CNTT', name: 'Khoa Công nghệ Thông tin' },
          },
        },
      ],
    };

    academicsRepo = {
      findStudentEnrollments: async (studentId) => {
        expect(studentId).toBe(STUDENT_ID);
        return [
          {
            id: '77777777-7777-4777-8777-777777777777',
            semester: '2025-2026-1',
            status: 'ENROLLED',
            course: {
              id: '88888888-8888-4888-8888-888888888888',
              code: 'IT4409',
              name: 'Công nghệ Web',
              credits: 3,
              faculty: { code: 'CNTT', name: 'Khoa Công nghệ Thông tin' },
              lecturer: { fullName: 'TS. Nguyễn Văn Minh' },
            },
          },
        ];
      },
      findStudentGrades: async (studentId) => {
        expect(studentId).toBe(STUDENT_ID);
        return [
          {
            id: '99999999-9999-4999-8999-999999999991',
            semester: '2024-2025-1',
            midtermScore: '8.0',
            finalScore: '8.2',
            totalScore10: '8.1',
            gpa4: '3.5',
            letterGrade: 'B+',
            isCountedInGpa: true,
            course: { code: 'IT3011', name: 'Cấu trúc dữ liệu và giải thuật', credits: 4 },
          },
          {
            id: '99999999-9999-4999-8999-999999999992',
            semester: '2024-2025-2',
            midtermScore: '6.5',
            finalScore: '6.8',
            totalScore10: '6.7',
            gpa4: '2.5',
            letterGrade: 'C+',
            isCountedInGpa: true,
            course: { code: 'IT3080', name: 'Mạng máy tính', credits: 3 },
          },
        ];
      },
      findStudentProfile: async () => ({
        studentCode: 'SV2022001',
        fullName: 'Lê Hoàng An',
        major: { code: '7480201', name: 'Công nghệ thông tin', requiredCredits: 132 },
      }),
    };

    documentsRepo = {
      findAccessibleForManager: async () => [
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          title: 'Đề án tuyển sinh 2026',
          originalFilename: 'de-an-2026.pdf',
          docType: 'ADMISSION_DOC',
          accessScope: 'PUBLIC_ADMISSION',
          facultyId: null,
          courseId: null,
          version: 1,
          status: 'READY',
          progressPercent: 100,
          chunkCount: 24,
          errorMessage: null,
          uploadedBy: ADMIN_ID,
          createdAt: new Date('2026-01-01T00:00:00Z'),
          updatedAt: new Date('2026-01-01T00:00:00Z'),
        },
      ],
      findById: async () => null,
      findCourseById: async () => null,
      create: async () => {
        throw new Error('Not used in Stage 1 test');
      },
      updateForReindex: async () => {
        throw new Error('Not used in Stage 1 test');
      },
      deleteById: async () => {},
    };
  });

  function buildApp() {
    return createApp({
      prisma: { $queryRaw: healthQueryMock },
      redis: { ping: redisPingMock },
      authRepository: authRepo,
      admissionsRepository: admissionsRepo,
      academicsRepository: academicsRepo,
      documentsRepository: documentsRepo,
      ingestionQueueProducer: {
        enqueueDocument: async () => 'mock-job-1',
        listDlqJobs: async () => [],
        retryDlqJob: async () => ({ newJobId: 'retry-1', documentId: 'doc-1' }),
      },
      cacheInvalidator: {
        invalidateScope: async () => 0,
      },
    });
  }

  async function loginAs(app: ReturnType<typeof createApp>, email: string) {
    return request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'Password123!' });
  }

  it('reports health status 200 when DB and Redis are up, 503 when degraded', async () => {
    const app = buildApp();
    const okRes = await request(app).get('/api/v1/health');
    expect(okRes.status).toBe(200);
    expect(okRes.body.services).toEqual({ database: 'up', redis: 'up' });

    redisPingMock.mockRejectedValueOnce(new Error('Redis down'));
    const degradedRes = await request(app).get('/api/v1/health');
    expect(degradedRes.status).toBe(503);
    expect(degradedRes.body.status).toBe('degraded');
    expect(degradedRes.body.services).toEqual({ database: 'up', redis: 'down' });
  });

  it('validates login, rejects wrong password, supports refresh rotation and logout', async () => {
    const app = buildApp();

    const badBody = await request(app).post('/api/v1/auth/login').send({ email: 'not-an-email' });
    expect(badBody.status).toBe(400);

    const wrongPass = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'sv.an@unimind.edu.vn', password: 'WrongPassword!' });
    expect(wrongPass.status).toBe(401);

    const loginRes = await loginAs(app, 'sv.an@unimind.edu.vn');
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('STUDENT');

    const { accessToken, refreshToken } = loginRes.body as {
      accessToken: string;
      refreshToken: string;
    };

    const meGuest = await request(app).get('/api/v1/auth/me');
    expect(meGuest.status).toBe(401);

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.studentCode).toBe('SV2022001');

    // Refresh rotates old refresh token
    const refreshRes = await request(app).post('/api/v1/auth/refresh').send({ refreshToken });
    expect(refreshRes.status).toBe(200);
    const newRefreshToken = refreshRes.body.refreshToken as string;
    expect(newRefreshToken).not.toBe(refreshToken);

    // Reusing old refresh token fails
    const replayRes = await request(app).post('/api/v1/auth/refresh').send({ refreshToken });
    expect(replayRes.status).toBe(401);

    // Logout revokes new refresh token
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ refreshToken: newRefreshToken });
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: newRefreshToken });
    expect(afterLogout.status).toBe(401);
  });

  it('allows GUEST access to public admission endpoints with Zod query validation', async () => {
    const app = buildApp();

    const majorsRes = await request(app).get('/api/v1/admissions/majors?facultyCode=cntt');
    expect(majorsRes.status).toBe(200);
    expect(majorsRes.body.total).toBe(1);

    const scoresRes = await request(app).get(
      '/api/v1/admissions/scores?majorCode=7480201&year=2025&method=THPT&combination=a00',
    );
    expect(scoresRes.status).toBe(200);
    expect(scoresRes.body.data[0].cutoffScore).toBe(26.15);
    expect(scoresRes.body.data[0].scaleMax).toBe(30);

    const invalidQuery = await request(app).get('/api/v1/admissions/scores?year=1990');
    expect(invalidQuery.status).toBe(400);
  });

  it('enforces RBAC on student transcript and admin documents endpoints', async () => {
    const app = buildApp();

    const studentLogin = await loginAs(app, 'sv.an@unimind.edu.vn');
    const lecturerLogin = await loginAs(app, 'gv.nguyen@unimind.edu.vn');
    const adminLogin = await loginAs(app, 'admin@unimind.edu.vn');

    const studentToken = studentLogin.body.accessToken as string;
    const lecturerToken = lecturerLogin.body.accessToken as string;
    const adminToken = adminLogin.body.accessToken as string;

    // Student transcript: GUEST -> 401, LECTURER -> 403, STUDENT -> 200
    expect((await request(app).get('/api/v1/students/me/transcript')).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/v1/students/me/transcript')
          .set('Authorization', `Bearer ${lecturerToken}`)
      ).status,
    ).toBe(403);

    const transcriptRes = await request(app)
      .get('/api/v1/students/me/transcript')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(transcriptRes.status).toBe(200);
    expect(transcriptRes.body.summary.completedCredits).toBe(7);
    expect(transcriptRes.body.summary.remainingCredits).toBe(125);
    // (4*3.5 + 3*2.5) / 7 = 21.5 / 7 = 3.07
    expect(transcriptRes.body.summary.cumulativeGpa4).toBe(3.07);

    // Admin documents: GUEST -> 401, STUDENT -> 403, LECTURER -> 200, ADMIN -> 200
    expect((await request(app).get('/api/v1/admin/documents')).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/documents')
          .set('Authorization', `Bearer ${studentToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/documents')
          .set('Authorization', `Bearer ${lecturerToken}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/documents')
          .set('Authorization', `Bearer ${adminToken}`)
      ).status,
    ).toBe(200);
  });
});
