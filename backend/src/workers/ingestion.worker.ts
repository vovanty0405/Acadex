import { Worker, type Job } from 'bullmq';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { prisma } from '../config/prisma';
import {
  DOCUMENT_INGESTION_QUEUE,
  createBullConnectionOptions,
  getDlqQueue,
  type IngestionJobData,
} from '../config/queues';
import { redis } from '../config/redis';
import {
  RedisProgressPublisher,
  RedisScopeCacheInvalidator,
} from '../modules/documents/progress.pubsub';
import { GeminiEmbeddingProvider } from '../shared/ai/embedding.provider';
import { EmbeddingBatcher } from './embedding.batcher';
import { IngestionProcessor, PrismaIngestionDocumentStore } from './ingestion.processor';

export function createIngestionWorker(): Worker<IngestionJobData> {
  const store = new PrismaIngestionDocumentStore(prisma);
  const progressPublisher = new RedisProgressPublisher(redis);
  const cacheInvalidator = new RedisScopeCacheInvalidator(redis);
  const embeddingProvider = new GeminiEmbeddingProvider();
  const embeddingBatcher = new EmbeddingBatcher(embeddingProvider, {
    batchSize: env.EMBEDDING_BATCH_SIZE,
    minDelayMs: env.EMBEDDING_MIN_DELAY_MS,
    maxRetries: env.EMBEDDING_MAX_RETRIES,
  });

  const processor = new IngestionProcessor({
    store,
    embeddingBatcher,
    progressPublisher,
    cacheInvalidator,
  });

  const worker = new Worker<IngestionJobData>(
    DOCUMENT_INGESTION_QUEUE,
    async (job: Job<IngestionJobData>) => {
      logger.info(
        { jobId: job.id, documentId: job.data.documentId, attempt: job.attemptsMade + 1 },
        'Starting document ingestion job',
      );
      const result = await processor.process(job.data.documentId);
      logger.info(
        { jobId: job.id, documentId: result.documentId, chunkCount: result.chunkCount },
        'Document ingestion job completed',
      );
      return result;
    },
    {
      connection: createBullConnectionOptions(),
      concurrency: env.INGESTION_CONCURRENCY,
      limiter: {
        max: env.INGESTION_RATE_LIMIT_MAX,
        duration: env.INGESTION_RATE_LIMIT_DURATION_MS,
      },
    },
  );

  worker.on('failed', (job, err) => {
    void (async () => {
      if (!job) {
        logger.error({ err }, 'Ingestion worker encountered error without job context');
        return;
      }

      const maxAttempts = job.opts.attempts ?? 1;
      const exhausted = job.attemptsMade >= maxAttempts;

      logger.error(
        {
          jobId: job.id,
          documentId: job.data.documentId,
          attemptsMade: job.attemptsMade,
          maxAttempts,
          exhausted,
          err,
        },
        exhausted ? 'Ingestion job exhausted retries -> moving to DLQ' : 'Ingestion job failed (will retry)',
      );

      if (!exhausted) return;

      const errorMessage = err.message.slice(0, 1000);
      try {
        await store.updateProgress(job.data.documentId, {
          status: 'FAILED',
          progressPercent: 0,
          errorMessage,
        });
      } catch (updateErr) {
        logger.error({ updateErr, documentId: job.data.documentId }, 'Failed to mark document FAILED');
      }

      try {
        await progressPublisher.publish({
          documentId: job.data.documentId,
          status: 'FAILED',
          stage: 'FAILED',
          progressPercent: 0,
          chunkCount: 0,
          errorMessage,
          updatedAt: new Date().toISOString(),
        });
      } catch (pubErr) {
        logger.warn({ pubErr, documentId: job.data.documentId }, 'Failed to publish FAILED event');
      }

      try {
        await getDlqQueue().add('failed-ingestion', {
          ...job.data,
          originalJobId: job.id ?? 'unknown',
          failedReason: errorMessage,
          attemptsMade: job.attemptsMade,
          failedAt: new Date().toISOString(),
        });
      } catch (dlqErr) {
        logger.error({ dlqErr, jobId: job.id }, 'Failed to enqueue job into DLQ');
      }
    })();
  });

  return worker;
}
