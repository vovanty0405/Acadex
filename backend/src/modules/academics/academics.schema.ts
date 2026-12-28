import { z } from 'zod';

export const listCoursesQuerySchema = z.object({
  semester: z.string().trim().min(1).max(20).optional(),
});

export const getTranscriptQuerySchema = z.object({
  semester: z.string().trim().min(1).max(20).optional(),
});

export const simulateGpaBodySchema = z.object({
  courseCode: z.string().trim().min(1).max(120),
  targetGrade: z.enum(['A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D']),
});

export const upsertGradeBodySchema = z.object({
  studentCode: z.string().trim().min(1).max(30).toUpperCase(),
  courseCode: z.string().trim().min(1).max(20).toUpperCase(),
  semester: z.string().trim().min(1).max(20),
  midtermScore: z.number().min(0).max(10).nullable().optional(),
  finalScore: z.number().min(0).max(10).nullable().optional(),
  totalScore10: z.number().min(0).max(10),
  gpa4: z.number().min(0).max(4),
  letterGrade: z.enum(['A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D', 'F']),
  isCountedInGpa: z.boolean().default(true),
});

export type ListCoursesQuery = z.infer<typeof listCoursesQuerySchema>;
export type GetTranscriptQuery = z.infer<typeof getTranscriptQuerySchema>;
export type SimulateGpaBody = z.infer<typeof simulateGpaBodySchema>;
export type UpsertGradeBody = z.infer<typeof upsertGradeBodySchema>;
