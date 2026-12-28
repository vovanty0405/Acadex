import type { AdmissionMethod } from '@prisma/client';
import { NotFoundError } from '../../shared/errors/app-error';
import { normalizeVietnameseForTokens } from '../search/fts-query.utils';
import type { AdmissionsRepository, MajorRecord } from './admissions.repository';
import type { ListMajorsQuery, ListScoresQuery, UpsertScoreBody } from './admissions.schema';

export interface AdmissionScoreDto {
  id: string;
  majorCode: string;
  majorName: string;
  facultyCode: string;
  facultyName: string;
  year: number;
  method: string;
  subjectCombination: string;
  cutoffScore: number;
  scaleMax: number;
  note: string | null;
}

export interface AdmissionTrendResult {
  major: {
    code: string;
    name: string;
    facultyName: string;
    annualQuota: number | null;
    tuitionPerYearVnd: number | null;
  };
  method: AdmissionMethod;
  combination: string;
  points: Array<{
    year: number;
    cutoffScore: number;
    scaleMax: number;
    note: string | null;
  }>;
  deltaFromPrevious: number | null;
  minScore: number | null;
  maxScore: number | null;
}

export type AdmissionLikelihood = 'AN_TOAN' | 'KHA_NANG_CAO' | 'CANH_TRANH';

export interface EligibleMajorSuggestion {
  majorCode: string;
  majorName: string;
  facultyName: string;
  year: number;
  method: AdmissionMethod;
  subjectCombination: string;
  cutoffScore: number;
  scaleMax: number;
  margin: number;
  likelihood: AdmissionLikelihood;
  likelihoodPercent: number;
  annualQuota: number | null;
}

export interface SuggestEligibleResult {
  query: {
    score: number;
    combination: string;
    year: number;
    method: AdmissionMethod;
  };
  eligible: EligibleMajorSuggestion[];
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function classifyLikelihood(margin: number, isDgnlScale: boolean): {
  likelihood: AdmissionLikelihood;
  likelihoodPercent: number;
} {
  const safeThreshold = isDgnlScale ? 60 : 1.5;
  const highThreshold = 0;
  if (margin >= safeThreshold) {
    return { likelihood: 'AN_TOAN', likelihoodPercent: Math.min(98, Math.round(92 + (margin / safeThreshold) * 3)) };
  }
  if (margin >= highThreshold) {
    return { likelihood: 'KHA_NANG_CAO', likelihoodPercent: Math.round(84 + (margin / safeThreshold) * 7) };
  }
  const competitiveFloor = isDgnlScale ? -35 : -0.8;
  const ratio = Math.max(0, (margin - competitiveFloor) / Math.abs(competitiveFloor));
  return { likelihood: 'CANH_TRANH', likelihoodPercent: Math.round(55 + ratio * 22) };
}

export class AdmissionsService {
  constructor(private readonly repository: AdmissionsRepository) {}

  async listMajors(filters: ListMajorsQuery): Promise<MajorRecord[]> {
    return this.repository.findMajors(filters);
  }

  async listScores(filters: ListScoresQuery): Promise<AdmissionScoreDto[]> {
    const rows = await this.repository.findScores(filters);
    return rows.map((row) => ({
      id: row.id,
      majorCode: row.major.code,
      majorName: row.major.name,
      facultyCode: row.major.faculty.code,
      facultyName: row.major.faculty.name,
      year: row.year,
      method: row.method,
      subjectCombination: row.subjectCombination,
      cutoffScore: Number(row.cutoffScore),
      scaleMax: Number(row.scaleMax),
      note: row.note,
    }));
  }

  async findMajorByQuery(majorQuery: string): Promise<MajorRecord | null> {
    const allMajors = await this.repository.findMajors({});
    const normalizedQuery = normalizeVietnameseForTokens(majorQuery).trim();
    if (!normalizedQuery) return null;

    // 1. Exact major code match
    const byExactCode = allMajors.find((m) => m.code.toLowerCase() === normalizedQuery);
    if (byExactCode) return byExactCode;

    // 2. Common Vietnamese abbreviation match
    const aliasMap = new Map<string, string>([
      ['cntt', '7480201'],
      ['it', '7480201'],
      ['khmt', '7480101'],
      ['cs', '7480101'],
      ['attt', '7480202'],
      ['qtkd', '7340101'],
      ['tcnh', '7340201'],
      ['dtvt', '7520207'],
    ]);
    const aliasedCode = aliasMap.get(normalizedQuery);
    if (aliasedCode) {
      const aliased = allMajors.find((m) => m.code === aliasedCode);
      if (aliased) return aliased;
    }

    // 3. Accent-insensitive substring match against major name or code
    const bySubstring = allMajors.find((m) => {
      const normName = normalizeVietnameseForTokens(m.name);
      return (
        normName.includes(normalizedQuery) ||
        normalizedQuery.includes(normName) ||
        m.code.includes(normalizedQuery)
      );
    });
    return bySubstring ?? null;
  }

