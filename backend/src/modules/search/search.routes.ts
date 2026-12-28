import { Router } from 'express';
import { validate } from '../../shared/middlewares/validate.middleware';
import type { HybridSearchService } from './hybrid-search.service';
import { SearchController } from './search.controller';
import { citationChunkIdParamSchema, searchRequestBodySchema } from './search.schema';

export function createSearchRouter(service: HybridSearchService): Router {
  const router = Router();
  const controller = new SearchController(service);

  // Accessible to GUEST + all authenticated roles; RBAC enforced inside SQL WHERE clause
  router.post('/', validate({ body: searchRequestBodySchema }), controller.search);

  return router;
}

export function createCitationsRouter(service: HybridSearchService): Router {
  const router = Router();
  const controller = new SearchController(service);

  // Anti-IDOR: SQL WHERE clause enforces document RBAC on chunk lookup
  router.get(
    '/:chunkId',
    validate({ params: citationChunkIdParamSchema }),
    controller.getCitation,
  );

  return router;
}
