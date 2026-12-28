import { z } from 'zod';
import { env } from '../../../config/env';
import type { RerankCandidate, RerankItem, RerankerProvider } from './reranker.interface';

const cohereResponseSchema = z.object({
  results: z.array(
    z.object({
      index: z.number().int().min(0),
      relevance_score: z.number(),
    }),
  ),
});

export interface CohereRerankerOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  endpointUrl?: string;
}

export class CohereRerankerProvider implements RerankerProvider {
  public readonly providerName = 'cohere';
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly endpointUrl: string;

  constructor(options: CohereRerankerOptions = {}) {
    this.apiKey = options.apiKey ?? env.COHERE_API_KEY;
    this.model = options.model ?? env.COHERE_RERANK_MODEL;
    this.timeoutMs = options.timeoutMs ?? env.RERANKER_TIMEOUT_MS;
    this.endpointUrl = options.endpointUrl ?? 'https://api.cohere.com/v2/rerank';
  }

  async rerank(query: string, candidates: RerankCandidate[], topN: number): Promise<RerankItem[]> {
    if (candidates.length === 0 || topN <= 0) {
      return [];
    }

    if (!this.apiKey.trim()) {
      throw new Error('COHERE_API_KEY is not configured');
    }

    const response = await fetch(this.endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        query,
        documents: candidates.map((c) => c.text),
        top_n: Math.min(topN, candidates.length),
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(`Cohere Rerank failed with HTTP ${response.status}: ${errorText.slice(0, 200)}`);
    }

    const json: unknown = await response.json();
    const parsed = cohereResponseSchema.safeParse(json);
    if (!parsed.success) {
      throw new Error('Cohere Rerank returned an invalid response payload');
    }

    const mapped: RerankItem[] = [];
    for (const item of parsed.data.results) {
      const candidate = candidates[item.index];
      if (!candidate) continue;
      mapped.push({
        id: candidate.id,
        score: item.relevance_score,
        originalIndex: item.index,
      });
    }

    return mapped;
  }
}
