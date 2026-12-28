import { Router } from 'express';
import { requireRoles } from '../../shared/middlewares/auth.middleware';
import { validate } from '../../shared/middlewares/validate.middleware';
import { AcademicsController } from './academics.controller';
import {
  getTranscriptQuerySchema,
  listCoursesQuerySchema,
  simulateGpaBodySchema,
} from './academics.schema';
import type { AcademicsService } from './academics.service';

export function createStudentAcademicsRouter(service: AcademicsService): Router {
  const router = Router();
  const controller = new AcademicsController(service);

  router.use(requireRoles('STUDENT'));

  router.get('/me/courses', validate({ query: listCoursesQuerySchema }), controller.getMyCourses);
  router.get(
    '/me/transcript',
    validate({ query: getTranscriptQuerySchema }),
    controller.getMyTranscript,
  );
  router.post(
    '/me/simulate-gpa',
    validate({ body: simulateGpaBodySchema }),
    controller.simulateMyGpa,
  );

  return router;
}
