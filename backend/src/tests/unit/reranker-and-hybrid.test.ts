import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import { HybridSearchService } from '../../modules/search/hybrid-search.service';
import { CohereRerankerProvider } from '../../modules/search/reranker/cohere.provider';
import { JinaRerankerProvider } from '../../modules/search/reranker/jina.provider';
import type { RerankerProvider } from '../../modules/search/reranker/reranker.interface';
import type { SearchRepository } from '../../modules/search/search.repository';
import type { RetrievedChunkRecord } from '../../modules/search/search.types';
import { EmbeddingRateLimitError } from '../../shared/ai/embedding.provider';
import { GUEST_CONTEXT } from '../../shared/types/auth.types';

const CHUNK_1 = '11111111-1111-4111-8111-111111111101';
const CHUNK_2 = '11111111-1111-4111-8111-111111111102';

function makeRetrieved(id: string, slideNumber: number | null, pageNumber: number | null): RetrievedChunkRecord {
  return {
    id,
    documentId: '22222222-2222-4222-8222-222222222201',
    documentTitle: 'Đề án tuyển sinh 2026',
    originalFilename: 'de-an-tuyen-sinh-2026.pdf',
    docType: 'ADMISSION_DOC',
    accessScope: 'PUBLIC_ADMISSION',
    chunkIndex: 0,
    content: `Nội dung đoạn ${id}`,
    pageNumber,
    slideNumber,
    sectionHeading: 'Học phí',
    metadata: {},
    vectorScore: 0.88,
  };
}

