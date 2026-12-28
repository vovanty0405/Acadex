import bcrypt from 'bcryptjs';
import type { PrismaClient, UserRole } from '@prisma/client';
import { ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error';
import type { AuthenticatedContext } from '../../shared/types/auth.types';
import {
  PERMISSION_MODULES,
  type AddEnrollmentBody,
  type CreateCourseBody,
  type CreateFacultyBody,
  type CreateMajorBody,
  type CreateUserBody,
  type ListCoursesAdminQuery,
  type ListUsersQuery,
  type UpdateCourseBody,
  type UpdateFacultyBody,
  type UpdateMajorBody,
  type UpdatePermissionsBody,
  type UpdateUserBody,
} from './management.schema';

const userSelect = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  studentCode: true,
  facultyId: true,
  majorId: true,
  cohortYear: true,
  isActive: true,
  createdAt: true,
  faculty: { select: { id: true, code: true, name: true } },
  major: { select: { id: true, code: true, name: true } },
} as const;

const courseSelect = {
  id: true,
  code: true,
  name: true,
  credits: true,
  facultyId: true,
  lecturerId: true,
  faculty: { select: { id: true, code: true, name: true } },
  lecturer: { select: { id: true, fullName: true, email: true } },
  _count: { select: { enrollments: true, documents: true } },
} as const;

function buildDefaultPermissions(): Array<{
  role: UserRole;
  module: string;
  canView: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}> {
  const rows: Array<{
    role: UserRole;
    module: string;
    canView: boolean;
    canCreate: boolean;
    canUpdate: boolean;
    canDelete: boolean;
  }> = [];

  for (const mod of PERMISSION_MODULES) {
    rows.push({
      role: 'ADMIN',
      module: mod,
      canView: true,
      canCreate: true,
      canUpdate: true,
      canDelete: true,
    });
    rows.push({
      role: 'LECTURER',
      module: mod,
      canView: mod !== 'ACCOUNTS' && mod !== 'ROLES_MATRIX',
      canCreate: mod === 'COURSES_ENROLLMENTS' || mod === 'DOCUMENTS_RAG' || mod === 'GRADES',
      canUpdate: mod === 'COURSES_ENROLLMENTS' || mod === 'DOCUMENTS_RAG' || mod === 'GRADES',
      canDelete: mod === 'COURSES_ENROLLMENTS' || mod === 'DOCUMENTS_RAG',
    });
    rows.push({
      role: 'STUDENT',
      module: mod,
      canView:
        mod === 'COURSES_ENROLLMENTS' ||
        mod === 'DOCUMENTS_RAG' ||
        mod === 'ADMISSIONS' ||
        mod === 'GRADES',
      canCreate: false,
      canUpdate: false,
      canDelete: false,
    });
  }

  return rows;
}

export class ManagementService {
  constructor(private readonly prisma: PrismaClient) {}

  // ===========================================================================
  // USERS / ACCOUNTS
  // ===========================================================================

