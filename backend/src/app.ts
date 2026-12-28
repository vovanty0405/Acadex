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
import { AcademicsService } from './modules/academics/academics.service';
import {
  PrismaAdmissionsRepository,
  type AdmissionsRepository,
} from './modules/admissions/admissions.repository';
import { createAdmissionsRouter } from './modules/admissions/admissions.routes';
import { AdmissionsService } from './modules/admissions/admissions.service';
import {
  GeminiAgentLlmProvider,
  type AgentLlmProvider,
} from './modules/agent/llm.provider';
import { AgentOrchestratorService } from './modules/agent/orchestrator.service';
import { createAdmissionTools } from './modules/agent/tools/admission.tools';
import { createKnowledgeBaseTool } from './modules/agent/tools/knowledge.tool';
import { createStudentTools } from './modules/agent/tools/student.tools';
import { AgentToolRegistry } from './modules/agent/tools/tool-registry';
import {
  createAdminAnalyticsRouter,
  createAdminDataRouter,
  createAdminMetadataRouter,
} from './modules/analytics/analytics.routes';
import {
  PrismaAnalyticsRepository,
  type AnalyticsRepository,
} from './modules/analytics/analytics.service';
import { PrismaRedisAuthRepository, type AuthRepository } from './modules/auth/auth.repository';
import { createAuthRouter } from './modules/auth/auth.routes';
import { PrismaChatRepository, type ChatRepository } from './modules/chat/chat.repository';
import { createChatRouter } from './modules/chat/chat.routes';
import { SemanticCacheService } from './modules/chat/semantic-cache.service';
import {
  BullMqIngestionQueueProducer,
  type IngestionQueueProducer,
} from './modules/documents/documents.queue-producer';
import {
  PrismaDocumentsRepository,
  type DocumentsRepository,
} from './modules/documents/documents.repository';
import {
  createAdminDocumentsRouter,
  createAdminQueuesRouter,
} from './modules/documents/documents.routes';
import { DocumentsService } from './modules/documents/documents.service';
import {
  RedisScopeCacheInvalidator,
  type ScopeCacheInvalidator,
} from './modules/documents/progress.pubsub';
import { createHealthRouter } from './modules/health/health.routes';
import { createManagementRouter } from './modules/management/management.routes';
import { ManagementService } from './modules/management/management.service';
import { HybridSearchService } from './modules/search/hybrid-search.service';
import { createRerankerProvider } from './modules/search/reranker/reranker.factory';
import type { RerankerProvider } from './modules/search/reranker/reranker.interface';
import { PrismaSearchRepository, type SearchRepository } from './modules/search/search.repository';
import { createCitationsRouter, createSearchRouter } from './modules/search/search.routes';
import {
  GeminiEmbeddingProvider,
  type EmbeddingProvider,
} from './shared/ai/embedding.provider';
import { attachAuthContext } from './shared/middlewares/auth.middleware';
import { errorHandler, notFoundHandler } from './shared/middlewares/error.middleware';

export interface AppDependencies {
  prisma?: Pick<PrismaClient, '$queryRaw'>;
  redis?: Pick<Redis, 'ping'>;
  authRepository?: AuthRepository;
  admissionsRepository?: AdmissionsRepository;
  academicsRepository?: AcademicsRepository;
  documentsRepository?: DocumentsRepository;
  ingestionQueueProducer?: IngestionQueueProducer;
  cacheInvalidator?: ScopeCacheInvalidator;
  redisSubscriberFactory?: () => Pick<Redis, 'subscribe' | 'unsubscribe' | 'on' | 'quit'>;
  searchRepository?: SearchRepository;
  embeddingProvider?: EmbeddingProvider;
  rerankerProvider?: RerankerProvider;
  llmProvider?: AgentLlmProvider;
  semanticCache?: SemanticCacheService;
  chatRepository?: ChatRepository;
  analyticsRepository?: AnalyticsRepository;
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
  const ingestionQueueProducer =
    deps.ingestionQueueProducer ?? new BullMqIngestionQueueProducer();
  const cacheInvalidator =
    deps.cacheInvalidator ?? new RedisScopeCacheInvalidator(defaultRedis);
  const redisSubscriberFactory =
    deps.redisSubscriberFactory ?? (() => defaultRedis.duplicate());
  const searchRepository = deps.searchRepository ?? new PrismaSearchRepository(defaultPrisma);
  const embeddingProvider = deps.embeddingProvider ?? new GeminiEmbeddingProvider();
  const rerankerProvider = deps.rerankerProvider ?? createRerankerProvider();
  const chatRepository = deps.chatRepository ?? new PrismaChatRepository(defaultPrisma);
  const analyticsRepository =
    deps.analyticsRepository ?? new PrismaAnalyticsRepository(defaultPrisma);
  const llmProvider = deps.llmProvider ?? new GeminiAgentLlmProvider();

  const admissionsService = new AdmissionsService(admissionsRepository);
  const academicsService = new AcademicsService(academicsRepository);
  const documentsService = new DocumentsService(
    documentsRepository,
    ingestionQueueProducer,
    cacheInvalidator,
  );
  const managementService = new ManagementService(defaultPrisma);
  const hybridSearchService = new HybridSearchService({
    searchRepository,
    embeddingProvider,
    rerankerProvider,
  });

  const semanticCache =
    deps.semanticCache ??
    new SemanticCacheService({
      redis: defaultRedis,
      embeddingProvider,
    });

  const toolRegistry = new AgentToolRegistry([
    ...createAdmissionTools(admissionsService),
    ...createStudentTools(academicsService),
    createKnowledgeBaseTool(hybridSearchService),
  ]);

  const orchestrator = new AgentOrchestratorService(
    llmProvider,
    toolRegistry,
    semanticCache,
    chatRepository,
  );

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
  app.use('/api/v1/admissions', createAdmissionsRouter(admissionsService));
  app.use('/api/v1/students', createStudentAcademicsRouter(academicsService));
  app.use('/api/v1/search', createSearchRouter(hybridSearchService));
  app.use('/api/v1/citations', createCitationsRouter(hybridSearchService));
  app.use('/api/v1/chat', createChatRouter(orchestrator, chatRepository));
  app.use(
    '/api/v1/admin/documents',
    createAdminDocumentsRouter(documentsService, redisSubscriberFactory),
  );
  app.use('/api/v1/admin/queues', createAdminQueuesRouter(documentsService));
  app.use('/api/v1/admin/analytics', createAdminAnalyticsRouter(analyticsRepository));
  app.use('/api/v1/admin/metadata', createAdminMetadataRouter(analyticsRepository));
  app.use('/api/v1/admin/manage', createManagementRouter(managementService));
  app.use('/api/v1/admin', createAdminDataRouter(admissionsService, academicsService));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
