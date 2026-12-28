import crypto from 'node:crypto';
import type Redis from 'ioredis';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import type { EmbeddingProvider } from '../../shared/ai/embedding.provider';
import type { ExecutionContext } from '../../shared/types/auth.types';
import type { CitationItem } from '../agent/tools/tool.interface';
import { normalizeVietnameseForTokens } from '../search/fts-query.utils';

export interface CachedChatAnswer {
  answer: string;
  citations: CitationItem[];
  toolsInvoked: string[];
  queryHash: string;
  embedding: number[];
  createdAt: string;
}

export interface CacheClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'EX', ttlSeconds: number): Promise<unknown>;
  lrange(key: string, start: number, stop: number): Promise<string[]>;
  lpush(key: string, ...values: string[]): Promise<number>;
  ltrim(key: string, start: number, stop: number): Promise<unknown>;
  expire(key: string, ttlSeconds: number): Promise<unknown>;
}

const PERSONAL_QUERY_PATTERNS = [
  /diem\s+cua\s+(minh|toi|em)/i,
  /gpa\s+cua\s+(minh|toi|em)/i,
  /bang\s+diem/i,
  /hoc\s+cai\s+thien/i,
  /cai\s+thien\s+mon/i,
  /tin\s+chi\s+con\s+thieu/i,
  /hoc\s+bong\s+cua\s+(minh|toi|em)/i,
  /diem\s+ky\s+nay/i,
  /du\s+dieu\s+kien\s+xet\s+hoc\s+bong/i,
  /mon\s+hoc\s+cua\s+(minh|toi|em)/i,
  /mon\s+dang\s+hoc/i,
];

const MAX_ENTRIES_PER_NAMESPACE = 50;

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export function buildCacheNamespace(ctx: ExecutionContext): string {
  if (ctx.role === 'GUEST') {
    return 'unimind:semcache:PUBLIC_ADMISSION:guest';
  }
  if (ctx.role === 'ADMIN') {
    return 'unimind:semcache:ADMIN:all';
  }
  if (ctx.facultyId) {
    return `unimind:semcache:FACULTY:${ctx.facultyId}:${ctx.role}`;
  }
  return `unimind:semcache:SCHOOL_WIDE:${ctx.role}`;
}

export function hashNormalizedQuery(query: string): string {
  const normalized = normalizeVietnameseForTokens(query)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export interface SemanticCacheOptions {
  redis: CacheClient | Pick<Redis, 'get' | 'set' | 'lrange' | 'lpush' | 'ltrim' | 'expire'>;
  embeddingProvider?: EmbeddingProvider | null;
  ttlSeconds?: number;
  similarityThreshold?: number;
}

export class SemanticCacheService {
  private readonly ttlSeconds: number;
  private readonly similarityThreshold: number;

  constructor(private readonly options: SemanticCacheOptions) {
    this.ttlSeconds = options.ttlSeconds ?? env.SEMANTIC_CACHE_TTL_SECONDS;
    this.similarityThreshold = options.similarityThreshold ?? env.SEMANTIC_CACHE_THRESHOLD;
  }

  isCacheableQuery(message: string, courseCode?: string): boolean {
    if (courseCode && courseCode.trim().length > 0) {
      return false;
    }
    const normalized = normalizeVietnameseForTokens(message);
    return !PERSONAL_QUERY_PATTERNS.some((pattern) => pattern.test(normalized));
  }

  async lookup(
    ctx: ExecutionContext,
    message: string,
  ): Promise<Omit<CachedChatAnswer, 'embedding' | 'queryHash' | 'createdAt'> | null> {
    if (!this.isCacheableQuery(message)) {
      return null;
    }

    const ns = buildCacheNamespace(ctx);
    const queryHash = hashNormalizedQuery(message);
    const exactKey = `${ns}:exact:${queryHash}`;

    try {
      const exactRaw = await this.options.redis.get(exactKey);
      if (exactRaw) {
        const parsed = JSON.parse(exactRaw) as CachedChatAnswer;
        return {
          answer: parsed.answer,
          citations: parsed.citations,
          toolsInvoked: parsed.toolsInvoked,
        };
      }

      if (!this.options.embeddingProvider) {
        return null;
      }

      const listKey = `${ns}:recent`;
      const recentItems = await this.options.redis.lrange(listKey, 0, MAX_ENTRIES_PER_NAMESPACE - 1);
      if (recentItems.length === 0) {
        return null;
      }

      const [queryVector] = await this.options.embeddingProvider.embedBatch(
        [message],
        'RETRIEVAL_QUERY',
      );
      if (!queryVector) return null;

      let bestMatch: CachedChatAnswer | null = null;
      let bestScore = -1;

      for (const rawItem of recentItems) {
        try {
          const item = JSON.parse(rawItem) as CachedChatAnswer;
          if (!Array.isArray(item.embedding) || item.embedding.length !== queryVector.length) {
            continue;
          }
          const score = cosineSimilarity(queryVector, item.embedding);
          if (score > bestScore) {
            bestScore = score;
            bestMatch = item;
          }
        } catch {
          // Skip malformed cache entry
        }
      }

      if (bestMatch && bestScore >= this.similarityThreshold) {
        return {
          answer: bestMatch.answer,
          citations: bestMatch.citations,
          toolsInvoked: bestMatch.toolsInvoked,
        };
      }
    } catch (err) {
      logger.warn({ err, namespace: ns }, 'Semantic cache lookup failed — continuing with cache miss');
    }

    return null;
  }

  async store(
    ctx: ExecutionContext,
    message: string,
    payload: { answer: string; citations: CitationItem[]; toolsInvoked: string[] },
  ): Promise<void> {
    if (!this.isCacheableQuery(message)) {
      return;
    }

    const ns = buildCacheNamespace(ctx);
    const queryHash = hashNormalizedQuery(message);
    const exactKey = `${ns}:exact:${queryHash}`;
    const listKey = `${ns}:recent`;

    try {
      let embedding: number[] = [];
      if (this.options.embeddingProvider) {
        try {
          const [vec] = await this.options.embeddingProvider.embedBatch([message], 'RETRIEVAL_QUERY');
          embedding = vec ?? [];
        } catch {
          // Exact-match cache still works even if embedding API is temporarily throttled
          embedding = [];
        }
      }

      const entry: CachedChatAnswer = {
        answer: payload.answer,
        citations: payload.citations,
        toolsInvoked: payload.toolsInvoked,
        queryHash,
        embedding,
        createdAt: new Date().toISOString(),
      };

      const serialized = JSON.stringify(entry);
      await this.options.redis.set(exactKey, serialized, 'EX', this.ttlSeconds);

      if (embedding.length > 0) {
        await this.options.redis.lpush(listKey, serialized);
        await this.options.redis.ltrim(listKey, 0, MAX_ENTRIES_PER_NAMESPACE - 1);
        await this.options.redis.expire(listKey, this.ttlSeconds);
      }
    } catch (err) {
      logger.warn({ err, namespace: ns }, 'Semantic cache store failed');
    }
  }
}
