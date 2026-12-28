import type { FunctionDeclaration } from '@google/genai';
import type { z } from 'zod';
import type { ExecutionContext } from '../../../shared/types/auth.types';

export interface CitationItem {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  originalFilename: string;
  pageNumber: number | null;
  slideNumber: number | null;
  sectionHeading: string | null;
  citationLabel: string;
  score: number;
  snippet: string;
  accessScope: string;
}

export interface ToolExecutionResult {
  summary: string;
  payload: unknown;
  citations?: CitationItem[];
  usedPrivateData?: boolean;
  usedCourseScopedData?: boolean;
}

export type ToolAllowedRole = 'GUEST' | 'STUDENT' | 'LECTURER' | 'ADMIN';

export interface AgentToolDefinition<TSchema extends z.ZodTypeAny = z.ZodTypeAny> {
  readonly name: string;
  readonly description: string;
  readonly declaration: FunctionDeclaration;
  readonly argsSchema: TSchema;
  readonly allowedRoles: readonly ToolAllowedRole[];
  readonly isPrivate: boolean;
  execute(args: z.infer<TSchema>, ctx: ExecutionContext): Promise<ToolExecutionResult>;
}
