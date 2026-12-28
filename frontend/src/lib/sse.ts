import type {
  ChatDoneEvent,
  ChatErrorEvent,
  ChatMetaEvent,
  ChatMode,
  CitationItem,
  DocumentProgressEvent,
  ToolEventPayload,
} from '../types/api';
import {
  getFreshAccessToken,
  getStoredRefreshToken,
  parseErrorResponse,
  tryRefreshAccessToken,
} from './api';

interface RawSseEvent {
  event: string;
  data: string;
}

function parseSseBlock(block: string): RawSseEvent | null {
  const lines = block.split(/\r?\n/);
  let event = 'message';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const field = line.slice(0, colonIdx).trim();
    const rawValue = line.slice(colonIdx + 1);
    const value = rawValue.startsWith(' ') ? rawValue.slice(1) : rawValue;

    if (field === 'event') {
      event = value;
    } else if (field === 'data') {
      dataLines.push(value);
    }
  }

  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join('\n') };
}

async function consumeSseStream(
  response: Response,
  onEvent: (event: RawSseEvent) => void,
): Promise<void> {
  if (!response.body) {
    throw new Error('Luồng phản hồi SSE rỗng từ máy chủ');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() ?? '';

      for (const part of parts) {
        const parsed = parseSseBlock(part);
        if (parsed) onEvent(parsed);
      }
    }

    if (buffer.trim()) {
      const parsed = parseSseBlock(buffer);
      if (parsed) onEvent(parsed);
    }
  } finally {
    reader.releaseLock();
  }
}

export interface ChatStreamParams {
  message: string;
  sessionId?: string;
  mode?: ChatMode;
  courseCode?: string;
  signal: AbortSignal;
}

export interface ChatStreamHandlers {
  onMeta?: (payload: ChatMetaEvent) => void;
  onTool?: (payload: ToolEventPayload) => void;
  onToken?: (text: string) => void;
  onCitations?: (citations: CitationItem[]) => void;
  onDone?: (payload: ChatDoneEvent) => void;
  onError?: (payload: ChatErrorEvent) => void;
}

export async function streamChat(
  params: ChatStreamParams,
  handlers: ChatStreamHandlers,
): Promise<void> {
  const { signal, ...body } = params;

  const doFetch = (token: string | null): Promise<Response> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return fetch('/api/v1/chat/stream', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });
  };

  let res = await doFetch(await getFreshAccessToken());
  if (res.status === 401 && getStoredRefreshToken()) {
    const refreshed = await tryRefreshAccessToken();
    if (refreshed) {
      res = await doFetch(refreshed);
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  await consumeSseStream(res, ({ event, data }) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      return;
    }

    switch (event) {
      case 'meta':
        handlers.onMeta?.(parsed as ChatMetaEvent);
        break;
      case 'tool':
        handlers.onTool?.(parsed as ToolEventPayload);
        break;
      case 'token': {
        const tokenObj = parsed as { text?: string };
        if (typeof tokenObj.text === 'string') {
          handlers.onToken?.(tokenObj.text);
        }
        break;
      }
      case 'citations': {
        const citObj = parsed as { citations?: CitationItem[] };
        if (Array.isArray(citObj.citations)) {
          handlers.onCitations?.(citObj.citations);
        }
        break;
      }
      case 'done':
        handlers.onDone?.(parsed as ChatDoneEvent);
        break;
      case 'error':
        handlers.onError?.(parsed as ChatErrorEvent);
        break;
      default:
        break;
    }
  });
}

export async function subscribeDocumentProgress(
  documentId: string,
  onProgress: (event: DocumentProgressEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const doFetch = (token: string | null): Promise<Response> => {
    const headers: Record<string, string> = {
      Accept: 'text/event-stream',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return fetch(`/api/v1/admin/documents/${encodeURIComponent(documentId)}/events`, {
      method: 'GET',
      headers,
      signal,
    });
  };

  let res = await doFetch(await getFreshAccessToken());
  if (res.status === 401 && getStoredRefreshToken()) {
    const refreshed = await tryRefreshAccessToken();
    if (refreshed) {
      res = await doFetch(refreshed);
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  await consumeSseStream(res, ({ event, data }) => {
    if (event !== 'progress' && event !== 'message') return;
    try {
      const payload = JSON.parse(data) as DocumentProgressEvent;
      onProgress(payload);
    } catch {
      // Ignore malformed progress event
    }
  });
}
