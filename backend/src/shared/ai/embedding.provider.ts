import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env';
import { l2Normalize } from '../utils/vector-math';

export type EmbeddingTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export class EmbeddingRateLimitError extends Error {
  public readonly retryable = true;
  public readonly retryAfterMs?: number;

  constructor(message: string, retryAfterMs?: number) {
    super(message);
    this.name = 'EmbeddingRateLimitError';
    this.retryAfterMs = retryAfterMs;
  }
}

export class EmbeddingTransientError extends Error {
  public readonly retryable = true;

  constructor(message: string) {
    super(message);
    this.name = 'EmbeddingTransientError';
  }
}

export interface EmbeddingProvider {
  readonly modelName: string;
  readonly dimensions: number;
  embedBatch(texts: string[], taskType: EmbeddingTaskType): Promise<number[][]>;
}

function getHttpStatusFromError(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const record = error as Record<string, unknown>;
  if (typeof record.status === 'number') return record.status;
  if (typeof record.statusCode === 'number') return record.statusCode;
  return undefined;
}

function extractMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export class GeminiEmbeddingProvider implements EmbeddingProvider {
  public readonly modelName: string;
  public readonly dimensions: number;
  private readonly fallbackModelName: string;
  private readonly apiKey: string;
  private client: GoogleGenAI | null = null;

  constructor(options?: {
    apiKey?: string;
    modelName?: string;
    fallbackModelName?: string;
    dimensions?: number;
  }) {
    this.apiKey = options?.apiKey ?? env.GEMINI_API_KEY;
    this.modelName = options?.modelName ?? env.GEMINI_EMBEDDING_MODEL;
    this.fallbackModelName = options?.fallbackModelName ?? env.GEMINI_EMBEDDING_FALLBACK_MODEL;
    this.dimensions = options?.dimensions ?? env.EMBEDDING_DIMENSIONS;
  }

  private getClient(): GoogleGenAI {
    if (!this.apiKey.trim()) {
      throw new Error(
        'GEMINI_API_KEY is not configured. Please set GEMINI_API_KEY in backend/.env before ingesting documents.',
      );
    }
    if (!this.client) {
      this.client = new GoogleGenAI({ apiKey: this.apiKey });
    }
    return this.client;
  }

  private async callEmbedModel(
    model: string,
    texts: string[],
    taskType: EmbeddingTaskType,
  ): Promise<number[][]> {
    const ai = this.getClient();
    const response = await ai.models.embedContent({
      model,
      contents: texts,
      config: {
        outputDimensionality: this.dimensions,
        taskType,
      },
    });

    const rawEmbeddings = response.embeddings ?? [];
    if (rawEmbeddings.length !== texts.length) {
      throw new EmbeddingTransientError(
        `Gemini returned ${rawEmbeddings.length} embeddings for ${texts.length} inputs`,
      );
    }

    return rawEmbeddings.map((item, idx) => {
      const values = item.values;
      if (!values || values.length !== this.dimensions) {
        throw new Error(
          `Embedding dimension mismatch at index ${idx}: expected ${this.dimensions}, received ${values?.length ?? 0}`,
        );
      }
      // Normalize L2 after MRL truncation (768-dim) for accurate pgvector cosine similarity
      return l2Normalize(values);
    });
  }

  async embedBatch(texts: string[], taskType: EmbeddingTaskType): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const modelsToTry = [this.modelName];
    if (this.fallbackModelName.trim() && this.fallbackModelName !== this.modelName) {
      modelsToTry.push(this.fallbackModelName.trim());
    }

    let lastError: unknown;
    for (const model of modelsToTry) {
      try {
        return await this.callEmbedModel(model, texts, taskType);
      } catch (error) {
        if (error instanceof EmbeddingRateLimitError || error instanceof EmbeddingTransientError) {
          lastError = error;
          continue;
        }

        const status = getHttpStatusFromError(error);
        const message = extractMessage(error);
        const upperMsg = message.toUpperCase();

        if (status === 429 || upperMsg.includes('RESOURCE_EXHAUSTED') || upperMsg.includes('429')) {
          lastError = new EmbeddingRateLimitError(`Gemini embedding rate limited: ${message}`);
          continue;
        }

        if (
          (status !== undefined && status >= 500) ||
          upperMsg.includes('TIMEOUT') ||
          upperMsg.includes('ECONNRESET') ||
          upperMsg.includes('FETCH FAILED')
        ) {
          lastError = new EmbeddingTransientError(`Gemini embedding transient error: ${message}`);
          continue;
        }

        throw error;
      }
    }

    throw lastError;
  }
}