  async compareTrends(
    majorQuery: string,
    method: AdmissionMethod = 'THPT',
    combination = 'A00',
  ): Promise<AdmissionTrendResult> {
    const major = await this.findMajorByQuery(majorQuery);
    if (!major) {
      throw new NotFoundError(`Không tìm thấy ngành học khớp với "${majorQuery}"`);
    }

    let scores = await this.repository.findScores({
      majorCode: major.code,
      method,
      combination,
    });

    // If requested combination has no rows for this major/method, fall back to any combination for that method
    let resolvedCombination = combination;
    if (scores.length === 0) {
      const fallbackScores = await this.repository.findScores({
        majorCode: major.code,
        method,
      });
      const firstCombo = fallbackScores[0]?.subjectCombination;
      if (firstCombo) {
        resolvedCombination = firstCombo;
        scores = fallbackScores.filter((s) => s.subjectCombination === firstCombo);
      }
    }

    const sorted = [...scores].sort((a, b) => a.year - b.year);
    const points = sorted.map((s) => ({
      year: s.year,
      cutoffScore: Number(s.cutoffScore),
      scaleMax: Number(s.scaleMax),
      note: s.note,
    }));

    const last = points.at(-1);
    const prev = points.length >= 2 ? points.at(-2) : undefined;
    const deltaFromPrevious = last && prev ? round2(last.cutoffScore - prev.cutoffScore) : null;
    const cutoffValues = points.map((p) => p.cutoffScore);

    return {
      major: {
        code: major.code,
        name: major.name,
        facultyName: major.faculty.name,
        annualQuota: major.annualQuota,
        tuitionPerYearVnd: major.tuitionPerYearVnd,
      },
      method,
      combination: resolvedCombination,
      points,
      deltaFromPrevious,
      minScore: cutoffValues.length > 0 ? Math.min(...cutoffValues) : null,
      maxScore: cutoffValues.length > 0 ? Math.max(...cutoffValues) : null,
    };
  }

  async suggestEligibleMajors(
    score: number,
    combination: string,
    year?: number,
    method: AdmissionMethod = 'THPT',
  ): Promise<SuggestEligibleResult> {
    const normalizedCombo = combination.trim().toUpperCase();
    const isDgnlMethod = method === 'DGNL';

    const resolvedYear =
      year ??
      (this.repository.findLatestScoreYear
        ? await this.repository.findLatestScoreYear(method, normalizedCombo)
        : null) ??
      2025;

    const scores = await this.repository.findScores({
      year: resolvedYear,
      method,
      combination: normalizedCombo,
    });

    // Strict scale compatibility check: never compare 30-point THPT score with 1200-point DGNL cutoff
    const compatible = scores.filter((s) => {
      const scaleMax = Number(s.scaleMax);
      return isDgnlMethod ? scaleMax > 30 : scaleMax <= 30;
    });

    const minCompetitiveMargin = isDgnlMethod ? -35 : -0.8;

    const eligible: EligibleMajorSuggestion[] = compatible
      .map((row) => {
        const cutoffScore = Number(row.cutoffScore);
        const scaleMax = Number(row.scaleMax);
        const margin = round2(score - cutoffScore);
        const { likelihood, likelihoodPercent } = classifyLikelihood(margin, isDgnlMethod);

        return {
          majorCode: row.major.code,
          majorName: row.major.name,
          facultyName: row.major.faculty.name,
          year: row.year,
          method: row.method,
          subjectCombination: row.subjectCombination,
          cutoffScore,
          scaleMax,
          margin,
          likelihood,
          likelihoodPercent,
          annualQuota: row.major.annualQuota ?? null,
        };
      })
      .filter((item) => item.margin >= minCompetitiveMargin)
      .sort((a, b) => b.margin - a.margin);

    return {
      query: {
        score,
        combination: normalizedCombo,
        year: resolvedYear,
        method,
      },
      eligible,
    };
  }

  async upsertScore(input: UpsertScoreBody): Promise<AdmissionScoreDto> {
    if (!this.repository.upsertScore) {
      throw new Error('upsertScore is not supported by this repository');
    }

    const major = await this.findMajorByQuery(input.majorCode);
    if (!major) {
      throw new NotFoundError(`Không tìm thấy ngành học với mã "${input.majorCode}"`);
    }

    const scaleMax = input.scaleMax ?? (input.method === 'DGNL' ? 1200 : 30);
    const saved = await this.repository.upsertScore({
      majorId: major.id,
      year: input.year,
      method: input.method,
      subjectCombination: input.subjectCombination,
      cutoffScore: input.cutoffScore,
      scaleMax,
      note: input.note ?? null,
    });

    return {
      id: saved.id,
      majorCode: saved.major.code,
      majorName: saved.major.name,
      facultyCode: saved.major.faculty.code,
      facultyName: saved.major.faculty.name,
      year: saved.year,
      method: saved.method,
      subjectCombination: saved.subjectCombination,
      cutoffScore: Number(saved.cutoffScore),
      scaleMax: Number(saved.scaleMax),
      note: saved.note,
    };
  }
}
