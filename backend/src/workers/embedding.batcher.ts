import {
  EmbeddingRateLimitError,
  EmbeddingTransientError,
  type EmbeddingProvider,
  type EmbeddingTaskType,
} from '../shared/ai/embedding.provider';

export interface EmbeddingBatcherOptions {
  batchSize: number;
  minDelayMs: number;
  maxRetries: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

function isRetryableError(error: unknown): boolean {
  return error instanceof EmbeddingRateLimitError || error instanceof EmbeddingTransientError;
}

export class EmbeddingBatcher {
  private readonly batchSize: number;
  private readonly minDelayMs: number;
  private readonly maxRetries: number;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(
    private readonly provider: EmbeddingProvider,
    options: EmbeddingBatcherOptions,
  ) {
    if (options.batchSize < 1) {
      throw new Error('batchSize must be >= 1');
    }
    this.batchSize = options.batchSize;
    this.minDelayMs = Math.max(0, options.minDelayMs);
    this.maxRetries = Math.max(0, options.maxRetries);
    this.baseBackoffMs = options.baseBackoffMs ?? 1500;
    this.maxBackoffMs = options.maxBackoffMs ?? 30000;
    this.sleep = options.sleepFn ?? defaultSleep;
  }

  private async embedSingleBatchWithRetry(
    batch: string[],
    taskType: EmbeddingTaskType,
  ): Promise<number[][]> {
    let attempt = 0;

    while (true) {
      try {
        return await this.provider.embedBatch(batch, taskType);
      } catch (error) {
        if (!isRetryableError(error) || attempt >= this.maxRetries) {
          throw error;
        }

        const retryAfterMs =
          error instanceof EmbeddingRateLimitError ? error.retryAfterMs : undefined;
        const expDelay = Math.min(this.baseBackoffMs * 2 ** attempt, this.maxBackoffMs);
        const jitter = Math.floor(Math.random() * Math.min(250, expDelay * 0.1 + 1));
        const waitMs = retryAfterMs ?? expDelay + jitter;

        attempt += 1;
        await this.sleep(waitMs);
      }
    }
  }

  async embedAll(
    texts: string[],
    taskType: EmbeddingTaskType = 'RETRIEVAL_DOCUMENT',
    onProgress?: (completed: number, total: number) => Promise<void> | void,
  ): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const total = texts.length;
    const allVectors: number[][] = [];

    for (let offset = 0; offset < total; offset += this.batchSize) {
      if (offset > 0 && this.minDelayMs > 0) {
        await this.sleep(this.minDelayMs);
      }

      const batch = texts.slice(offset, offset + this.batchSize);
      const vectors = await this.embedSingleBatchWithRetry(batch, taskType);
      allVectors.push(...vectors);

      if (onProgress) {
        await onProgress(allVectors.length, total);
      }
    }

    return allVectors;
  }
}
