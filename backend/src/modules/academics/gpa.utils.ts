export type LetterGrade = 'A+' | 'A' | 'B+' | 'B' | 'C+' | 'C' | 'D+' | 'D' | 'F';

export const LETTER_GRADE_TO_GPA4: Readonly<Record<LetterGrade, number>> = {
  'A+': 4.0,
  A: 4.0,
  'B+': 3.5,
  B: 3.0,
  'C+': 2.5,
  C: 2.0,
  'D+': 1.5,
  D: 1.0,
  F: 0.0,
};

export interface GradeForGpa {
  semester: string;
  credits: number;
  gpa4: number;
  isCountedInGpa: boolean;
}

export interface SemesterGpaSummary {
  semester: string;
  creditsAttempted: number;
  creditsEarned: number;
  gpa4: number;
}

export interface CumulativeGpaSummary {
  cumulativeGpa4: number;
  completedCredits: number;
  requiredCredits: number;
  remainingCredits: number;
  bySemester: SemesterGpaSummary[];
}

export interface GpaSimulationInputRow {
  courseCode: string;
  courseName: string;
  credits: number;
  gpa4: number;
  letterGrade: string;
  isCountedInGpa: boolean;
}

export interface GpaSimulationResult {
  courseCode: string;
  courseName: string;
  credits: number;
  currentGrade: string;
  currentGpa4: number;
  targetGrade: Exclude<LetterGrade, 'F'>;
  targetGpa4: number;
  currentCumulativeGpa4: number;
  projectedCumulativeGpa4: number;
  gpaDelta: number;
}

function roundGpa(value: number): number {
  return Math.round(value * 100) / 100;
}

export function calculateWeightedGpa(grades: GradeForGpa[]): number {
  let totalPoints = 0;
  let totalCredits = 0;

  for (const grade of grades) {
    if (!grade.isCountedInGpa || grade.credits <= 0) {
      continue;
    }
    totalPoints += grade.gpa4 * grade.credits;
    totalCredits += grade.credits;
  }

  if (totalCredits === 0) {
    return 0;
  }

  return roundGpa(totalPoints / totalCredits);
}

export function summarizeTranscript(
  grades: GradeForGpa[],
  requiredCredits: number,
): CumulativeGpaSummary {
  const countedGrades = grades.filter((g) => g.isCountedInGpa && g.credits > 0);
  const completedCredits = countedGrades.reduce((sum, g) => sum + g.credits, 0);
  const remainingCredits = Math.max(0, requiredCredits - completedCredits);

  const semesterBuckets = new Map<string, GradeForGpa[]>();
  for (const grade of countedGrades) {
    const existing = semesterBuckets.get(grade.semester) ?? [];
    existing.push(grade);
    semesterBuckets.set(grade.semester, existing);
  }

  const bySemester: SemesterGpaSummary[] = Array.from(semesterBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([semester, items]) => {
      const creditsAttempted = items.reduce((sum, item) => sum + item.credits, 0);
      const creditsEarned = items
        .filter((item) => item.gpa4 > 0)
        .reduce((sum, item) => sum + item.credits, 0);
      return {
        semester,
        creditsAttempted,
        creditsEarned,
        gpa4: calculateWeightedGpa(items),
      };
    });

  return {
    cumulativeGpa4: calculateWeightedGpa(countedGrades),
    completedCredits,
    requiredCredits,
    remainingCredits,
    bySemester,
  };
}

export function simulateCourseGpaImprovement(
  grades: GpaSimulationInputRow[],
  courseCode: string,
  targetGrade: Exclude<LetterGrade, 'F'>,
): GpaSimulationResult | null {
  const normalizedCode = courseCode.trim().toUpperCase();
  const counted = grades.filter((g) => g.isCountedInGpa && g.credits > 0);
  const target = counted.find((g) => g.courseCode.toUpperCase() === normalizedCode);
  if (!target) {
    return null;
  }

  const targetGpa4 = LETTER_GRADE_TO_GPA4[targetGrade];
  const currentCumulativeGpa4 = calculateWeightedGpa(
    counted.map((g) => ({
      semester: '',
      credits: g.credits,
      gpa4: g.gpa4,
      isCountedInGpa: true,
    })),
  );

  const projectedCumulativeGpa4 = calculateWeightedGpa(
    counted.map((g) => ({
      semester: '',
      credits: g.credits,
      gpa4: g.courseCode.toUpperCase() === normalizedCode ? targetGpa4 : g.gpa4,
      isCountedInGpa: true,
    })),
  );

  return {
    courseCode: target.courseCode,
    courseName: target.courseName,
    credits: target.credits,
    currentGrade: target.letterGrade,
    currentGpa4: target.gpa4,
    targetGrade,
    targetGpa4,
    currentCumulativeGpa4,
    projectedCumulativeGpa4,
    gpaDelta: roundGpa(projectedCumulativeGpa4 - currentCumulativeGpa4),
  };
}