  async listUsers(query: ListUsersQuery) {
    const where = {
      ...(query.role ? { role: query.role } : {}),
      ...(query.facultyId ? { facultyId: query.facultyId } : {}),
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.search
        ? {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' as const } },
              { email: { contains: query.search, mode: 'insensitive' as const } },
              { studentCode: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, data] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: userSelect,
        orderBy: [{ role: 'asc' }, { fullName: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return {
      data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async createUser(body: CreateUserBody) {
    const passwordHash = await bcrypt.hash(body.password, 10);
    return this.prisma.user.create({
      data: {
        email: body.email,
        passwordHash,
        fullName: body.fullName,
        role: body.role,
        studentCode: body.studentCode ?? null,
        facultyId: body.facultyId ?? null,
        majorId: body.majorId ?? null,
        cohortYear: body.cohortYear ?? null,
        isActive: body.isActive,
      },
      select: userSelect,
    });
  }

  async updateUser(id: string, body: UpdateUserBody) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Không tìm thấy tài khoản');
    }

    // Last Active Admin protection
    const isDeactivatingAdmin =
      existing.role === 'ADMIN' &&
      existing.isActive &&
      (body.isActive === false || (body.role !== undefined && body.role !== 'ADMIN'));

    if (isDeactivatingAdmin) {
      const activeAdmins = await this.prisma.user.count({
        where: { role: 'ADMIN', isActive: true },
      });
      if (activeAdmins <= 1) {
        throw new ConflictError(
          'Không thể khóa hoặc hạ quyền tài khoản Quản trị viên hoạt động cuối cùng',
        );
      }
    }

    const passwordHash = body.password ? await bcrypt.hash(body.password, 10) : undefined;

    return this.prisma.user.update({
      where: { id },
      data: {
        ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
        ...(body.role !== undefined ? { role: body.role } : {}),
        ...(body.studentCode !== undefined ? { studentCode: body.studentCode } : {}),
        ...(body.facultyId !== undefined ? { facultyId: body.facultyId } : {}),
        ...(body.majorId !== undefined ? { majorId: body.majorId } : {}),
        ...(body.cohortYear !== undefined ? { cohortYear: body.cohortYear } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(passwordHash ? { passwordHash } : {}),
      },
      select: userSelect,
    });
  }

  async deleteUser(ctx: AuthenticatedContext, id: string) {
    if (ctx.userId === id) {
      throw new ConflictError('Không thể tự xóa tài khoản đang đăng nhập');
    }

    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Không tìm thấy tài khoản');
    }

    if (existing.role === 'ADMIN' && existing.isActive) {
      const activeAdmins = await this.prisma.user.count({
        where: { role: 'ADMIN', isActive: true },
      });
      if (activeAdmins <= 1) {
        throw new ConflictError('Không thể xóa tài khoản Quản trị viên hoạt động cuối cùng');
      }
    }

    await this.prisma.user.delete({ where: { id } });
  }

  // ===========================================================================
  // RBAC PERMISSION MATRIX
  // ===========================================================================

  async getPermissions() {
    let rows = await this.prisma.rolePermission.findMany({
      orderBy: [{ role: 'asc' }, { module: 'asc' }],
    });

    if (rows.length < PERMISSION_MODULES.length * 3) {
      const defaults = buildDefaultPermissions();
      await this.prisma.$transaction(
        defaults.map((item) =>
          this.prisma.rolePermission.upsert({
            where: { role_module: { role: item.role, module: item.module } },
            update: {},
            create: item,
          }),
        ),
      );
      rows = await this.prisma.rolePermission.findMany({
        orderBy: [{ role: 'asc' }, { module: 'asc' }],
      });
    }

    return rows;
  }

  async updatePermissions(body: UpdatePermissionsBody) {
    await this.prisma.$transaction(
      body.permissions.map((perm) => {
        // Admin lockout guard: ADMIN always keeps full control on ACCOUNTS and ROLES_MATRIX
        const isLockedAdminRow =
          perm.role === 'ADMIN' &&
          (perm.module === 'ACCOUNTS' || perm.module === 'ROLES_MATRIX');

        const safeData = isLockedAdminRow
          ? { canView: true, canCreate: true, canUpdate: true, canDelete: true }
          : {
              canView: perm.canView,
              canCreate: perm.canCreate,
              canUpdate: perm.canUpdate,
              canDelete: perm.canDelete,
            };

        return this.prisma.rolePermission.upsert({
          where: { role_module: { role: perm.role, module: perm.module } },
          update: safeData,
          create: {
            role: perm.role,
            module: perm.module,
            ...safeData,
          },
        });
      }),
    );

    return this.getPermissions();
  }

  // ===========================================================================
  // FACULTIES
  // ===========================================================================

  async listFaculties() {
    return this.prisma.faculty.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        createdAt: true,
        _count: { select: { majors: true, courses: true, users: true } },
      },
      orderBy: { code: 'asc' },
    });
  }

  async createFaculty(body: CreateFacultyBody) {
    return this.prisma.faculty.create({
      data: body,
      select: {
        id: true,
        code: true,
        name: true,
        createdAt: true,
        _count: { select: { majors: true, courses: true, users: true } },
      },
    });
  }

  async updateFaculty(id: string, body: UpdateFacultyBody) {
    return this.prisma.faculty.update({
      where: { id },
      data: body,
      select: {
        id: true,
        code: true,
        name: true,
        createdAt: true,
        _count: { select: { majors: true, courses: true, users: true } },
      },
    });
  }

  async deleteFaculty(id: string) {
    const counts = await this.prisma.faculty.findUnique({
      where: { id },
      select: { _count: { select: { majors: true, courses: true } } },
    });
    if (!counts) {
      throw new NotFoundError('Không tìm thấy Khoa');
    }
    if (counts._count.majors > 0 || counts._count.courses > 0) {
      throw new ConflictError('Không thể xóa Khoa đang có ngành đào tạo hoặc học phần liên kết');
    }
    await this.prisma.faculty.delete({ where: { id } });
  }

  // ===========================================================================
  // MAJORS
  // ===========================================================================

  async listMajors() {
    return this.prisma.major.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        facultyId: true,
        requiredCredits: true,
        tuitionPerYearVnd: true,
        annualQuota: true,
        description: true,
        faculty: { select: { id: true, code: true, name: true } },
      },
      orderBy: { code: 'asc' },
    });
  }

  async createMajor(body: CreateMajorBody) {
    return this.prisma.major.create({
      data: {
        code: body.code,
        name: body.name,
        facultyId: body.facultyId,
        requiredCredits: body.requiredCredits,
        tuitionPerYearVnd: body.tuitionPerYearVnd ?? null,
        annualQuota: body.annualQuota ?? null,
        description: body.description ?? null,
      },
      select: {
        id: true,
        code: true,
        name: true,
        facultyId: true,
        requiredCredits: true,
        tuitionPerYearVnd: true,
        annualQuota: true,
        description: true,
        faculty: { select: { id: true, code: true, name: true } },
      },
    });
  }

  async updateMajor(id: string, body: UpdateMajorBody) {
    return this.prisma.major.update({
      where: { id },
      data: body,
      select: {
        id: true,
        code: true,
        name: true,
        facultyId: true,
        requiredCredits: true,
        tuitionPerYearVnd: true,
        annualQuota: true,
        description: true,
        faculty: { select: { id: true, code: true, name: true } },
      },
    });
  }

  async deleteMajor(id: string) {
    await this.prisma.major.delete({ where: { id } });
  }

  // ===========================================================================
  // COURSES & ENROLLMENTS
  // ===========================================================================

  async listCourses(query: ListCoursesAdminQuery) {
    const where = {
      ...(query.facultyId ? { facultyId: query.facultyId } : {}),
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search, mode: 'insensitive' as const } },
              { name: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, data] = await Promise.all([
      this.prisma.course.count({ where }),
      this.prisma.course.findMany({
        where,
        select: courseSelect,
        orderBy: { code: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return {
      data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async createCourse(body: CreateCourseBody) {
    return this.prisma.course.create({
      data: {
        code: body.code,
        name: body.name,
        credits: body.credits,
        facultyId: body.facultyId,
        lecturerId: body.lecturerId ?? null,
      },
      select: courseSelect,
    });
  }

  async updateCourse(id: string, body: UpdateCourseBody) {
    return this.prisma.course.update({
      where: { id },
      data: body,
      select: courseSelect,
    });
  }

  async deleteCourse(id: string) {
    const course = await this.prisma.course.findUnique({
      where: { id },
      select: { _count: { select: { documents: true } } },
    });
    if (!course) {
      throw new NotFoundError('Không tìm thấy học phần');
    }
    if (course._count.documents > 0) {
      throw new ConflictError(
        `Không thể xóa học phần đang có ${course._count.documents} tài liệu/slide liên kết. Hãy xóa hoặc chuyển tài liệu trước.`,
      );
    }
    await this.prisma.course.delete({ where: { id } });
  }

  async listCourseEnrollments(courseId: string) {
    return this.prisma.enrollment.findMany({
      where: { courseId },
      select: {
        id: true,
        semester: true,
        status: true,
        student: {
          select: {
            id: true,
            fullName: true,
            email: true,
            studentCode: true,
            faculty: { select: { code: true, name: true } },
          },
        },
      },
      orderBy: [{ semester: 'desc' }, { student: { fullName: 'asc' } }],
    });
  }

  async addCourseEnrollment(
    ctx: AuthenticatedContext,
    courseId: string,
    body: AddEnrollmentBody,
  ) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, lecturerId: true },
    });
    if (!course) {
      throw new NotFoundError('Không tìm thấy học phần');
    }
    if (ctx.role === 'LECTURER' && course.lecturerId !== ctx.userId) {
      throw new ForbiddenError('Giảng viên chỉ được xếp sinh viên vào học phần mình phụ trách');
    }

    return this.prisma.enrollment.upsert({
      where: {
        studentId_courseId_semester: {
          studentId: body.studentId,
          courseId,
          semester: body.semester,
        },
      },
      update: { status: body.status },
      create: {
        studentId: body.studentId,
        courseId,
        semester: body.semester,
        status: body.status,
      },
      select: {
        id: true,
        semester: true,
        status: true,
        student: {
          select: {
            id: true,
            fullName: true,
            email: true,
            studentCode: true,
            faculty: { select: { code: true, name: true } },
          },
        },
      },
    });
  }

  async removeEnrollment(ctx: AuthenticatedContext, enrollmentId: string) {
    const existing = await this.prisma.enrollment.findUnique({
      where: { id: enrollmentId },
      select: { id: true, course: { select: { lecturerId: true } } },
    });
    if (!existing) {
      throw new NotFoundError('Không tìm thấy bản ghi đăng ký học phần');
    }
    if (ctx.role === 'LECTURER' && existing.course.lecturerId !== ctx.userId) {
      throw new ForbiddenError('Giảng viên chỉ được xóa sinh viên khỏi học phần mình phụ trách');
    }

    await this.prisma.enrollment.delete({ where: { id: enrollmentId } });
  }
}
