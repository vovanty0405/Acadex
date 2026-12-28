import { Queue, type ConnectionOptions } from 'bullmq';
import { env } from './env';

export const DOCUMENT_INGESTION_QUEUE = 'document-ingestion';
export const DOCUMENT_INGESTION_DLQ = 'document-ingestion-dlq';

export interface IngestionJobData {
  documentId: string;
  version: number;
  triggeredBy: string;
}

export interface DlqJobData extends IngestionJobData {
  originalJobId: string;
  failedReason: string;
  attemptsMade: number;
  failedAt: string;
}

export function createBullConnectionOptions(redisUrl: string = env.REDIS_URL): ConnectionOptions {
  const parsed = new URL(redisUrl);
  const dbPath = parsed.pathname.replace('/', '');
  const db = dbPath ? Number.parseInt(dbPath, 10) : 0;

  return {
    host: parsed.hostname || 'localhost',
    port: parsed.port ? Number.parseInt(parsed.port, 10) : 6379,
    ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    ...(Number.isFinite(db) && db > 0 ? { db } : {}),
    ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
  };
}

let ingestionQueueInstance: Queue<IngestionJobData> | null = null;
let dlqQueueInstance: Queue<DlqJobData> | null = null;

export function getIngestionQueue(): Queue<IngestionJobData> {
  if (!ingestionQueueInstance) {
    ingestionQueueInstance = new Queue<IngestionJobData>(DOCUMENT_INGESTION_QUEUE, {
      connection: createBullConnectionOptions(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
        removeOnComplete: { count: 200 },
        removeOnFail: { count: 200 },
      },
    });
  }
  return ingestionQueueInstance;
}

export function getDlqQueue(): Queue<DlqJobData> {
  if (!dlqQueueInstance) {
    dlqQueueInstance = new Queue<DlqJobData>(DOCUMENT_INGESTION_DLQ, {
      connection: createBullConnectionOptions(),
      defaultJobOptions: {
        removeOnComplete: false,
        removeOnFail: false,
      },
    });
  }
  return dlqQueueInstance;
}

export async function closeQueues(): Promise<void> {
  const tasks: Array<Promise<void>> = [];
  if (ingestionQueueInstance) {
    tasks.push(ingestionQueueInstance.close());
    ingestionQueueInstance = null;
  }
  if (dlqQueueInstance) {
    tasks.push(dlqQueueInstance.close());
    dlqQueueInstance = null;
  }
  await Promise.allSettled(tasks);
}
