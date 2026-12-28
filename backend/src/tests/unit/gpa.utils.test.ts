import { describe, expect, it } from 'vitest';
import { calculateWeightedGpa, summarizeTranscript } from '../../modules/academics/gpa.utils';

describe('gpa.utils', () => {
  it('computes weighted GPA accurately and ignores courses not counted in GPA', () => {
    const gpa = calculateWeightedGpa([
      { semester: '2024-2025-1', credits: 4, gpa4: 3.5, isCountedInGpa: true }, // 14.0
      { semester: '2024-2025-2', credits: 3, gpa4: 2.5, isCountedInGpa: true }, // 7.5
      { semester: '2024-2025-2', credits: 3, gpa4: 4.0, isCountedInGpa: true }, // 12.0
      // Retake / old attempt excluded from GPA
      { semester: '2023-2024-2', credits: 3, gpa4: 1.0, isCountedInGpa: false },
    ]);

    // (14 + 7.5 + 12) / 10 = 3.35
    expect(gpa).toBe(3.35);
  });

  it('returns 0 when there are no counted credits', () => {
    expect(calculateWeightedGpa([])).toBe(0);
    expect(
      calculateWeightedGpa([{ semester: '2024-2025-1', credits: 3, gpa4: 3.0, isCountedInGpa: false }]),
    ).toBe(0);
  });

  it('summarizes transcript by semester and clamps remainingCredits at 0', () => {
    const summary = summarizeTranscript(
      [
        { semester: '2024-2025-2', credits: 3, gpa4: 0.0, isCountedInGpa: true }, // F
        { semester: '2024-2025-2', credits: 3, gpa4: 4.0, isCountedInGpa: true },
        { semester: '2024-2025-1', credits: 4, gpa4: 3.5, isCountedInGpa: true },
      ],
      8,
    );

    expect(summary.completedCredits).toBe(10);
    expect(summary.remainingCredits).toBe(0);
    expect(summary.cumulativeGpa4).toBe(2.6);
    expect(summary.bySemester).toEqual([
      {
        semester: '2024-2025-1',
        creditsAttempted: 4,
        creditsEarned: 4,
        gpa4: 3.5,
      },
      {
        semester: '2024-2025-2',
        creditsAttempted: 6,
        creditsEarned: 3,
        gpa4: 2.0,
      },
    ]);
  });
});
