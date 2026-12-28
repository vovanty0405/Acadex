import { env } from '../../config/env';
import { logger } from '../../config/logger';
import type { EmbeddingProvider } from '../../shared/ai/embedding.provider';
import { NotFoundError } from '../../shared/errors/app-error';
import type { ExecutionContext } from '../../shared/types/auth.types';
import type { RerankerProvider } from './reranker/reranker.interface';
import { reciprocalRankFusion } from './rrf';
import type { SearchRepository } from './search.repository';
import {
  formatCitationLabel,
  type CitationDetailRecord,
  type FusedChunkCandidate,
  type HybridSearchResponse,
  type RankedSearchResult,
  type RetrievedChunkRecord,
  type SearchCategory,
  type SearchMode,
} from './search.types';

export interface SearchParams {
  query: string;
  topK?: number;
  category?: SearchCategory;
  courseCode?: string;
  mode?: SearchMode;
}

export interface HybridSearchServiceOptions {
  searchRepository: SearchRepository;
  embeddingProvider: EmbeddingProvider;
  rerankerProvider: RerankerProvider;
  rrfK?: number;
  candidateLimit?: number;
  rerankCandidateLimit?: number;
}

function toRankedResult(
  candidate: FusedChunkCandidate,
  rerankScore: number | null,
  finalScore: number,
): RankedSearchResult {
  return {
    ...candidate,
    rerankScore,
    finalScore,
    citationLabel: formatCitationLabel(
      candidate.originalFilename || candidate.documentTitle,
      candidate.pageNumber,
      candidate.slideNumber,
    ),
  };
}

export class HybridSearchService {
  private readonly rrfK: number;
  private readonly candidateLimit: number;
  private readonly rerankCandidateLimit: number;

  constructor(private readonly options: HybridSearchServiceOptions) {
    this.rrfK = options.rrfK ?? env.HYBRID_RRF_K;
    this.candidateLimit = options.candidateLimit ?? env.HYBRID_CANDIDATE_LIMIT;
    this.rerankCandidateLimit = options.rerankCandidateLimit ?? env.HYBRID_RERANK_CANDIDATES;
  }

