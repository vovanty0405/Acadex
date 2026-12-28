import { env } from './config/env';
import { logger } from './config/logger';
import { disconnectPrisma } from './config/prisma';
import { closeQueues } from './config/queues';
import { disconnectRedis } from './config/redis';
import { createIngestionWorker } from './workers/ingestion.worker';

const worker = createIngestionWorker();

logger.info(
  {
    concurrency: env.INGESTION_CONCURRENCY,
    rateLimitMax: env.INGESTION_RATE_LIMIT_MAX,
    rateLimitDurationMs: env.INGESTION_RATE_LIMIT_DURATION_MS,
    embeddingBatchSize: env.EMBEDDING_BATCH_SIZE,
    embeddingModel: env.GEMINI_EMBEDDING_MODEL,
  },
  'UniMind BullMQ ingestion worker started',
);

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info({ signal }, 'Worker graceful shutdown initiated');
  try {
    await worker.close();
    await Promise.allSettled([closeQueues(), disconnectPrisma(), disconnectRedis()]);
    logger.info('Worker closed cleanly. Exiting.');
    process.exit(0);
  } catch (err) {
    logger.error({ err }, 'Error during worker shutdown');
    process.exit(1);
  }
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
