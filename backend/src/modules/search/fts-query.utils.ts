const VIETNAMESE_STOPWORDS = new Set([
  'minh',
  'toi',
  'ban',
  'cua',
  'la',
  'co',
  'khong',
  'thi',
  'the',
  'nao',
  'nhung',
  'duoc',
  'cho',
  'hoi',
  've',
  'voi',
  'trong',
  'khi',
  'hay',
  'va',
  'hoac',
  'a',
  'nhe',
  'oi',
  'bao',
  'nhieu',
  'cac',
  'mot',
  'nhu',
  'sau',
  'de',
  'tu',
  'den',
  'gi',
  'nha',
  'em',
  'anh',
  'chi',
  'ad',
  'xin',
  'biet',
]);

const MAX_FTS_TOKENS = 20;

export function normalizeVietnameseForTokens(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function extractFtsTokens(query: string): string[] {
  const normalized = normalizeVietnameseForTokens(query);
  const rawMatches = normalized.match(/[a-z0-9]+/g) ?? [];

  if (rawMatches.length === 0) {
    return [];
  }

  const dedupe = (items: string[]): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const token of items) {
      if (!seen.has(token)) {
        seen.add(token);
        out.push(token);
        if (out.length >= MAX_FTS_TOKENS) break;
      }
    }
    return out;
  };

  const meaningful = rawMatches.filter((token) => !VIETNAMESE_STOPWORDS.has(token));
  return dedupe(meaningful.length > 0 ? meaningful : rawMatches);
}

/**
 * Builds a guaranteed-safe OR tsquery string using strictly [a-z0-9]+ lexemes.
 */
export function buildOrTsQueryString(query: string): string | null {
  const tokens = extractFtsTokens(query);
  if (tokens.length === 0) {
    return null;
  }
  return tokens.join(' | ');
}
