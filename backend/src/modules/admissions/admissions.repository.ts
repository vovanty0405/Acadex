import type { AdmissionMethod, Prisma, PrismaClient } from '@prisma/client';

export interface MajorRecord {
  id: string;
  code: string;
  name: string;
  requiredCredits: number;
  tuitionPerYearVnd: number | null;
  annualQuota: number | null;
  description: string | null;
  faculty: {
    code: string;
    name: string;
  };
}

export interface AdmissionScoreRecord {
  id: string;
  year: number;
  method: AdmissionMethod;
  subjectCombination: string;
  cutoffScore: Prisma.Decimal | number | string;
  scaleMax: Prisma.Decimal | number | string;
  note: string | null;
  major: {
    code: string;
    name: string;
    annualQuota?: number | null;
    faculty: {
      code: string;
      name: string;
    };
  };
}

export interface UpsertAdmissionScoreInput {
  majorId: string;
  year: number;
  method: AdmissionMethod;
  subjectCombination: string;
  cutoffScore: number;
  scaleMax: number;
  note: string | null;
}

export interface AdmissionsRepository {
  findMajors(filters: { facultyCode?: string; search?: string }): Promise<MajorRecord[]>;
  findScores(filters: {
    majorCode?: string;
    year?: number;
    method?: AdmissionMethod;
    combination?: string;
  }): Promise<AdmissionScoreRecord[]>;
  findLatestScoreYear?(method?: AdmissionMethod, combination?: string): Promise<number | null>;
  upsertScore?(input: UpsertAdmissionScoreInput): Promise<AdmissionScoreRecord>;
}

export class PrismaAdmissionsRepository implements AdmissionsRepository {
  constructor(private readonly prisma: Pick<PrismaClient, 'major' | 'admissionScore'>) {}

  async findMajors(filters: { facultyCode?: string; search?: string }): Promise<MajorRecord[]> {
    return this.prisma.major.findMany({
      where: {
        ...(filters.facultyCode ? { faculty: { code: filters.facultyCode } } : {}),
        ...(filters.search
          ? {
              OR: [
                { name: { contains: filters.search, mode: 'insensitive' } },
                { code: { contains: filters.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        code: true,
        name: true,
        requiredCredits: true,
        tuitionPerYearVnd: true,
        annualQuota: true,
        description: true,
        faculty: { select: { code: true, name: true } },
      },
      orderBy: { code: 'asc' },
    });
  }

  async findScores(filters: {
    majorCode?: string;
    year?: number;
    method?: AdmissionMethod;
    combination?: string;
  }): Promise<AdmissionScoreRecord[]> {
    return this.prisma.admissionScore.findMany({
      where: {
        ...(filters.majorCode ? { major: { code: filters.majorCode } } : {}),
        ...(filters.year !== undefined ? { year: filters.year } : {}),
        ...(filters.method ? { method: filters.method } : {}),
        ...(filters.combination ? { subjectCombination: filters.combination } : {}),
      },
      select: {
        id: true,
        year: true,
        method: true,
        subjectCombination: true,
        cutoffScore: true,
        scaleMax: true,
        note: true,
        major: {
          select: {
            code: true,
            name: true,
            annualQuota: true,
            faculty: { select: { code: true, name: true } },
          },
        },
      },
      orderBy: [{ year: 'desc' }, { major: { code: 'asc' } }, { method: 'asc' }],
    });
  }

  async findLatestScoreYear(method?: AdmissionMethod, combination?: string): Promise<number | null> {
    const result = await this.prisma.admissionScore.findFirst({
      where: {
        ...(method ? { method } : {}),
        ...(combination ? { subjectCombination: combination } : {}),
      },
      select: { year: true },
      orderBy: { year: 'desc' },
    });
    return result?.year ?? null;
  }

  async upsertScore(input: UpsertAdmissionScoreInput): Promise<AdmissionScoreRecord> {
    return this.prisma.admissionScore.upsert({
      where: {
        majorId_year_method_subjectCombination: {
          majorId: input.majorId,
          year: input.year,
          method: input.method,
          subjectCombination: input.subjectCombination,
        },
      },
      update: {
        cutoffScore: input.cutoffScore,
        scaleMax: input.scaleMax,
        note: input.note,
      },
      create: input,
      select: {
        id: true,
        year: true,
        method: true,
        subjectCombination: true,
        cutoffScore: true,
        scaleMax: true,
        note: true,
        major: {
          select: {
            code: true,
            name: true,
            annualQuota: true,
            faculty: { select: { code: true, name: true } },
          },
        },
      },
    });
  }
}
