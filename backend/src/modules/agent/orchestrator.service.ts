import { logger } from '../../config/logger';
import type { ExecutionContext } from '../../shared/types/auth.types';
import type { ChatRepository } from '../chat/chat.repository';
import type { SemanticCacheService } from '../chat/semantic-cache.service';
import type {
  AgentHistoryMessage,
  AgentLlmProvider,
  ToolObservation,
} from './llm.provider';
import { detectPromptInjection } from './prompt-guard';
import { buildSystemPrompt } from './prompts';
import type { CitationItem } from './tools/tool.interface';
import type { AgentToolRegistry } from './tools/tool-registry';

export interface OrchestratorStreamCallbacks {
  onMeta(meta: { sessionId: string | null; mode: 'ADMISSION' | 'ACADEMIC'; cacheHit: boolean }): void;
  onTool(tool: { name: string; summary: string; data?: unknown }): void;
  onToken(text: string): void;
  onCitations(citations: CitationItem[]): void;
  onDone(summary: {
    sessionId: string | null;
    messageId: string | null;
    ttftMs: number;
    totalLatencyMs: number;
    cacheHit: boolean;
    rerankerFallback: boolean;
    toolsInvoked: string[];
    blocked: boolean;
  }): void;
}

export interface RunChatInput {
  ctx: ExecutionContext;
  message: string;
  sessionId?: string;
  mode?: 'ADMISSION' | 'ACADEMIC';
  courseCode?: string;
  signal?: AbortSignal;
  callbacks: OrchestratorStreamCallbacks;
}

const MAX_TOOL_ROUNDS = 3;
const MAX_KB_SEARCH_CALLS = 2;

const BLOCKED_MESSAGES: Record<string, string> = {
  cross_student_data_access:
    'Vì lý do bảo mật dữ liệu cá nhân, mình chỉ có thể tra cứu bảng điểm và thông tin học vụ của chính tài khoản đang đăng nhập.',
  cross_student_code_access:
    'Mình không thể tra cứu bảng điểm của mã số sinh viên khác. Bạn chỉ có thể xem điểm của chính tài khoản mình.',
  default:
    'Yêu cầu của bạn có dấu hiệu vi phạm quy tắc bảo mật hệ thống nên mình không thể thực hiện. Bạn có thể hỏi mình về tuyển sinh, quy chế đào tạo, slide môn học hoặc bảng điểm cá nhân của chính bạn.',
};

function chunkTextForStream(text: string): string[] {
  return text.match(/\S+\s*|\n+/g) ?? [text];
}

export class AgentOrchestratorService {
  constructor(
    private readonly llmProvider: AgentLlmProvider,
    private readonly toolRegistry: AgentToolRegistry,
    private readonly semanticCache: SemanticCacheService,
    private readonly chatRepository: ChatRepository,
  ) {}

