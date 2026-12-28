import type { Request, Response } from 'express';
import type Redis from 'ioredis';
import { BadRequestError } from '../../shared/errors/app-error';
import { getAuthenticatedContext } from '../../shared/middlewares/auth.middleware';
import type {
  BatchUploadDocumentBody,
  DlqJobIdParam,
  DocumentIdParam,
  UploadDocumentBody,
} from './documents.schema';
import type { DocumentsService } from './documents.service';
import { getDocProgressChannel, type ProgressEvent } from './progress.pubsub';

export class DocumentsController {
  constructor(
    private readonly service: DocumentsService,
    private readonly redisSubscriberFactory?: () => Pick<
      Redis,
      'subscribe' | 'unsubscribe' | 'on' | 'quit'
    >,
  ) {}

  upload = async (req: Request, res: Response): Promise<void> => {
    if (!req.file) {
      throw new BadRequestError('A document file (field name "file") is required');
    }

    const ctx = getAuthenticatedContext(req);
    const body = req.validated.body as UploadDocumentBody;

    const result = await this.service.uploadDocument(
      ctx,
      {
        originalname: req.file.originalname,
        mimetype: req.file.mimetype,
        path: req.file.path,
        size: req.file.size,
      },
      body,
    );

    res.status(202).json({
      message: 'Document accepted for asynchronous ingestion',
      jobId: result.jobId,
      document: result.document,
    });
  };

  uploadBatch = async (req: Request, res: Response): Promise<void> => {
    const uploadedFiles = Array.isArray(req.files) ? req.files : [];
    if (uploadedFiles.length === 0) {
      throw new BadRequestError('At least one document file (field name "files") is required');
    }

    const ctx = getAuthenticatedContext(req);
    const body = req.validated.body as BatchUploadDocumentBody;

    const result = await this.service.uploadDocumentsBatch(
      ctx,
      uploadedFiles.map((file) => ({
        originalname: file.originalname,
        mimetype: file.mimetype,
        path: file.path,
        size: file.size,
      })),
      body,
    );

    res.status(202).json({
      message: `Accepted ${result.count} documents for asynchronous ingestion`,
      count: result.count,
      jobIds: result.jobIds,
      documents: result.documents,
    });
  };

  list = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const docs = await this.service.listDocuments(ctx);
    res.status(200).json({ data: docs, total: docs.length });
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const params = req.validated.params as DocumentIdParam;
    const doc = await this.service.getDocumentById(ctx, params.id);
    res.status(200).json({ document: doc });
  };

  reindex = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const params = req.validated.params as DocumentIdParam;
    const file = req.file
      ? {
          originalname: req.file.originalname,
          mimetype: req.file.mimetype,
          path: req.file.path,
          size: req.file.size,
        }
      : undefined;

    const result = await this.service.reindexDocument(ctx, params.id, file);
    res.status(202).json({
      message: 'Document accepted for clean re-indexing',
      jobId: result.jobId,
      document: result.document,
    });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const params = req.validated.params as DocumentIdParam;
    await this.service.deleteDocument(ctx, params.id);
    res.status(200).json({ message: 'Document deleted successfully' });
  };

  streamProgress = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const params = req.validated.params as DocumentIdParam;

    // Authorization check BEFORE opening SSE stream
    const snapshot = await this.service.getDocumentById(ctx, params.id);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const writeEvent = (eventName: string, payload: ProgressEvent): void => {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    const initialPayload: ProgressEvent = {
      documentId: snapshot.id,
      status: snapshot.status,
      stage:
        snapshot.status === 'READY'
          ? 'READY'
          : snapshot.status === 'FAILED'
            ? 'FAILED'
            : 'QUEUED',
      progressPercent: snapshot.progressPercent,
      chunkCount: snapshot.chunkCount,
      errorMessage: snapshot.errorMessage,
      updatedAt: snapshot.updatedAt.toISOString(),
    };

    writeEvent('progress', initialPayload);

    if (snapshot.status === 'READY' || snapshot.status === 'FAILED') {
      res.end();
      return;
    }

    if (!this.redisSubscriberFactory) {
      res.end();
      return;
    }

    const channel = getDocProgressChannel(snapshot.id);
    const subscriber = this.redisSubscriberFactory();
    let closed = false;

    const cleanup = async (): Promise<void> => {
      if (closed) return;
      closed = true;
      clearInterval(keepAliveTimer);
      try {
        await subscriber.unsubscribe(channel);
      } catch {
        // Ignore unsubscribe errors on shutdown
      }
      try {
        await subscriber.quit();
      } catch {
        // Ignore quit errors on shutdown
      }
    };

    const keepAliveTimer = setInterval(() => {
      if (!closed) {
        res.write(': keep-alive\n\n');
      }
    }, 15000);

    subscriber.on('message', (msgChannel: string, message: string) => {
      if (closed || msgChannel !== channel) return;
      try {
        const parsed = JSON.parse(message) as ProgressEvent;
        writeEvent('progress', parsed);
        if (parsed.status === 'READY' || parsed.status === 'FAILED') {
          void cleanup().finally(() => {
            res.end();
          });
        }
      } catch {
        // Ignore malformed pub/sub message
      }
    });

    res.on('close', () => {
      if (!res.writableEnded) {
        void cleanup();
      }
    });

    await subscriber.subscribe(channel);
  };

  listDlq = async (_req: Request, res: Response): Promise<void> => {
    const jobs = await this.service.listDlqJobs();
    res.status(200).json({ data: jobs, total: jobs.length });
  };

  retryDlq = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const params = req.validated.params as DlqJobIdParam;
    const result = await this.service.retryDlqJob(params.jobId, ctx.userId);
    res.status(202).json({
      message: 'DLQ job re-queued for ingestion',
      ...result,
    });
  };
}
