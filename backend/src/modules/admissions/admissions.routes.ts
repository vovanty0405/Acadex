import { Router } from 'express';
import { validate } from '../../shared/middlewares/validate.middleware';
import { AdmissionsController } from './admissions.controller';
import type { AdmissionsRepository } from './admissions.repository';
import { listMajorsQuerySchema, listScoresQuerySchema } from './admissions.schema';
import { AdmissionsService } from './admissions.service';

export function createAdmissionsRouter(repository: AdmissionsRepository): Router {
  const router = Router();
  const service = new AdmissionsService(repository);
  const controller = new AdmissionsController(service);

  // Public admission routes — accessible to GUEST and all authenticated roles
  router.get('/majors', validate({ query: listMajorsQuerySchema }), controller.listMajors);
  router.get('/scores', validate({ query: listScoresQuerySchema }), controller.listScores);

  return router;
}
