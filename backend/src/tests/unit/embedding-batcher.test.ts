import { describe, expect, it, vi } from 'vitest';
import {
  EmbeddingRateLimitError,
  type EmbeddingProvider,
} from '../../shared/ai/embedding.provider';
import { l2Normalize, toPgVectorLiteral } from '../../shared/utils/vector-math';
import { EmbeddingBatcher } from '../../workers/embedding.batcher';

describe('vector-math & EmbeddingBatcher', () => {
  it('L2-normalizes vectors and formats pgvector literals with dimension checks', () => {
    const normalized = l2Normalize([3, 4]);
    expect(normalized[0]).toBeCloseTo(0.6, 5);
    expect(normalized[1]).toBeCloseTo(0.8, 5);

    expect(l2Normalize([0, 0])).toEqual([0, 0]);
    expect(toPgVectorLiteral([0.6, 0.8], 2)).toBe('[0.6,0.8]');
    expect(() => toPgVectorLiteral([0.6], 2)).toThrow('dimension mismatch');
  });

  it('batches texts, retries on 429 rate limits with backoff, and reports progress', async () => {
    let callCount = 0;
    const sleepCalls: number[] = [];
    const progressEvents: Array<[number, number]> = [];

    const mockProvider: EmbeddingProvider = {
      modelName: 'mock-embed',
      dimensions: 3,
      embedBatch: vi.fn(async (texts: string[]) => {
        callCount += 1;
        // Fail the first attempt of batch #1 with 429
        if (callCount === 1) {
          throw new EmbeddingRateLimitError('429 RESOURCE_EXHAUSTED');
        }
        return texts.map(() => [0.1, 0.2, 0.3]);
      }),
    };

    const batcher = new EmbeddingBatcher(mockProvider, {
      batchSize: 2,
      minDelayMs: 50,
      maxRetries: 3,
      baseBackoffMs: 100,
      sleepFn: async (ms: number) => {
        sleepCalls.push(ms);
      },
    });

    const vectors = await batcher.embedAll(
      ['a', 'b', 'c', 'd', 'e'],
      'RETRIEVAL_DOCUMENT',
      (done, total) => {
        progressEvents.push([done, total]);
      },
    );

    expect(vectors).toHaveLength(5);
    // 3 batches + 1 retry on batch 1 = 4 calls
    expect(mockProvider.embedBatch).toHaveBeenCalledTimes(4);
    expect(progressEvents).toEqual([
      [2, 5],
      [4, 5],
      [5, 5],
    ]);
    // 1 backoff sleep (>=100) + 2 inter-batch pacing sleeps (50ms each)
    expect(sleepCalls).toHaveLength(3);
    expect(sleepCalls[0]).toBeGreaterThanOrEqual(100);
    expect(sleepCalls[1]).toBe(50);
    expect(sleepCalls[2]).toBe(50);
  });

  it('throws when 429 retries are exhausted', async () => {
    const failingProvider: EmbeddingProvider = {
      modelName: 'mock-embed',
      dimensions: 2,
      embedBatch: vi.fn(async () => {
        throw new EmbeddingRateLimitError('Quota exhausted');
      }),
    };

    const batcher = new EmbeddingBatcher(failingProvider, {
      batchSize: 2,
      minDelayMs: 0,
      maxRetries: 2,
      baseBackoffMs: 10,
      sleepFn: async () => {},
    });

    await expect(batcher.embedAll(['a', 'b'])).rejects.toBeInstanceOf(EmbeddingRateLimitError);
    // Initial attempt + 2 retries = 3 calls
    expect(failingProvider.embedBatch).toHaveBeenCalledTimes(3);
  });
});
