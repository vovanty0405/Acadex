import { Router } from 'express';
import { requireAuth } from '../../shared/middlewares/auth.middleware';
import { validate } from '../../shared/middlewares/validate.middleware';
import { AuthController } from './auth.controller';
import type { AuthRepository } from './auth.repository';
import { loginBodySchema, logoutBodySchema, refreshBodySchema } from './auth.schema';
import { AuthService } from './auth.service';

export function createAuthRouter(repository: AuthRepository): Router {
  const router = Router();
  const service = new AuthService(repository);
  const controller = new AuthController(service);

  router.post('/login', validate({ body: loginBodySchema }), controller.login);
  router.post('/refresh', validate({ body: refreshBodySchema }), controller.refresh);
  router.post('/logout', requireAuth, validate({ body: logoutBodySchema }), controller.logout);
  router.get('/me', requireAuth, controller.me);

  return router;
}
