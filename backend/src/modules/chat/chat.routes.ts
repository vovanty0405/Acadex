import { Router } from 'express';
import { requireAuth } from '../../shared/middlewares/auth.middleware';
import { validate } from '../../shared/middlewares/validate.middleware';
import type { AgentOrchestratorService } from '../agent/orchestrator.service';
import { ChatController } from './chat.controller';
import type { ChatRepository } from './chat.repository';
import { chatStreamBodySchema, sessionIdParamSchema } from './chat.schema';

export function createChatRouter(
  orchestrator: AgentOrchestratorService,
  repository: ChatRepository,
): Router {
  const router = Router();
  const controller = new ChatController(orchestrator, repository);

  // Publicly callable for GUEST admission Q&A; RBAC + Tool Auth enforced inside orchestrator
  router.post('/stream', validate({ body: chatStreamBodySchema }), controller.stream);

  // Authenticated chat history
  router.get('/sessions', requireAuth, controller.listSessions);
  router.get(
    '/sessions/:id/messages',
    requireAuth,
    validate({ params: sessionIdParamSchema }),
    controller.getSessionMessages,
  );
  router.delete(
    '/sessions/:id',
    requireAuth,
    validate({ params: sessionIdParamSchema }),
    controller.deleteSession,
  );

  return router;
}
