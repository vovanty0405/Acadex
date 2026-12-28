import { Router, type Request, type Response } from 'express';
import { requireRoles } from '../../shared/middlewares/auth.middleware';
import { validate } from '../../shared/middlewares/validate.middleware';
import { AcademicsController } from '../academics/academics.controller';
import { upsertGradeBodySchema } from '../academics/academics.schema';
import type { AcademicsService } from '../academics/academics.service';
import { AdmissionsController } from '../admissions/admissions.controller';
import { upsertScoreBodySchema } from '../admissions/admissions.schema';
import type { AdmissionsService } from '../admissions/admissions.service';
import type { AnalyticsRepository } from './analytics.service';

export function createAdminAnalyticsRouter(repository: AnalyticsRepository): Router {
  const router = Router();
  router.use(requireRoles('LECTURER', 'ADMIN'));

  router.get('/overview', async (_req: Request, res: Response): Promise<void> => {
    const overview = await repository.getOverview();
    res.status(200).json(overview);
  });

  return router;
}

export function createAdminMetadataRouter(repository: AnalyticsRepository): Router {
  const router = Router();
  router.use(requireRoles('LECTURER', 'ADMIN'));

  router.get('/', async (_req: Request, res: Response): Promise<void> => {
    const metadata = await repository.getMetadata();
    res.status(200).json(metadata);
  });

  return router;
}

export function createAdminDataRouter(
  admissionsService: AdmissionsService,
  academicsService: AcademicsService,
): Router {
  const router = Router();
  const admissionsController = new AdmissionsController(admissionsService);
  const academicsController = new AcademicsController(academicsService);

  router.put(
    '/admissions/scores',
    requireRoles('ADMIN'),
    validate({ body: upsertScoreBodySchema }),
    admissionsController.upsertScore,
  );

  router.put(
    '/grades',
    requireRoles('LECTURER', 'ADMIN'),
    validate({ body: upsertGradeBodySchema }),
    academicsController.upsertGrade,
  );

  return router;
}