  async search(ctx: ExecutionContext, params: SearchParams): Promise<HybridSearchResponse> {
    const startMs = Date.now();
    const mode: SearchMode = params.mode ?? 'hybrid';
    const topK = Math.max(1, Math.min(params.topK ?? 5, 20));
    const queryOptions = {
      limit: this.candidateLimit,
      category: params.category,
      courseCode: params.courseCode,
    };

    if (mode === 'fts_only') {
      const ftsResults = await this.options.searchRepository.searchByFullText(
        ctx,
        params.query,
        queryOptions,
      );
      const ranked = ftsResults.slice(0, topK).map((item, idx) =>
        toRankedResult(
          { ...item, vectorRank: null, ftsRank: idx + 1, rrfScore: 0 },
          null,
          item.ftsScore ?? 0,
        ),
      );
      return {
        results: ranked,
        meta: {
          mode,
          rerankerProvider: 'none',
          rerankerFallback: false,
          embeddingFallback: false,
          fallbackReason: null,
          candidateCounts: { vector: 0, fts: ftsResults.length, rrf: 0 },
          latencyMs: Date.now() - startMs,
        },
      };
    }

    if (mode === 'vector_only') {
      const [queryVector] = await this.options.embeddingProvider.embedBatch(
        [params.query],
        'RETRIEVAL_QUERY',
      );
      if (!queryVector) {
        throw new Error('Failed to generate query embedding vector');
      }
      const vectorResults = await this.options.searchRepository.searchByVector(
        ctx,
        queryVector,
        queryOptions,
      );
      const ranked = vectorResults.slice(0, topK).map((item, idx) =>
        toRankedResult(
          { ...item, vectorRank: idx + 1, ftsRank: null, rrfScore: 0 },
          null,
          item.vectorScore ?? 0,
        ),
      );
      return {
        results: ranked,
        meta: {
          mode,
          rerankerProvider: 'none',
          rerankerFallback: false,
          embeddingFallback: false,
          fallbackReason: null,
          candidateCounts: { vector: vectorResults.length, fts: 0, rrf: 0 },
          latencyMs: Date.now() - startMs,
        },
      };
    }

    // Hybrid Search with Graceful Degradation:
    // If Gemini Embedding API hits 429 / transient outage, automatically degrade to local PostgreSQL f_unaccent FTS!
    let embeddingFallback = false;
    let embeddingFallbackReason: string | null = null;
    let vectorResults: RetrievedChunkRecord[] = [];
    let ftsResults: RetrievedChunkRecord[] = [];

    try {
      const [queryVector] = await this.options.embeddingProvider.embedBatch(
        [params.query],
        'RETRIEVAL_QUERY',
      );
      if (!queryVector) {
        throw new Error('Failed to generate query embedding vector');
      }

      const [vecRes, ftsRes] = await Promise.all([
        this.options.searchRepository.searchByVector(ctx, queryVector, queryOptions),
        this.options.searchRepository.searchByFullText(ctx, params.query, queryOptions),
      ]);
      vectorResults = vecRes;
      ftsResults = ftsRes;
    } catch (err) {
      embeddingFallback = true;
      embeddingFallbackReason = err instanceof Error ? err.message : String(err);
      logger.warn(
        { reason: embeddingFallbackReason, role: ctx.role },
        'Query embedding unavailable (e.g. 429 rate limit) — gracefully degrading to PostgreSQL f_unaccent FTS',
      );
      ftsResults = await this.options.searchRepository.searchByFullText(
        ctx,
        params.query,
        queryOptions,
      );
    }

    const fused = reciprocalRankFusion(vectorResults, ftsResults, {
      k: this.rrfK,
      topN: Math.max(this.rerankCandidateLimit, topK),
    });

    if (fused.length === 0) {
      return {
        results: [],
        meta: {
          mode,
          rerankerProvider: this.options.rerankerProvider.providerName,
          rerankerFallback: false,
          embeddingFallback,
          fallbackReason: embeddingFallbackReason,
          candidateCounts: { vector: vectorResults.length, fts: ftsResults.length, rrf: 0 },
          latencyMs: Date.now() - startMs,
        },
      };
    }

    // Skip external reranker call if provider is 'none'
    if (this.options.rerankerProvider.providerName === 'none') {
      return {
        results: fused.slice(0, topK).map((c) => toRankedResult(c, null, c.rrfScore)),
        meta: {
          mode,
          rerankerProvider: 'none',
          rerankerFallback: false,
          embeddingFallback,
          fallbackReason: embeddingFallbackReason,
          candidateCounts: {
            vector: vectorResults.length,
            fts: ftsResults.length,
            rrf: fused.length,
          },
          latencyMs: Date.now() - startMs,
        },
      };
    }

    const rerankPool = fused.slice(0, this.rerankCandidateLimit);
    const byId = new Map<string, FusedChunkCandidate>(rerankPool.map((item) => [item.id, item]));

    try {
      const reranked = await this.options.rerankerProvider.rerank(
        params.query,
        rerankPool.map((item) => ({
          id: item.id,
          text: item.sectionHeading ? `${item.sectionHeading}\n${item.content}` : item.content,
        })),
        topK,
      );

      const finalResults: RankedSearchResult[] = [];
      for (const item of reranked) {
        const candidate = byId.get(item.id);
        if (!candidate) continue;
        finalResults.push(toRankedResult(candidate, item.score, item.score));
      }

      if (finalResults.length === 0) {
        throw new Error('Reranker returned 0 valid candidate matches');
      }

      return {
        results: finalResults,
        meta: {
          mode,
          rerankerProvider: this.options.rerankerProvider.providerName,
          rerankerFallback: false,
          embeddingFallback,
          fallbackReason: embeddingFallbackReason,
          candidateCounts: {
            vector: vectorResults.length,
            fts: ftsResults.length,
            rrf: fused.length,
          },
          latencyMs: Date.now() - startMs,
        },
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      logger.warn(
        {
          provider: this.options.rerankerProvider.providerName,
          reason,
          role: ctx.role,
        },
        'Reranker unavailable — gracefully falling back to RRF ranking',
      );

      return {
        results: fused.slice(0, topK).map((c) => toRankedResult(c, null, c.rrfScore)),
        meta: {
          mode,
          rerankerProvider: this.options.rerankerProvider.providerName,
          rerankerFallback: true,
          embeddingFallback,
          fallbackReason: embeddingFallbackReason
            ? `${embeddingFallbackReason}; reranker: ${reason}`
            : reason,
          candidateCounts: {
            vector: vectorResults.length,
            fts: ftsResults.length,
            rrf: fused.length,
          },
          latencyMs: Date.now() - startMs,
        },
      };
    }
  }

  async getCitationByChunkId(
    ctx: ExecutionContext,
    chunkId: string,
  ): Promise<CitationDetailRecord> {
    const record = await this.options.searchRepository.findAccessibleChunkById(ctx, chunkId);
    if (!record) {
      throw new NotFoundError('Citation chunk not found or access denied');
    }
    return record;
  }
}
