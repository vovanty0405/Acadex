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
