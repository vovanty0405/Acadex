import type { FunctionDeclaration } from '@google/genai';
import { ForbiddenError } from '../../../shared/errors/app-error';
import type { ExecutionContext } from '../../../shared/types/auth.types';
import type { AgentToolDefinition, ToolExecutionResult } from './tool.interface';

export class AgentToolRegistry {
  private readonly toolMap: Map<string, AgentToolDefinition>;

  constructor(tools: AgentToolDefinition[]) {
    this.toolMap = new Map(tools.map((tool) => [tool.name, tool]));
  }

  getToolsForContext(ctx: ExecutionContext): AgentToolDefinition[] {
    return Array.from(this.toolMap.values()).filter((tool) =>
      tool.allowedRoles.includes(ctx.role),
    );
  }

  getDeclarationsForContext(ctx: ExecutionContext): FunctionDeclaration[] {
    return this.getToolsForContext(ctx).map((tool) => tool.declaration);
  }

  async executeTool(
    toolName: string,
    rawArgs: unknown,
    ctx: ExecutionContext,
  ): Promise<ToolExecutionResult> {
    const tool = this.toolMap.get(toolName);
    if (!tool) {
      throw new ForbiddenError(`Unknown or disallowed tool "${toolName}"`);
    }

    // Double-layered Tool-Level Authorization: even if LLM hallucinates a private tool name, block it here.
    if (!tool.allowedRoles.includes(ctx.role)) {
      throw new ForbiddenError(
        `Tool "${toolName}" is not authorized for role "${ctx.role}"`,
      );
    }

    const parsed = tool.argsSchema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      throw new Error(
        `Invalid arguments for tool "${toolName}": ${parsed.error.issues.map((i) => i.message).join('; ')}`,
      );
    }

    return tool.execute(parsed.data, ctx);
  }
}
