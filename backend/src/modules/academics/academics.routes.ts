import { Router } from 'express';
import { requireRoles } from '../../shared/middlewares/auth.middleware';
import { validate } from '../../shared/middlewares/validate.middleware';
import { AcademicsController } from './academics.controller';
import type { AcademicsRepository } from './academics.repository';
import { getTranscriptQuerySchema, listCoursesQuerySchema } from './academics.schema';
import { AcademicsService } from './academics.service';

export function createStudentAcademicsRouter(repository: AcademicsRepository): Router {
  const router = Router();
  const service = new AcademicsService(repository);
  const controller = new AcademicsController(service);

  router.use(requireRoles('STUDENT'));

  router.get('/me/courses', validate({ query: listCoursesQuerySchema }), controller.getMyCourses);
  router.get(
    '/me/transcript',
    validate({ query: getTranscriptQuerySchema }),
    controller.getMyTranscript,
  );

  return router;
}
