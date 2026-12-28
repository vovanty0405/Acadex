import { Router } from 'express';
import { validate } from '../../shared/middlewares/validate.middleware';
import { AdmissionsController } from './admissions.controller';
import {
  listMajorsQuerySchema,
  listScoresQuerySchema,
  suggestQuerySchema,
  trendsQuerySchema,
} from './admissions.schema';
import type { AdmissionsService } from './admissions.service';

export function createAdmissionsRouter(service: AdmissionsService): Router {
  const router = Router();
  const controller = new AdmissionsController(service);

  // Public admission routes — accessible to GUEST and all authenticated roles
  router.get('/majors', validate({ query: listMajorsQuerySchema }), controller.listMajors);
  router.get('/scores', validate({ query: listScoresQuerySchema }), controller.listScores);
  router.get('/trends', validate({ query: trendsQuerySchema }), controller.getTrends);
  router.get('/suggest', validate({ query: suggestQuerySchema }), controller.suggestMajors);

  return router;
}
