import { z } from 'zod';

export const PERMISSION_MODULES = [
  'ACCOUNTS',
  'ROLES_MATRIX',
  'FACULTIES_MAJORS',
  'COURSES_ENROLLMENTS',
  'DOCUMENTS_RAG',
  'ADMISSIONS',
  'GRADES',
  'ANALYTICS_DLQ',
] as const;

export type PermissionModule = (typeof PERMISSION_MODULES)[number];

const optionalUuidSchema = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : v),
  z.string().uuid('Invalid UUID').nullable(),
);

const optionalStringSchema = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().trim().max(200).nullable().optional(),
);

export const uuidIdParamSchema = z.object({
  id: z.string().uuid('Invalid ID'),
});

// Users / Accounts
export const listUsersQuerySchema = z.object({
  role: z.enum(['STUDENT', 'LECTURER', 'ADMIN']).optional(),
  facultyId: z.string().uuid().optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export const createUserBodySchema = z.object({
  email: z.string().trim().email('Email không hợp lệ').toLowerCase(),
  password: z.string().min(6, 'Mật khẩu tối thiểu 6 ký tự').max(128),
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(150),
  role: z.enum(['STUDENT', 'LECTURER', 'ADMIN']),
  studentCode: optionalStringSchema,
  facultyId: optionalUuidSchema.optional(),
  majorId: optionalUuidSchema.optional(),
  cohortYear: z.coerce.number().int().min(2000).max(2100).nullable().optional(),
  isActive: z.boolean().default(true),
});

export const updateUserBodySchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  role: z.enum(['STUDENT', 'LECTURER', 'ADMIN']).optional(),
  studentCode: optionalStringSchema,
  facultyId: optionalUuidSchema.optional(),
  majorId: optionalUuidSchema.optional(),
  cohortYear: z.coerce.number().int().min(2000).max(2100).nullable().optional(),
  isActive: z.boolean().optional(),
  password: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().min(6, 'Mật khẩu mới tối thiểu 6 ký tự').max(128).optional(),
  ),
});

// Permission Matrix
export const updatePermissionsBodySchema = z.object({
  permissions: z
    .array(
      z.object({
        role: z.enum(['STUDENT', 'LECTURER', 'ADMIN']),
        module: z.enum(PERMISSION_MODULES),
        canView: z.boolean(),
        canCreate: z.boolean(),
        canUpdate: z.boolean(),
        canDelete: z.boolean(),
      }),
    )
    .min(1),
});

// Faculties
export const createFacultyBodySchema = z.object({
  code: z.string().trim().min(2).max(20).toUpperCase(),
  name: z.string().trim().min(2).max(150),
});

export const updateFacultyBodySchema = z.object({
  code: z.string().trim().min(2).max(20).toUpperCase().optional(),
  name: z.string().trim().min(2).max(150).optional(),
});

// Majors
export const createMajorBodySchema = z.object({
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2).max(200),
  facultyId: z.string().uuid('Invalid facultyId'),
  requiredCredits: z.coerce.number().int().min(60).max(250).default(130),
  tuitionPerYearVnd: z.coerce.number().int().min(0).nullable().optional(),
  annualQuota: z.coerce.number().int().min(0).nullable().optional(),
  description: optionalStringSchema,
});

export const updateMajorBodySchema = z.object({
  code: z.string().trim().min(2).max(20).optional(),
  name: z.string().trim().min(2).max(200).optional(),
  facultyId: z.string().uuid().optional(),
  requiredCredits: z.coerce.number().int().min(60).max(250).optional(),
  tuitionPerYearVnd: z.coerce.number().int().min(0).nullable().optional(),
  annualQuota: z.coerce.number().int().min(0).nullable().optional(),
  description: optionalStringSchema,
});

// Courses & Enrollments
export const listCoursesAdminQuerySchema = z.object({
  facultyId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export const createCourseBodySchema = z.object({
  code: z.string().trim().min(2).max(20).toUpperCase(),
  name: z.string().trim().min(2).max(200),
  credits: z.coerce.number().int().min(1).max(15),
  facultyId: z.string().uuid('Invalid facultyId'),
  lecturerId: optionalUuidSchema.optional(),
});

export const updateCourseBodySchema = z.object({
  code: z.string().trim().min(2).max(20).toUpperCase().optional(),
  name: z.string().trim().min(2).max(200).optional(),
  credits: z.coerce.number().int().min(1).max(15).optional(),
  facultyId: z.string().uuid().optional(),
  lecturerId: optionalUuidSchema.optional(),
});

export const addEnrollmentBodySchema = z.object({
  studentId: z.string().uuid('Invalid studentId'),
  semester: z.string().trim().min(3).max(20),
  status: z.enum(['ENROLLED', 'COMPLETED', 'DROPPED']).default('ENROLLED'),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type CreateUserBody = z.infer<typeof createUserBodySchema>;
export type UpdateUserBody = z.infer<typeof updateUserBodySchema>;
export type UpdatePermissionsBody = z.infer<typeof updatePermissionsBodySchema>;
export type CreateFacultyBody = z.infer<typeof createFacultyBodySchema>;
export type UpdateFacultyBody = z.infer<typeof updateFacultyBodySchema>;
export type CreateMajorBody = z.infer<typeof createMajorBodySchema>;
export type UpdateMajorBody = z.infer<typeof updateMajorBodySchema>;
export type ListCoursesAdminQuery = z.infer<typeof listCoursesAdminQuerySchema>;
export type CreateCourseBody = z.infer<typeof createCourseBodySchema>;
export type UpdateCourseBody = z.infer<typeof updateCourseBodySchema>;
export type AddEnrollmentBody = z.infer<typeof addEnrollmentBodySchema>;
export type UuidIdParam = z.infer<typeof uuidIdParamSchema>;
