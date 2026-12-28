import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../../config/prisma';
import { ManagementService } from '../../modules/management/management.service';
import { ConflictError } from '../../shared/errors/app-error';
import type { AuthenticatedContext } from '../../shared/types/auth.types';

describe('ManagementService (Live PostgreSQL 18)', () => {
  const service = new ManagementService(prisma);
  let createdCourseId: string | null = null;
  let createdStudentId: string | null = null;

  afterAll(async () => {
    if (createdCourseId) {
      await prisma.enrollment.deleteMany({ where: { courseId: createdCourseId } });
      await prisma.course.deleteMany({ where: { id: createdCourseId } });
    }
    if (createdStudentId) {
      await prisma.user.deleteMany({ where: { id: createdStudentId } });
    }
    await prisma.$disconnect();
  });

  it('creates a course, enrolls a new student, lists/removes enrollment, and cleans up', async () => {
    const cntt = await prisma.faculty.findUniqueOrThrow({ where: { code: 'CNTT' } });
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@unimind.edu.vn' } });
    const adminCtx: AuthenticatedContext = {
      role: 'ADMIN',
      userId: admin.id,
      email: admin.email,
      facultyId: null,
      majorId: null,
      studentCode: null,
    };

    const course = await service.createCourse({
      code: 'TST9901',
      name: 'Học phần kiểm thử tự động',
      credits: 3,
      facultyId: cntt.id,
      lecturerId: null,
    });
    createdCourseId = course.id;

    const student = await service.createUser({
      email: 'test.manage.sv@unimind.edu.vn',
      password: 'Password123!',
      fullName: 'Nguyễn Kiểm Thử',
      role: 'STUDENT',
      studentCode: 'SVTST9901',
      facultyId: cntt.id,
      majorId: null,
      cohortYear: 2026,
      isActive: true,
    });
    createdStudentId = student.id;

    const coursesList = await service.listCourses({ search: 'TST9901', page: 1, limit: 10 });
    expect(coursesList.data.some((c) => c.id === course.id)).toBe(true);

    const enrollment = await service.addCourseEnrollment(adminCtx, course.id, {
      studentId: student.id,
      semester: '2025-2026-2',
      status: 'ENROLLED',
    });

    const enrollments = await service.listCourseEnrollments(course.id);
    expect(enrollments).toHaveLength(1);
    expect(enrollments[0]?.student.studentCode).toBe('SVTST9901');

    await service.removeEnrollment(adminCtx, enrollment.id);
    expect(await service.listCourseEnrollments(course.id)).toHaveLength(0);
  });

  it('protects the last active ADMIN account and locks ADMIN matrix rows on ACCOUNTS/ROLES_MATRIX', async () => {
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@unimind.edu.vn' } });
    const adminCtx: AuthenticatedContext = {
      role: 'ADMIN',
      userId: admin.id,
      email: admin.email,
      facultyId: null,
      majorId: null,
      studentCode: null,
    };

    const activeAdmins = await prisma.user.count({ where: { role: 'ADMIN', isActive: true } });
    if (activeAdmins === 1) {
      await expect(service.updateUser(admin.id, { isActive: false })).rejects.toBeInstanceOf(
        ConflictError,
      );
    }
    await expect(service.deleteUser(adminCtx, admin.id)).rejects.toBeInstanceOf(ConflictError);

    const updated = await service.updatePermissions({
      permissions: [
        {
          role: 'ADMIN',
          module: 'ACCOUNTS',
          canView: false,
          canCreate: false,
          canUpdate: false,
          canDelete: false,
        },
        {
          role: 'ADMIN',
          module: 'ROLES_MATRIX',
          canView: false,
          canCreate: false,
          canUpdate: false,
          canDelete: false,
        },
      ],
    });

    const lockedAccounts = updated.find((r) => r.role === 'ADMIN' && r.module === 'ACCOUNTS');
    expect(lockedAccounts?.canView).toBe(true);
    expect(lockedAccounts?.canDelete).toBe(true);
  });
});
