import type { RerankCandidate, RerankItem, RerankerProvider } from './reranker.interface';

export class NoopRerankerProvider implements RerankerProvider {
  public readonly providerName = 'none';

  async rerank(_query: string, candidates: RerankCandidate[], topN: number): Promise<RerankItem[]> {
    return candidates.slice(0, Math.max(0, topN)).map((candidate, index) => ({
      id: candidate.id,
      score: 1 / (index + 1),
      originalIndex: index,
    }));
  }
}
