import { z } from 'zod';

export const listMajorsQuerySchema = z.object({
  facultyCode: z.string().trim().min(1).max(20).toUpperCase().optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

export const listScoresQuerySchema = z.object({
  majorCode: z.string().trim().min(1).max(20).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  method: z.enum(['THPT', 'HOC_BA', 'DGNL', 'TUYEN_THANG']).optional(),
  combination: z.string().trim().min(1).max(20).toUpperCase().optional(),
});

export const trendsQuerySchema = z.object({
  majorCode: z.string().trim().min(1, 'majorCode is required').max(120),
  method: z.enum(['THPT', 'HOC_BA', 'DGNL', 'TUYEN_THANG']).default('THPT'),
  combination: z.string().trim().min(1).max(20).toUpperCase().default('A00'),
});

export const suggestQuerySchema = z.object({
  score: z.coerce.number().min(0).max(1200),
  combination: z.string().trim().min(1).max(20).toUpperCase().default('A00'),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  method: z.enum(['THPT', 'HOC_BA', 'DGNL', 'TUYEN_THANG']).default('THPT'),
});

export const upsertScoreBodySchema = z.object({
  majorCode: z.string().trim().min(1).max(20),
  year: z.number().int().min(2000).max(2100),
  method: z.enum(['THPT', 'HOC_BA', 'DGNL', 'TUYEN_THANG']),
  subjectCombination: z.string().trim().min(1).max(20).toUpperCase(),
  cutoffScore: z.number().min(0).max(1200),
  scaleMax: z.number().positive().max(1200).optional(),
  note: z.string().trim().max(500).nullable().optional(),
});

export type ListMajorsQuery = z.infer<typeof listMajorsQuerySchema>;
export type ListScoresQuery = z.infer<typeof listScoresQuerySchema>;
export type TrendsQuery = z.infer<typeof trendsQuerySchema>;
export type SuggestQuery = z.infer<typeof suggestQuerySchema>;
export type UpsertScoreBody = z.infer<typeof upsertScoreBodySchema>;
