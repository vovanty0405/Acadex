import type { AdmissionsRepository } from './admissions.repository';
import type { ListMajorsQuery, ListScoresQuery } from './admissions.schema';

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

export class AdmissionsService {
  constructor(private readonly repository: AdmissionsRepository) {}

  async listMajors(filters: ListMajorsQuery) {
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
}
