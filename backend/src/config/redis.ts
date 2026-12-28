import Redis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

export function createRedisClient(): Redis {
  const client = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null, // Required for BullMQ compatibility in Stage 2
    lazyConnect: env.NODE_ENV === 'test',
    retryStrategy(times) {
      if (env.NODE_ENV === 'test') return null;
      return Math.min(times * 200, 3000);
    },
  });

  client.on('error', (err: Error) => {
    logger.error({ err }, 'Redis client error');
  });

  client.on('connect', () => {
    logger.info('Redis client connected');
  });

  return client;
}

export const redis = createRedisClient();

export async function disconnectRedis(): Promise<void> {
  if (redis.status !== 'end') {
    await redis.quit();
  }
}
