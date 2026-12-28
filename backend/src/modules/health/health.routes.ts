import type { PrismaClient } from '@prisma/client';
import type Redis from 'ioredis';
import { Router, type Request, type Response } from 'express';

export interface HealthDependencies {
  prisma: Pick<PrismaClient, '$queryRaw'>;
  redis: Pick<Redis, 'ping'>;
}

export function createHealthRouter(deps: HealthDependencies): Router {
  const router = Router();

  router.get('/', async (_req: Request, res: Response): Promise<void> => {
    const [dbResult, redisResult] = await Promise.allSettled([
      deps.prisma.$queryRaw`SELECT 1`,
      deps.redis.ping(),
    ]);

    const dbOk = dbResult.status === 'fulfilled';
    const redisOk = redisResult.status === 'fulfilled' && redisResult.value === 'PONG';
    const healthy = dbOk && redisOk;

    res.status(healthy ? 200 : 503).json({
      status: healthy ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      services: {
        database: dbOk ? 'up' : 'down',
        redis: redisOk ? 'up' : 'down',
      },
    });
  });

  return router;
}
