import type { AccessScope, DocumentStatus } from '@prisma/client';
import type Redis from 'ioredis';

export type IngestionStage =
  | 'QUEUED'
  | 'PARSING'
  | 'CHUNKING'
  | 'EMBEDDING'
  | 'INDEXING'
  | 'READY'
  | 'FAILED';

export interface ProgressEvent {
  documentId: string;
  status: DocumentStatus;
  stage: IngestionStage;
  progressPercent: number;
  chunkCount: number;
  errorMessage: string | null;
  updatedAt: string;
}

export interface ProgressPublisher {
  publish(event: ProgressEvent): Promise<void>;
}

export interface ScopeCacheInvalidator {
  invalidateScope(
    scope: AccessScope,
    facultyId: string | null,
    courseId: string | null,
  ): Promise<number>;
}

export function getDocProgressChannel(documentId: string): string {
  return `unimind:doc-progress:${documentId}`;
}

export function getSemanticCacheScopePrefix(
  scope: AccessScope,
  facultyId: string | null,
  courseId: string | null,
): string {
  if (scope === 'COURSE' && courseId) {
    return `unimind:semcache:COURSE:${courseId}:`;
  }
  if (scope === 'FACULTY' && facultyId) {
    return `unimind:semcache:FACULTY:${facultyId}:`;
  }
  return `unimind:semcache:${scope}:`;
}

export class RedisProgressPublisher implements ProgressPublisher {
  constructor(private readonly redis: Pick<Redis, 'publish'>) {}

  async publish(event: ProgressEvent): Promise<void> {
    await this.redis.publish(getDocProgressChannel(event.documentId), JSON.stringify(event));
  }
}

export class RedisScopeCacheInvalidator implements ScopeCacheInvalidator {
  constructor(private readonly redis: Pick<Redis, 'scan' | 'del'>) {}

  async invalidateScope(
    scope: AccessScope,
    facultyId: string | null,
    courseId: string | null,
  ): Promise<number> {
    const prefix = getSemanticCacheScopePrefix(scope, facultyId, courseId);
    const pattern = `${prefix}*`;
    let cursor = '0';
    let deletedTotal = 0;

    do {
      const [nextCursor, keys] = await this.redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      cursor = nextCursor;
      if (keys.length > 0) {
        deletedTotal += await this.redis.del(...keys);
      }
    } while (cursor !== '0');

    return deletedTotal;
  }
}
