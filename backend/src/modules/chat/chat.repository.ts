import type { ChatMessageRole, ChatMode, Prisma, PrismaClient } from '@prisma/client';

export interface ChatSessionRecord {
  id: string;
  userId: string | null;
  title: string;
  mode: ChatMode;
  createdAt: Date;
  updatedAt: Date;
}

export interface ChatMessageRecord {
  id: string;
  sessionId: string;
  role: ChatMessageRole;
  content: string;
  citations: unknown;
  toolCalls: unknown;
  createdAt: Date;
}

export interface RecordTelemetryInput {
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
}

export interface ChatRepository {
  createSession(input: {
    userId: string;
    title: string;
    mode: ChatMode;
  }): Promise<ChatSessionRecord>;
  listSessionsByUser(userId: string): Promise<ChatSessionRecord[]>;
  findSessionByIdForUser(sessionId: string, userId: string): Promise<ChatSessionRecord | null>;
  deleteSessionForUser(sessionId: string, userId: string): Promise<boolean>;
  listMessages(sessionId: string): Promise<ChatMessageRecord[]>;
  appendMessage(input: {
    sessionId: string;
    role: ChatMessageRole;
    content: string;
    citations?: unknown;
    toolCalls?: unknown;
  }): Promise<ChatMessageRecord>;
  recordTelemetry(input: RecordTelemetryInput): Promise<void>;
}

export class PrismaChatRepository implements ChatRepository {
  constructor(
    private readonly prisma: Pick<PrismaClient, 'chatSession' | 'chatMessage' | 'queryTelemetry'>,
  ) {}

  async createSession(input: {
    userId: string;
    title: string;
    mode: ChatMode;
  }): Promise<ChatSessionRecord> {
    return this.prisma.chatSession.create({
      data: {
        userId: input.userId,
        title: input.title,
        mode: input.mode,
      },
      select: {
        id: true,
        userId: true,
        title: true,
        mode: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async listSessionsByUser(userId: string): Promise<ChatSessionRecord[]> {
    return this.prisma.chatSession.findMany({
      where: { userId },
      select: {
        id: true,
        userId: true,
        title: true,
        mode: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: 'desc' },
      take: 30,
    });
  }

  async findSessionByIdForUser(
    sessionId: string,
    userId: string,
  ): Promise<ChatSessionRecord | null> {
    return this.prisma.chatSession.findFirst({
      where: { id: sessionId, userId },
      select: {
        id: true,
        userId: true,
        title: true,
        mode: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async deleteSessionForUser(sessionId: string, userId: string): Promise<boolean> {
    const existing = await this.prisma.chatSession.findFirst({
      where: { id: sessionId, userId },
      select: { id: true },
    });
    if (!existing) return false;
    await this.prisma.chatSession.delete({ where: { id: existing.id } });
    return true;
  }

  async listMessages(sessionId: string): Promise<ChatMessageRecord[]> {
    return this.prisma.chatMessage.findMany({
      where: { sessionId },
      select: {
        id: true,
        sessionId: true,
        role: true,
        content: true,
        citations: true,
        toolCalls: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async appendMessage(input: {
    sessionId: string;
    role: ChatMessageRole;
    content: string;
    citations?: unknown;
    toolCalls?: unknown;
  }): Promise<ChatMessageRecord> {
    const message = await this.prisma.chatMessage.create({
      data: {
        sessionId: input.sessionId,
        role: input.role,
        content: input.content,
        citations: (input.citations ?? []) as Prisma.InputJsonValue,
        toolCalls: (input.toolCalls ?? []) as Prisma.InputJsonValue,
      },
      select: {
        id: true,
        sessionId: true,
        role: true,
        content: true,
        citations: true,
        toolCalls: true,
        createdAt: true,
      },
    });

    await this.prisma.chatSession.update({
      where: { id: input.sessionId },
      data: { updatedAt: new Date() },
    });

    return message;
  }

  async recordTelemetry(input: RecordTelemetryInput): Promise<void> {
    await this.prisma.queryTelemetry.create({
      data: {
        sessionId: input.sessionId,
        userRole: input.userRole,
        queryText: input.queryText.slice(0, 1000),
        cacheHit: input.cacheHit,
        rerankerProvider: input.rerankerProvider,
        rerankerFallback: input.rerankerFallback,
        toolsInvoked: input.toolsInvoked,
        ttftMs: input.ttftMs,
        totalLatencyMs: input.totalLatencyMs,
        blockedReason: input.blockedReason,
      },
    });
  }
}
