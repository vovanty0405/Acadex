import { describe, expect, it, vi } from 'vitest';
import {
  SemanticCacheService,
  buildCacheNamespace,
  cosineSimilarity,
  type CacheClient,
} from '../../modules/chat/semantic-cache.service';
import type { EmbeddingProvider } from '../../shared/ai/embedding.provider';
import { GUEST_CONTEXT, type AuthenticatedContext } from '../../shared/types/auth.types';

const STUDENT_CNTT: AuthenticatedContext = {
  role: 'STUDENT',
  userId: '11111111-1111-4111-8111-111111111111',
  email: 'sv.an@unimind.edu.vn',
  facultyId: '44444444-4444-4444-8444-444444444444',
  majorId: null,
  studentCode: 'SV2022001',
};

const STUDENT_KT: AuthenticatedContext = {
  role: 'STUDENT',
  userId: '11111111-1111-4111-8111-111111111122',
  email: 'sv.binh@unimind.edu.vn',
  facultyId: '44444444-4444-4444-8444-444444444499',
  majorId: null,
  studentCode: 'SV2023002',
};

function createInMemoryRedis(): CacheClient {
  const strings = new Map<string, string>();
  const lists = new Map<string, string[]>();
  return {
    get: async (key) => strings.get(key) ?? null,
    set: async (key, val) => {
      strings.set(key, val);
      return 'OK';
    },
    lrange: async (key, start, stop) => (lists.get(key) ?? []).slice(start, stop + 1),
    lpush: async (key, ...vals) => {
      const existing = lists.get(key) ?? [];
      const updated = [...vals.reverse(), ...existing];
      lists.set(key, updated);
      return updated.length;
    },
    ltrim: async (key, start, stop) => {
      const existing = lists.get(key) ?? [];
      lists.set(key, existing.slice(start, stop + 1));
      return 'OK';
    },
    expire: async () => 1,
  };
}

describe('SemanticCacheService', () => {
  it('isolates cache namespaces by role and faculty and blocks personal/course queries', async () => {
    expect(buildCacheNamespace(GUEST_CONTEXT)).not.toBe(buildCacheNamespace(STUDENT_CNTT));
    expect(buildCacheNamespace(STUDENT_CNTT)).not.toBe(buildCacheNamespace(STUDENT_KT));
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 6);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 6);

    const redis = createInMemoryRedis();
    const embedder: EmbeddingProvider = {
      modelName: 'mock',
      dimensions: 2,
      embedBatch: vi.fn(async (texts: string[]) =>
        texts.map((t) => {
          const norm = t
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/đ/g, 'd')
            .toLowerCase();
          return norm.includes('hoc phi') ? [0.99, 0.14] : [0.0, 1.0];
        }),
      ),
    };

    const cache = new SemanticCacheService({
      redis,
      embeddingProvider: embedder,
      similarityThreshold: 0.95,
    });

    // Personal queries are never cacheable
    expect(cache.isCacheableQuery('Điểm kỳ này của mình đủ xét học bổng loại Giỏi không?')).toBe(false);
    expect(cache.isCacheableQuery('Nếu học cải thiện môn Mạng máy tính lên A thì GPA tăng bao nhiêu?')).toBe(false);
    expect(cache.isCacheableQuery('Học phí ngành CNTT', 'IT3080')).toBe(false);

    // Store in GUEST namespace
    await cache.store(GUEST_CONTEXT, 'Học phí ngành CNTT 2026 là bao nhiêu?', {
      answer: 'Học phí 28 triệu/năm.',
      citations: [],
      toolsInvoked: ['getAdmissionScores'],
    });

    // Exact match hit for GUEST (diacritic-insensitive!)
    const exactHit = await cache.lookup(GUEST_CONTEXT, 'hoc phi nganh cntt 2026 la bao nhieu');
    expect(exactHit?.answer).toBe('Học phí 28 triệu/năm.');

    // Semantic match hit for GUEST (cosine ~1.0 >= 0.95)
    const semanticHit = await cache.lookup(GUEST_CONTEXT, 'Cho hoi hoc phi CNTT?');
    expect(semanticHit?.answer).toBe('Học phí 28 triệu/năm.');

    // Namespace isolation: STUDENT_KT cannot read GUEST cache entry
    const crossScopeMiss = await cache.lookup(STUDENT_KT, 'Học phí ngành CNTT 2026 là bao nhiêu?');
    expect(crossScopeMiss).toBeNull();
  });
});