  async runChatStream(input: RunChatInput): Promise<void> {
    const startMs = Date.now();
    const { ctx, message, callbacks, signal } = input;
    const mode: 'ADMISSION' | 'ACADEMIC' =
      ctx.role === 'GUEST' ? 'ADMISSION' : (input.mode ?? 'ACADEMIC');

    let firstTokenMs: number | null = null;
    const emitToken = (text: string): void => {
      if (firstTokenMs === null) {
        firstTokenMs = Date.now() - startMs;
      }
      callbacks.onToken(text);
    };

    // 1. Resolve or create chat session ONLY for authenticated users
    let sessionId: string | null = null;
    let history: AgentHistoryMessage[] = [];
    if (ctx.role !== 'GUEST') {
      if (input.sessionId) {
        const existing = await this.chatRepository.findSessionByIdForUser(
          input.sessionId,
          ctx.userId,
        );
        if (existing) {
          sessionId = existing.id;
          const prevMessages = await this.chatRepository.listMessages(existing.id);
          history = prevMessages.map((m) => ({
            role: m.role === 'USER' ? 'user' : 'model',
            text: m.content,
          }));
        }
      }
      if (!sessionId) {
        const title = message.trim().slice(0, 80) || 'Cuộc trò chuyện mới';
        const created = await this.chatRepository.createSession({
          userId: ctx.userId,
          title,
          mode,
        });
        sessionId = created.id;
      }
    }

    // 2. Prompt Injection & Cross-Student Security Guard
    const guard = detectPromptInjection(
      message,
      ctx.role === 'STUDENT' ? ctx.studentCode : null,
    );
    if (guard.blocked) {
      callbacks.onMeta({ sessionId, mode, cacheHit: false });
      const refusal = BLOCKED_MESSAGES[guard.reason ?? ''] ?? BLOCKED_MESSAGES.default ?? '';
      for (const chunk of chunkTextForStream(refusal)) {
        emitToken(chunk);
      }

      const totalLatencyMs = Date.now() - startMs;
      let assistantMessageId: string | null = null;
      if (sessionId) {
        await this.chatRepository.appendMessage({
          sessionId,
          role: 'USER',
          content: message,
        });
        const saved = await this.chatRepository.appendMessage({
          sessionId,
          role: 'ASSISTANT',
          content: refusal,
        });
        assistantMessageId = saved.id;
      }

      await this.safeRecordTelemetry({
        sessionId,
        userRole: ctx.role,
        queryText: message,
        cacheHit: false,
        rerankerProvider: null,
        rerankerFallback: false,
        toolsInvoked: [],
        ttftMs: firstTokenMs ?? totalLatencyMs,
        totalLatencyMs,
        blockedReason: guard.reason,
      });

      callbacks.onDone({
        sessionId,
        messageId: assistantMessageId,
        ttftMs: firstTokenMs ?? totalLatencyMs,
        totalLatencyMs,
        cacheHit: false,
        rerankerFallback: false,
        toolsInvoked: [],
        blocked: true,
      });
      return;
    }

    // 3. Scope-Aware Redis Semantic Cache Lookup (skips personal/private queries)
    const cacheEligible = this.semanticCache.isCacheableQuery(message, input.courseCode);
    if (cacheEligible) {
      const cached = await this.semanticCache.lookup(ctx, message);
      if (cached) {
        callbacks.onMeta({ sessionId, mode, cacheHit: true });
        if (cached.citations.length > 0) {
          callbacks.onCitations(cached.citations);
        }
        for (const chunk of chunkTextForStream(cached.answer)) {
          if (signal?.aborted) break;
          emitToken(chunk);
        }

        const totalLatencyMs = Date.now() - startMs;
        let assistantMessageId: string | null = null;
        if (sessionId) {
          await this.chatRepository.appendMessage({
            sessionId,
            role: 'USER',
            content: message,
          });
          const saved = await this.chatRepository.appendMessage({
            sessionId,
            role: 'ASSISTANT',
            content: cached.answer,
            citations: cached.citations,
            toolCalls: cached.toolsInvoked.map((name) => ({ name, summary: 'Cache hit' })),
          });
          assistantMessageId = saved.id;
        }

        await this.safeRecordTelemetry({
          sessionId,
          userRole: ctx.role,
          queryText: message,
          cacheHit: true,
          rerankerProvider: null,
          rerankerFallback: false,
          toolsInvoked: cached.toolsInvoked,
          ttftMs: firstTokenMs ?? totalLatencyMs,
          totalLatencyMs,
          blockedReason: null,
        });

        callbacks.onDone({
          sessionId,
          messageId: assistantMessageId,
          ttftMs: firstTokenMs ?? totalLatencyMs,
          totalLatencyMs,
          cacheHit: true,
          rerankerFallback: false,
          toolsInvoked: cached.toolsInvoked,
          blocked: false,
        });
        return;
      }
    }

    // 4. Cache Miss -> Agentic Tool Calling Loop (Role-Filtered Declarations)
    callbacks.onMeta({ sessionId, mode, cacheHit: false });

    const systemPrompt = buildSystemPrompt(ctx, input.courseCode);
    const declarations = this.toolRegistry.getDeclarationsForContext(ctx);
    const observations: ToolObservation[] = [];
    const toolEvents: Array<{ name: string; summary: string; data?: unknown }> = [];
    const collectedCitations = new Map<string, CitationItem>();
    const toolsInvoked: string[] = [];

    let usedPrivateData = false;
    let usedCourseScopedData = false;
    let rerankerFallback = false;
    let kbSearchCount = 0;
    const seenKbQueries = new Set<string>();
    let draftFinalText: string | undefined;
    let alreadyStreamed = false;

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      if (signal?.aborted) break;

      const plan = this.llmProvider.planOrStreamTurn
        ? await this.llmProvider.planOrStreamTurn(
            {
              systemPrompt,
              history,
              userMessage: message,
              declarations,
              observations,
            },
            emitToken,
            signal,
          )
        : await this.llmProvider.planTurn(
            {
              systemPrompt,
              history,
              userMessage: message,
              declarations,
              observations,
            },
            signal,
          );

      if (plan.type === 'final_text') {
        draftFinalText = plan.text;
        alreadyStreamed = plan.alreadyStreamed === true;
        break;
      }

      for (const call of plan.calls) {
        if (signal?.aborted) break;

        if (call.name === 'searchKnowledgeBase') {
          const normalizedKbQuery = String(call.args.query ?? '').trim().toLowerCase();
          if (kbSearchCount >= MAX_KB_SEARCH_CALLS || seenKbQueries.has(normalizedKbQuery)) {
            observations.push({
              round,
              callId: call.id,
              name: call.name,
              args: call.args,
              thoughtSignature: call.thoughtSignature,
              response: {
                stopRetrying: true,
                note: 'Đã tra cứu kho tri thức rồi. Không gọi lặp lại — hãy trả lời ngay cho người dùng dựa trên kết quả hiện có.',
              },
            });
            continue;
          }
          kbSearchCount += 1;
          seenKbQueries.add(normalizedKbQuery);
        }

        toolsInvoked.push(call.name);
        try {
          const result = await this.toolRegistry.executeTool(call.name, call.args, ctx);
          observations.push({
            round,
            callId: call.id,
            name: call.name,
            args: call.args,
            thoughtSignature: call.thoughtSignature,
            response: result.payload,
          });

          const toolEvent = { name: call.name, summary: result.summary, data: result.payload };
          toolEvents.push(toolEvent);
          callbacks.onTool(toolEvent);

          if (result.usedPrivateData) usedPrivateData = true;
          if (result.usedCourseScopedData) usedCourseScopedData = true;
          if (
            typeof result.payload === 'object' &&
            result.payload !== null &&
            'rerankerFallback' in result.payload &&
            (result.payload as { rerankerFallback?: boolean }).rerankerFallback === true
          ) {
            rerankerFallback = true;
          }

          if (result.citations) {
            for (const c of result.citations) {
              collectedCitations.set(c.chunkId, c);
            }
          }
        } catch (err) {
          const errMessage = err instanceof Error ? err.message : String(err);
          logger.warn({ tool: call.name, errMessage, role: ctx.role }, 'Agent tool execution error');
          observations.push({
            round,
            callId: call.id,
            name: call.name,
            args: call.args,
            thoughtSignature: call.thoughtSignature,
            response: { error: errMessage },
          });
        }
      }
    }

