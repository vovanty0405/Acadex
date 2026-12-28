import { Router } from 'express';
import type Redis from 'ioredis';
import { requireRoles } from '../../shared/middlewares/auth.middleware';
import {
  documentBatchUploadMiddleware,
  documentUploadMiddleware,
  MAX_BATCH_UPLOAD_FILES,
} from '../../shared/middlewares/upload.middleware';
import { validate } from '../../shared/middlewares/validate.middleware';
import { DocumentsController } from './documents.controller';
import type { DocumentsService } from './documents.service';
import {
  batchUploadDocumentBodySchema,
  dlqJobIdParamSchema,
  documentIdParamSchema,
  uploadDocumentBodySchema,
} from './documents.schema';

export function createAdminDocumentsRouter(
  service: DocumentsService,
  redisSubscriberFactory?: () => Pick<Redis, 'subscribe' | 'unsubscribe' | 'on' | 'quit'>,
): Router {
  const router = Router();
  const controller = new DocumentsController(service, redisSubscriberFactory);

  router.use(requireRoles('LECTURER', 'ADMIN'));

  router.get('/', controller.list);
  router.post(
    '/',
    documentUploadMiddleware.single('file'),
    validate({ body: uploadDocumentBodySchema }),
    controller.upload,
  );
  router.post(
    '/batch',
    documentBatchUploadMiddleware.array('files', MAX_BATCH_UPLOAD_FILES),
    validate({ body: batchUploadDocumentBodySchema }),
    controller.uploadBatch,
  );
  router.get('/:id', validate({ params: documentIdParamSchema }), controller.getById);
  router.get(
    '/:id/events',
    validate({ params: documentIdParamSchema }),
    controller.streamProgress,
  );
  router.post(
    '/:id/reindex',
    validate({ params: documentIdParamSchema }),
    documentUploadMiddleware.single('file'),
    controller.reindex,
  );
  router.delete('/:id', validate({ params: documentIdParamSchema }), controller.remove);

  return router;
}

export function createAdminQueuesRouter(service: DocumentsService): Router {
  const router = Router();
  const controller = new DocumentsController(service);

  router.use(requireRoles('ADMIN'));

  router.get('/dlq', controller.listDlq);
  router.post('/dlq/:jobId/retry', validate({ params: dlqJobIdParamSchema }), controller.retryDlq);

  return router;
}
