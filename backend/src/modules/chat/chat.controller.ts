import type { Request, Response } from 'express';
import { NotFoundError } from '../../shared/errors/app-error';
import { getAuthenticatedContext } from '../../shared/middlewares/auth.middleware';
import type { AgentOrchestratorService } from '../agent/orchestrator.service';
import type { ChatRepository } from './chat.repository';
import type { ChatStreamBody, SessionIdParam } from './chat.schema';

export class ChatController {
  constructor(
    private readonly orchestrator: AgentOrchestratorService,
    private readonly repository: ChatRepository,
  ) {}

  stream = async (req: Request, res: Response): Promise<void> => {
    const body = req.validated.body as ChatStreamBody;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const abortController = new AbortController();
    // Node.js 18+: listen on `res` close (NOT `req` close, which fires as soon as POST body is read)
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const writeEvent = (event: string, data: unknown): void => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      await this.orchestrator.runChatStream({
        ctx: req.authContext,
        message: body.message,
        sessionId: body.sessionId,
        mode: body.mode,
        courseCode: body.courseCode,
        signal: abortController.signal,
        callbacks: {
          onMeta: (meta) => writeEvent('meta', meta),
          onTool: (tool) => writeEvent('tool', tool),
          onToken: (text) => writeEvent('token', { text }),
          onCitations: (citations) => writeEvent('citations', { citations }),
          onDone: (summary) => writeEvent('done', summary),
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected streaming error';
      writeEvent('error', { code: 'STREAM_ERROR', message });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  };

  listSessions = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const sessions = await this.repository.listSessionsByUser(ctx.userId);
    res.status(200).json({ data: sessions, total: sessions.length });
  };

  getSessionMessages = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const params = req.validated.params as SessionIdParam;
    const session = await this.repository.findSessionByIdForUser(params.id, ctx.userId);
    if (!session) {
      throw new NotFoundError('Chat session not found');
    }
    const messages = await this.repository.listMessages(session.id);
    res.status(200).json({ session, messages });
  };

  deleteSession = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const params = req.validated.params as SessionIdParam;
    const deleted = await this.repository.deleteSessionForUser(params.id, ctx.userId);
    if (!deleted) {
      throw new NotFoundError('Chat session not found');
    }
    res.status(200).json({ message: 'Chat session deleted' });
  };
}
