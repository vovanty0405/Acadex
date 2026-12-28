import { z } from 'zod';

export const chatStreamBodySchema = z.object({
  message: z.string().trim().min(1, 'Message is required').max(2000, 'Message is too long'),
  sessionId: z.string().uuid('Invalid session ID').optional(),
  mode: z.enum(['ADMISSION', 'ACADEMIC']).optional(),
  courseCode: z.string().trim().min(1).max(20).toUpperCase().optional(),
});

export const sessionIdParamSchema = z.object({
  id: z.string().uuid('Invalid session ID'),
});

export type ChatStreamBody = z.infer<typeof chatStreamBodySchema>;
export type SessionIdParam = z.infer<typeof sessionIdParamSchema>;
