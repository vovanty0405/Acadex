export interface RerankCandidate {
  id: string;
  text: string;
}

export interface RerankItem {
  id: string;
  score: number;
  originalIndex: number;
}

export interface RerankerProvider {
  readonly providerName: string;
  rerank(query: string, candidates: RerankCandidate[], topN: number): Promise<RerankItem[]>;
}