describe('Reranker providers & HybridSearchService', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('JinaRerankerProvider maps valid response and throws on missing key or HTTP 429', async () => {
    const noKey = new JinaRerankerProvider({ apiKey: '' });
    await expect(noKey.rerank('q', [{ id: '1', text: 'doc' }], 1)).rejects.toThrow('JINA_API_KEY');

    global.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          results: [
            { index: 1, relevance_score: 0.96 },
            { index: 0, relevance_score: 0.41 },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const jina = new JinaRerankerProvider({ apiKey: 'test-key' });
    const items = await jina.rerank(
      'hoc phi',
      [
        { id: 'c0', text: 'first' },
        { id: 'c1', text: 'second' },
      ],
      2,
    );
    expect(items).toEqual([
      { id: 'c1', score: 0.96, originalIndex: 1 },
      { id: 'c0', score: 0.41, originalIndex: 0 },
    ]);

    global.fetch = vi.fn(async () => new Response('Rate limited', { status: 429 }));
    await expect(jina.rerank('q', [{ id: '1', text: 'doc' }], 1)).rejects.toThrow('HTTP 429');
  });

  it('CohereRerankerProvider maps valid response cleanly', async () => {
    global.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          results: [{ index: 0, relevance_score: 0.91 }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const cohere = new CohereRerankerProvider({ apiKey: 'cohere-key' });
    const items = await cohere.rerank('diem chuan', [{ id: 'x', text: 'doc x' }], 1);
    expect(items).toEqual([{ id: 'x', score: 0.91, originalIndex: 0 }]);
  });

  it('runs hybrid search with reranking and gracefully falls back to RRF when reranker fails', async () => {
    const repo: SearchRepository = {
      searchByVector: vi.fn(async () => [
        makeRetrieved(CHUNK_1, null, 8),
        makeRetrieved(CHUNK_2, 14, 14),
      ]),
      searchByFullText: vi.fn(async () => [
        makeRetrieved(CHUNK_1, null, 8),
      ]),
      findAccessibleChunkById: vi.fn(async (_ctx, chunkId) =>
        chunkId === CHUNK_1
          ? {
              chunkId: CHUNK_1,
              documentId: '22222222-2222-4222-8222-222222222201',
              documentTitle: 'Đề án tuyển sinh 2026',
              originalFilename: 'de-an-tuyen-sinh-2026.pdf',
              docType: 'ADMISSION_DOC' as const,
              accessScope: 'PUBLIC_ADMISSION' as const,
              chunkIndex: 0,
              content: 'Học phí năm 2026 là 28 triệu đồng.',
              pageNumber: 8,
              slideNumber: null,
              sectionHeading: 'Học phí',
              metadata: {},
              citationLabel: '[de-an-tuyen-sinh-2026.pdf - Trang 8]',
            }
          : null,
      ),
    };

    const embedder = {
      modelName: 'mock-embed',
      dimensions: 4,
      embedBatch: vi.fn(async () => [[0.5, 0.5, 0.5, 0.5]]),
    };

    // 1. Reranker succeeds and promotes CHUNK_2 above CHUNK_1
    const okReranker: RerankerProvider = {
      providerName: 'jina',
      rerank: vi.fn(async () => [
        { id: CHUNK_2, score: 0.99, originalIndex: 1 },
        { id: CHUNK_1, score: 0.5, originalIndex: 0 },
      ]),
    };

    const serviceOk = new HybridSearchService({
      searchRepository: repo,
      embeddingProvider: embedder,
      rerankerProvider: okReranker,
    });

    const okRes = await serviceOk.search(GUEST_CONTEXT, { query: 'hoc phi 2026', topK: 2 });
    expect(okRes.meta.rerankerFallback).toBe(false);
    expect(okRes.results[0]?.id).toBe(CHUNK_2);
    expect(okRes.results[0]?.citationLabel).toBe('[de-an-tuyen-sinh-2026.pdf - Slide 14]');
    expect(okRes.results[1]?.citationLabel).toBe('[de-an-tuyen-sinh-2026.pdf - Trang 8]');

    // 2. Reranker throws timeout/429 -> Graceful fallback to RRF order (CHUNK_1 first!)
    const failingReranker: RerankerProvider = {
      providerName: 'jina',
      rerank: vi.fn(async () => {
        throw new Error('Reranker timeout after 5000ms');
      }),
    };

    const serviceFallback = new HybridSearchService({
      searchRepository: repo,
      embeddingProvider: embedder,
      rerankerProvider: failingReranker,
    });

    const fbRes = await serviceFallback.search(GUEST_CONTEXT, { query: 'hoc phi 2026', topK: 2 });
    expect(fbRes.meta.rerankerFallback).toBe(true);
    expect(fbRes.meta.fallbackReason).toContain('timeout');
    expect(fbRes.results[0]?.id).toBe(CHUNK_1);
    expect(fbRes.results[0]?.rerankScore).toBeNull();

    // 3. fts_only mode skips embedding API call
    const ftsRes = await serviceFallback.search(GUEST_CONTEXT, {
      query: 'hoc phi',
      mode: 'fts_only',
      topK: 2,
    });
    expect(ftsRes.meta.mode).toBe('fts_only');
    expect(embedder.embedBatch).toHaveBeenCalledTimes(2); // unchanged from prior 2 hybrid calls

    // 4. HTTP endpoints via Supertest
    const app = createApp({
      searchRepository: repo,
      embeddingProvider: embedder,
      rerankerProvider: okReranker,
    });

    const searchHttp = await request(app)
      .post('/api/v1/search')
      .send({ query: 'hoc phi 2026', topK: 2 });
    expect(searchHttp.status).toBe(200);
    expect(searchHttp.body.results).toHaveLength(2);

    const citationOk = await request(app).get(`/api/v1/citations/${CHUNK_1}`);
    expect(citationOk.status).toBe(200);
    expect(citationOk.body.citation.citationLabel).toBe('[de-an-tuyen-sinh-2026.pdf - Trang 8]');

    const citationDenied = await request(app).get(`/api/v1/citations/${CHUNK_2}`);
    expect(citationDenied.status).toBe(404);
  });

  it('gracefully degrades to local PostgreSQL f_unaccent FTS when Gemini Embedding hits 429', async () => {
    const repo: SearchRepository = {
      searchByVector: vi.fn(async () => []),
      searchByFullText: vi.fn(async () => [
        { ...makeRetrieved(CHUNK_1, null, 8), ftsScore: 0.92 },
      ]),
      findAccessibleChunkById: vi.fn(async () => null),
    };

    const rateLimitedEmbedder = {
      modelName: 'gemini-embedding-001',
      dimensions: 768,
      embedBatch: vi.fn(async () => {
        throw new EmbeddingRateLimitError('Gemini embedding rate limited: 429 RESOURCE_EXHAUSTED');
      }),
    };

    const service = new HybridSearchService({
      searchRepository: repo,
      embeddingProvider: rateLimitedEmbedder,
      rerankerProvider: { providerName: 'none', rerank: async () => [] },
    });

    const res = await service.search(GUEST_CONTEXT, {
      query: 'hoc bong loai xuat sac',
      mode: 'hybrid',
      topK: 5,
    });

    expect(res.meta.embeddingFallback).toBe(true);
    expect(res.meta.fallbackReason).toContain('429');
    expect(res.results).toHaveLength(1);
    expect(res.results[0]?.id).toBe(CHUNK_1);
    expect(res.results[0]?.citationLabel).toBe('[de-an-tuyen-sinh-2026.pdf - Trang 8]');
    expect(repo.searchByVector).not.toHaveBeenCalled();
    expect(repo.searchByFullText).toHaveBeenCalledTimes(1);
  });
});
