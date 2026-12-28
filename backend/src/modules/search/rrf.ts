import type { FusedChunkCandidate, RetrievedChunkRecord } from './search.types';

export interface RrfOptions {
  k?: number;
  topN?: number;
  vectorWeight?: number;
  ftsWeight?: number;
}

export function reciprocalRankFusion(
  vectorResults: RetrievedChunkRecord[],
  ftsResults: RetrievedChunkRecord[],
  options: RrfOptions = {},
): FusedChunkCandidate[] {
  const k = options.k ?? 60;
  const topN = options.topN ?? 20;
  const vectorWeight = options.vectorWeight ?? 1.0;
  const ftsWeight = options.ftsWeight ?? 1.0;

  if (k <= 0) {
    throw new Error('RRF constant k must be greater than 0');
  }

  const map = new Map<string, FusedChunkCandidate>();

  for (let i = 0; i < vectorResults.length; i++) {
    const item = vectorResults[i];
    if (!item) continue;
    const rank = i + 1;
    const score = vectorWeight / (k + rank);

    const existing = map.get(item.id);
    if (existing) {
      existing.vectorRank = rank;
      existing.vectorScore = item.vectorScore;
      existing.rrfScore += score;
    } else {
      map.set(item.id, {
        ...item,
        vectorRank: rank,
        ftsRank: null,
        rrfScore: score,
      });
    }
  }

  for (let i = 0; i < ftsResults.length; i++) {
    const item = ftsResults[i];
    if (!item) continue;
    const rank = i + 1;
    const score = ftsWeight / (k + rank);

    const existing = map.get(item.id);
    if (existing) {
      existing.ftsRank = rank;
      existing.ftsScore = item.ftsScore;
      existing.rrfScore += score;
    } else {
      map.set(item.id, {
        ...item,
        vectorRank: null,
        ftsRank: rank,
        rrfScore: score,
      });
    }
  }

  const merged = Array.from(map.values());
  merged.sort((a, b) => {
    if (b.rrfScore !== a.rrfScore) return b.rrfScore - a.rrfScore;
    const vecDiff = (b.vectorScore ?? 0) - (a.vectorScore ?? 0);
    if (vecDiff !== 0) return vecDiff;
    const ftsDiff = (b.ftsScore ?? 0) - (a.ftsScore ?? 0);
    if (ftsDiff !== 0) return ftsDiff;
    return a.id.localeCompare(b.id);
  });

  return merged.slice(0, topN);
}
