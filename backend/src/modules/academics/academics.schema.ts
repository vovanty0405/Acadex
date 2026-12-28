import { z } from 'zod';

export const listCoursesQuerySchema = z.object({
  semester: z.string().trim().min(1).max(20).optional(),
});

export const getTranscriptQuerySchema = z.object({
  semester: z.string().trim().min(1).max(20).optional(),
});

export type ListCoursesQuery = z.infer<typeof listCoursesQuerySchema>;
export type GetTranscriptQuery = z.infer<typeof getTranscriptQuerySchema>;
