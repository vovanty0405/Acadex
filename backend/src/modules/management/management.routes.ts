import { Router } from 'express';
import { requireRoles } from '../../shared/middlewares/auth.middleware';
import { validate } from '../../shared/middlewares/validate.middleware';
import { ManagementController } from './management.controller';
import {
  addEnrollmentBodySchema,
  createCourseBodySchema,
  createFacultyBodySchema,
  createMajorBodySchema,
  createUserBodySchema,
  listCoursesAdminQuerySchema,
  listUsersQuerySchema,
  updateCourseBodySchema,
  updateFacultyBodySchema,
  updateMajorBodySchema,
  updatePermissionsBodySchema,
  updateUserBodySchema,
  uuidIdParamSchema,
} from './management.schema';
import type { ManagementService } from './management.service';

export function createManagementRouter(service: ManagementService): Router {
  const router = Router();
  const controller = new ManagementController(service);

  // Users / Accounts
  router.get(
    '/users',
    requireRoles('LECTURER', 'ADMIN'),
    validate({ query: listUsersQuerySchema }),
    controller.listUsers,
  );
  router.post(
    '/users',
    requireRoles('ADMIN'),
    validate({ body: createUserBodySchema }),
    controller.createUser,
  );
  router.put(
    '/users/:id',
    requireRoles('ADMIN'),
    validate({ params: uuidIdParamSchema, body: updateUserBodySchema }),
    controller.updateUser,
  );
  router.delete(
    '/users/:id',
    requireRoles('ADMIN'),
    validate({ params: uuidIdParamSchema }),
    controller.deleteUser,
  );

  // RBAC Permission Matrix (ADMIN only)
  router.get('/permissions', requireRoles('ADMIN'), controller.getPermissions);
  router.put(
    '/permissions',
    requireRoles('ADMIN'),
    validate({ body: updatePermissionsBodySchema }),
    controller.updatePermissions,
  );

  // Faculties
  router.get('/faculties', requireRoles('LECTURER', 'ADMIN'), controller.listFaculties);
  router.post(
    '/faculties',
    requireRoles('ADMIN'),
    validate({ body: createFacultyBodySchema }),
    controller.createFaculty,
  );
  router.put(
    '/faculties/:id',
    requireRoles('ADMIN'),
    validate({ params: uuidIdParamSchema, body: updateFacultyBodySchema }),
    controller.updateFaculty,
  );
  router.delete(
    '/faculties/:id',
    requireRoles('ADMIN'),
    validate({ params: uuidIdParamSchema }),
    controller.deleteFaculty,
  );

  // Majors
  router.get('/majors', requireRoles('LECTURER', 'ADMIN'), controller.listMajors);
  router.post(
    '/majors',
    requireRoles('ADMIN'),
    validate({ body: createMajorBodySchema }),
    controller.createMajor,
  );
  router.put(
    '/majors/:id',
    requireRoles('ADMIN'),
    validate({ params: uuidIdParamSchema, body: updateMajorBodySchema }),
    controller.updateMajor,
  );
  router.delete(
    '/majors/:id',
    requireRoles('ADMIN'),
    validate({ params: uuidIdParamSchema }),
    controller.deleteMajor,
  );

  // Courses & Enrollments
  router.get(
    '/courses',
    requireRoles('LECTURER', 'ADMIN'),
    validate({ query: listCoursesAdminQuerySchema }),
    controller.listCourses,
  );
  router.post(
    '/courses',
    requireRoles('ADMIN'),
    validate({ body: createCourseBodySchema }),
    controller.createCourse,
  );
  router.put(
    '/courses/:id',
    requireRoles('ADMIN'),
    validate({ params: uuidIdParamSchema, body: updateCourseBodySchema }),
    controller.updateCourse,
  );
  router.delete(
    '/courses/:id',
    requireRoles('ADMIN'),
    validate({ params: uuidIdParamSchema }),
    controller.deleteCourse,
  );
  router.get(
    '/courses/:id/enrollments',
    requireRoles('LECTURER', 'ADMIN'),
    validate({ params: uuidIdParamSchema }),
    controller.listCourseEnrollments,
  );
  router.post(
    '/courses/:id/enrollments',
    requireRoles('LECTURER', 'ADMIN'),
    validate({ params: uuidIdParamSchema, body: addEnrollmentBodySchema }),
    controller.addCourseEnrollment,
  );
  router.delete(
    '/enrollments/:id',
    requireRoles('LECTURER', 'ADMIN'),
    validate({ params: uuidIdParamSchema }),
    controller.removeEnrollment,
  );

  return router;
}
