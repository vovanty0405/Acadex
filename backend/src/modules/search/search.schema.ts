import { z } from 'zod';

export const searchRequestBodySchema = z.object({
  query: z.string().trim().min(1, 'Query is required').max(1000, 'Query is too long'),
  topK: z.number().int().min(1).max(20).default(5),
  category: z.enum(['ADMISSION', 'REGULATION', 'ANNOUNCEMENT', 'LECTURE_SLIDE']).optional(),
  courseCode: z.string().trim().min(1).max(20).toUpperCase().optional(),
  mode: z.enum(['hybrid', 'vector_only', 'fts_only']).default('hybrid'),
});

export const citationChunkIdParamSchema = z.object({
  chunkId: z.string().uuid('Invalid chunk ID'),
});

export type SearchRequestBody = z.infer<typeof searchRequestBodySchema>;
export type CitationChunkIdParam = z.infer<typeof citationChunkIdParamSchema>;
