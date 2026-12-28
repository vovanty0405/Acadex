import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type Redis from 'ioredis';
import pinoHttp from 'pino-http';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma as defaultPrisma } from './config/prisma';
import { redis as defaultRedis } from './config/redis';
import {
  PrismaAcademicsRepository,
  type AcademicsRepository,
} from './modules/academics/academics.repository';
import { createStudentAcademicsRouter } from './modules/academics/academics.routes';
import {
  PrismaAdmissionsRepository,
  type AdmissionsRepository,
} from './modules/admissions/admissions.repository';
import { createAdmissionsRouter } from './modules/admissions/admissions.routes';
import { PrismaRedisAuthRepository, type AuthRepository } from './modules/auth/auth.repository';
import { createAuthRouter } from './modules/auth/auth.routes';
import {
  PrismaDocumentsRepository,
  type DocumentsRepository,
} from './modules/documents/documents.repository';
import { createAdminDocumentsRouter } from './modules/documents/documents.routes';
import { createHealthRouter } from './modules/health/health.routes';
import { attachAuthContext } from './shared/middlewares/auth.middleware';
import { errorHandler, notFoundHandler } from './shared/middlewares/error.middleware';

export interface AppDependencies {
  prisma?: Pick<PrismaClient, '$queryRaw'>;
  redis?: Pick<Redis, 'ping'>;
  authRepository?: AuthRepository;
  admissionsRepository?: AdmissionsRepository;
  academicsRepository?: AcademicsRepository;
  documentsRepository?: DocumentsRepository;
}

export function createApp(deps: AppDependencies = {}): Express {
  const app = express();

  const prismaClient = deps.prisma ?? defaultPrisma;
  const redisClient = deps.redis ?? defaultRedis;

  const authRepository =
    deps.authRepository ?? new PrismaRedisAuthRepository(defaultPrisma, defaultRedis);
  const admissionsRepository =
    deps.admissionsRepository ?? new PrismaAdmissionsRepository(defaultPrisma);
  const academicsRepository =
    deps.academicsRepository ?? new PrismaAcademicsRepository(defaultPrisma);
  const documentsRepository =
    deps.documentsRepository ?? new PrismaDocumentsRepository(defaultPrisma);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => {
        const incoming = req.headers['x-request-id'];
        return typeof incoming === 'string' && incoming.length > 0 ? incoming : crypto.randomUUID();
      },
    }),
  );

  // Attach GUEST or verified authenticated ExecutionContext on every request
  app.use(attachAuthContext);

  // API v1 Routes
  app.use('/api/v1/health', createHealthRouter({ prisma: prismaClient, redis: redisClient }));
  app.use('/api/v1/auth', createAuthRouter(authRepository));
  app.use('/api/v1/admissions', createAdmissionsRouter(admissionsRepository));
  app.use('/api/v1/students', createStudentAcademicsRouter(academicsRepository));
  app.use('/api/v1/admin/documents', createAdminDocumentsRouter(documentsRepository));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
