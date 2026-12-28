import { describe, expect, it } from 'vitest';
import {
  buildOrTsQueryString,
  extractFtsTokens,
  normalizeVietnameseForTokens,
} from '../../modules/search/fts-query.utils';

describe('fts-query.utils', () => {
  it('strips Vietnamese diacritics including đ/Đ and lowercases cleanly', () => {
    expect(normalizeVietnameseForTokens('Điểm chuẩn ngành Công nghệ Thông tin')).toBe(
      'diem chuan nganh cong nghe thong tin',
    );
  });

  it('preserves codes (7480201, IT3080, A00, Điều 15) and removes conversational stopwords', () => {
    const tokens = extractFtsTokens(
      'Mình hỏi về Điều 15 học bổng mã ngành 7480201 môn IT3080 khối A00 nhé!',
    );
    expect(tokens).toEqual(['dieu', '15', 'hoc', 'bong', 'ma', 'nganh', '7480201', 'mon', 'it3080', 'khoi', 'a00']);
  });

  it('sanitizes dangerous tsquery characters and returns null on empty/punctuation-only input', () => {
    expect(buildOrTsQueryString("dieu 15 ! & | ( ) : ' DROP TABLE")).toBe(
      'dieu | 15 | drop | table',
    );
    expect(buildOrTsQueryString('   !@# $%^ &*()   ')).toBeNull();
  });

  it('falls back to raw tokens if every word in query is a stopword', () => {
    expect(buildOrTsQueryString('cho mình hỏi')).toBe('cho | minh | hoi');
  });
});
