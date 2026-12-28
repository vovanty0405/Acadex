import { Router, type Request, type Response } from 'express';
import { getAuthenticatedContext, requireRoles } from '../../shared/middlewares/auth.middleware';
import type { DocumentsRepository } from './documents.repository';

export function createAdminDocumentsRouter(repository: DocumentsRepository): Router {
  const router = Router();

  // Stage 1 stub verifying LECTURER/ADMIN RBAC; Stage 2 adds upload, BullMQ ingestion & SSE progress
  router.use(requireRoles('LECTURER', 'ADMIN'));

  router.get('/', async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const docs = await repository.findAccessibleForManager(ctx);
    res.status(200).json({ data: docs, total: docs.length });
  });

  return router;
}
