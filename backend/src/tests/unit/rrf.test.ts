import { describe, expect, it } from 'vitest';
import { reciprocalRankFusion } from '../../modules/search/rrf';
import type { RetrievedChunkRecord } from '../../modules/search/search.types';

function makeChunk(id: string, extra?: { vectorScore?: number; ftsScore?: number }): RetrievedChunkRecord {
  return {
    id,
    documentId: 'doc-1',
    documentTitle: 'Quy chế',
    originalFilename: 'quy-che.pdf',
    docType: 'REGULATION',
    accessScope: 'SCHOOL_WIDE',
    chunkIndex: 0,
    content: `Nội dung ${id}`,
    pageNumber: 1,
    slideNumber: null,
    sectionHeading: 'Điều 15',
    metadata: {},
    ...extra,
  };
}

describe('reciprocalRankFusion', () => {
  it('boosts dual-matched chunks over single-list rank-1 chunks and deduplicates IDs', () => {
    const vectorResults = [
      makeChunk('A', { vectorScore: 0.92 }), // rank 1 in vector only -> 1/61
      makeChunk('B', { vectorScore: 0.85 }), // rank 2 in vector + rank 2 in FTS -> 2/62
    ];
    const ftsResults = [
      makeChunk('C', { ftsScore: 0.9 }), // rank 1 in FTS only -> 1/61
      makeChunk('B', { ftsScore: 0.7 }), // rank 2 in FTS
    ];

    const fused = reciprocalRankFusion(vectorResults, ftsResults, { k: 60, topN: 10 });

    expect(fused).toHaveLength(3);
    expect(fused[0]?.id).toBe('B');
    expect(fused[0]?.vectorRank).toBe(2);
    expect(fused[0]?.ftsRank).toBe(2);
    expect(fused[0]?.vectorScore).toBe(0.85);
    expect(fused[0]?.ftsScore).toBe(0.7);
    expect(fused[0]?.rrfScore).toBeCloseTo(1 / 62 + 1 / 62, 10);

    expect(fused[1]?.id).toBe('A');
    expect(fused[1]?.rrfScore).toBeCloseTo(1 / 61, 10);
    expect(fused[2]?.id).toBe('C');
  });

  it('respects topN truncation and custom weights', () => {
    const vectorResults = [makeChunk('V1', { vectorScore: 0.9 }), makeChunk('V2', { vectorScore: 0.8 })];
    const ftsResults = [makeChunk('F1', { ftsScore: 0.9 })];

    const fused = reciprocalRankFusion(vectorResults, ftsResults, {
      k: 60,
      topN: 2,
      vectorWeight: 2.0,
      ftsWeight: 1.0,
    });

    expect(fused).toHaveLength(2);
    expect(fused[0]?.id).toBe('V1');
    expect(fused[0]?.rrfScore).toBeCloseTo(2 / 61, 10);
    expect(fused[1]?.id).toBe('V2');
  });

  it('rejects non-positive k', () => {
    expect(() => reciprocalRankFusion([], [], { k: 0 })).toThrow('greater than 0');
  });
});