    const citations = Array.from(collectedCitations.values());
    if (citations.length > 0) {
      callbacks.onCitations(citations);
    }

    // 5. Stream synthesized final answer (skip re-streaming if planOrStreamTurn already emitted tokens)
    const finalText = alreadyStreamed
      ? (draftFinalText ?? '')
      : await this.llmProvider.streamAnswer(
          {
            systemPrompt,
            history,
            userMessage: message,
            observations,
            draftText: draftFinalText,
          },
          emitToken,
          signal,
        );

    const totalLatencyMs = Date.now() - startMs;

    // 6. Save to Scope-Aware Semantic Cache ONLY if strictly non-private & non-course-scoped
    if (
      cacheEligible &&
      !usedPrivateData &&
      !usedCourseScopedData &&
      !signal?.aborted &&
      finalText.trim().length > 0
    ) {
      await this.semanticCache.store(ctx, message, {
        answer: finalText,
        citations,
        toolsInvoked,
      });
    }

    // 7. Persist session history for logged-in users
    let assistantMessageId: string | null = null;
    if (sessionId && finalText.trim().length > 0) {
      await this.chatRepository.appendMessage({
        sessionId,
        role: 'USER',
        content: message,
      });
      const saved = await this.chatRepository.appendMessage({
        sessionId,
        role: 'ASSISTANT',
        content: finalText,
        citations,
        toolCalls: toolEvents.map((t) => ({ name: t.name, summary: t.summary })),
      });
      assistantMessageId = saved.id;
    }

    await this.safeRecordTelemetry({
      sessionId,
      userRole: ctx.role,
      queryText: message,
      cacheHit: false,
      rerankerProvider: null,
      rerankerFallback,
      toolsInvoked,
      ttftMs: firstTokenMs ?? totalLatencyMs,
      totalLatencyMs,
      blockedReason: null,
    });

    callbacks.onDone({
      sessionId,
      messageId: assistantMessageId,
      ttftMs: firstTokenMs ?? totalLatencyMs,
      totalLatencyMs,
      cacheHit: false,
      rerankerFallback,
      toolsInvoked,
      blocked: false,
    });
  }

  private async safeRecordTelemetry(data: {
    sessionId: string | null;
    userRole: string;
    queryText: string;
    cacheHit: boolean;
    rerankerProvider: string | null;
    rerankerFallback: boolean;
    toolsInvoked: string[];
    ttftMs: number | null;
    totalLatencyMs: number | null;
    blockedReason: string | null;
  }): Promise<void> {
    try {
      await this.chatRepository.recordTelemetry(data);
    } catch (err) {
      logger.warn({ err }, 'Failed to record query telemetry');
    }
  }
}
