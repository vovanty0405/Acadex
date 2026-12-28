import { GoogleGenAI, type Content, type FunctionDeclaration, type Part } from '@google/genai';
import { env } from '../../config/env';

export interface PlannedToolCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
  thoughtSignature?: string;
}

export interface AgentHistoryMessage {
  role: 'user' | 'model';
  text: string;
}

export interface ToolObservation {
  round?: number;
  callId?: string;
  name: string;
  args?: Record<string, unknown>;
  thoughtSignature?: string;
  response: unknown;
}

export interface LlmPlanInput {
  systemPrompt: string;
  history: AgentHistoryMessage[];
  userMessage: string;
  declarations: FunctionDeclaration[];
  observations: ToolObservation[];
}

export type LlmPlanOutput =
  | { type: 'tool_calls'; calls: PlannedToolCall[] }
  | { type: 'final_text'; text: string; alreadyStreamed?: boolean };

export interface LlmStreamInput {
  systemPrompt: string;
  history: AgentHistoryMessage[];
  userMessage: string;
  observations: ToolObservation[];
  draftText?: string;
}

export interface AgentLlmProvider {
  planTurn(input: LlmPlanInput, signal?: AbortSignal): Promise<LlmPlanOutput>;
  planOrStreamTurn?(
    input: LlmPlanInput,
    onToken: (delta: string) => void,
    signal?: AbortSignal,
  ): Promise<LlmPlanOutput>;
  streamAnswer(
    input: LlmStreamInput,
    onToken: (delta: string) => void,
    signal?: AbortSignal,
  ): Promise<string>;
}

function buildContents(
  history: AgentHistoryMessage[],
  userMessage: string,
  observations: ToolObservation[],
): Content[] {
  const contents: Content[] = history.slice(-6).map((m) => ({
    role: m.role,
    parts: [{ text: m.text }],
  }));

  contents.push({ role: 'user', parts: [{ text: userMessage }] });

  if (observations.length > 0) {
    // Group observations by tool-calling round and preserve id + thoughtSignature (required by Gemini 3.x)
    const byRound = new Map<number, ToolObservation[]>();
    for (const obs of observations) {
      const roundKey = obs.round ?? 0;
      const bucket = byRound.get(roundKey) ?? [];
      bucket.push(obs);
      byRound.set(roundKey, bucket);
    }

    const sortedRounds = Array.from(byRound.keys()).sort((a, b) => a - b);
    for (const roundKey of sortedRounds) {
      const roundObs = byRound.get(roundKey) ?? [];
      const modelCallParts: Part[] = roundObs.map((obs) => ({
        functionCall: {
          ...(obs.callId ? { id: obs.callId } : {}),
          name: obs.name,
          args: obs.args ?? {},
        },
        ...(obs.thoughtSignature ? { thoughtSignature: obs.thoughtSignature } : {}),
      }));
      const responseParts: Part[] = roundObs.map((obs) => ({
        functionResponse: {
          ...(obs.callId ? { id: obs.callId } : {}),
          name: obs.name,
          response: { result: obs.response },
        },
      }));

      contents.push({ role: 'model', parts: modelCallParts });
      contents.push({ role: 'user', parts: responseParts });
    }
  }

  return contents;
}

export class GeminiAgentLlmProvider implements AgentLlmProvider {
  private readonly apiKey: string;
  private readonly model: string;
  private client: GoogleGenAI | null = null;

  constructor(options?: { apiKey?: string; model?: string }) {
    this.apiKey = options?.apiKey ?? env.GEMINI_API_KEY;
    this.model = options?.model ?? env.GEMINI_CHAT_MODEL;
  }

  private getClient(): GoogleGenAI {
    if (!this.apiKey.trim()) {
      throw new Error(
        'GEMINI_API_KEY chưa được cấu hình trong backend/.env. Vui lòng thêm GEMINI_API_KEY để kích hoạt Hỏi đáp AI.',
      );
    }
    if (!this.client) {
      this.client = new GoogleGenAI({ apiKey: this.apiKey });
    }
    return this.client;
  }

  async planTurn(input: LlmPlanInput, signal?: AbortSignal): Promise<LlmPlanOutput> {
    const ai = this.getClient();
    const contents = buildContents(input.history, input.userMessage, input.observations);

    const response = await ai.models.generateContent({
      model: this.model,
      contents,
      config: {
        systemInstruction: input.systemPrompt,
        temperature: 0.2,
        ...(signal ? { abortSignal: signal } : {}),
        ...(input.declarations.length > 0
          ? { tools: [{ functionDeclarations: input.declarations }] }
          : {}),
      },
    });

    // Prefer raw candidate parts so Gemini 3.x `id` and `thoughtSignature` are preserved verbatim
    const rawParts = response.candidates?.[0]?.content?.parts ?? [];
    const partCalls: PlannedToolCall[] = [];
    for (const part of rawParts) {
      if (part.functionCall && typeof part.functionCall.name === 'string') {
        partCalls.push({
          ...(typeof part.functionCall.id === 'string' ? { id: part.functionCall.id } : {}),
          name: part.functionCall.name,
          args: (part.functionCall.args as Record<string, unknown> | undefined) ?? {},
          ...(typeof part.thoughtSignature === 'string'
            ? { thoughtSignature: part.thoughtSignature }
            : {}),
        });
      }
    }

    if (partCalls.length > 0) {
      return { type: 'tool_calls', calls: partCalls };
    }

    const calls = response.functionCalls;
    if (calls && calls.length > 0) {
      const normalizedCalls: PlannedToolCall[] = calls
        .filter((c): c is { id?: string; name: string; args?: Record<string, unknown> } => typeof c.name === 'string')
        .map((c) => ({
          ...(typeof c.id === 'string' ? { id: c.id } : {}),
          name: c.name,
          args: (c.args as Record<string, unknown> | undefined) ?? {},
        }));
      if (normalizedCalls.length > 0) {
        return { type: 'tool_calls', calls: normalizedCalls };
      }
    }

    return {
      type: 'final_text',
      text: response.text ?? '',
    };
  }

  /**
   * Streams tokens immediately in real time for true sub-second TTFT, while buffering/extracting
   * any Gemini 3.x function calls (with id + thoughtSignature) returned during the same turn.
   */
  async planOrStreamTurn(
    input: LlmPlanInput,
    onToken: (delta: string) => void,
    signal?: AbortSignal,
  ): Promise<LlmPlanOutput> {
    const ai = this.getClient();
    const contents = buildContents(input.history, input.userMessage, input.observations);

    const stream = await ai.models.generateContentStream({
      model: this.model,
      contents,
      config: {
        systemInstruction: input.systemPrompt,
        temperature: 0.2,
        ...(signal ? { abortSignal: signal } : {}),
        ...(input.declarations.length > 0
          ? { tools: [{ functionDeclarations: input.declarations }] }
          : {}),
      },
    });

    const collectedCalls: PlannedToolCall[] = [];
    let fullText = '';
    let streamedAnyText = false;

    for await (const chunk of stream) {
      if (signal?.aborted) break;

      const rawParts = chunk.candidates?.[0]?.content?.parts ?? [];
      for (const part of rawParts) {
        if (part.functionCall && typeof part.functionCall.name === 'string') {
          collectedCalls.push({
            ...(typeof part.functionCall.id === 'string' ? { id: part.functionCall.id } : {}),
            name: part.functionCall.name,
            args: (part.functionCall.args as Record<string, unknown> | undefined) ?? {},
            ...(typeof part.thoughtSignature === 'string'
              ? { thoughtSignature: part.thoughtSignature }
              : {}),
          });
        } else if (typeof part.text === 'string' && part.text.length > 0) {
          fullText += part.text;
          if (collectedCalls.length === 0) {
            streamedAnyText = true;
            onToken(part.text);
          }
        }
      }
    }

    if (collectedCalls.length > 0) {
      return { type: 'tool_calls', calls: collectedCalls };
    }

    return {
      type: 'final_text',
      text: fullText,
      alreadyStreamed: streamedAnyText,
    };
  }

  async streamAnswer(
    input: LlmStreamInput,
    onToken: (delta: string) => void,
    signal?: AbortSignal,
  ): Promise<string> {
    if (input.draftText && input.draftText.trim().length > 0) {
      const parts = input.draftText.match(/\S+\s*|\n+/g) ?? [input.draftText];
      for (const chunk of parts) {
        if (signal?.aborted) break;
        onToken(chunk);
      }
      return input.draftText;
    }

    const ai = this.getClient();
    const contents = buildContents(input.history, input.userMessage, input.observations);

    const stream = await ai.models.generateContentStream({
      model: this.model,
      contents,
      config: {
        systemInstruction: input.systemPrompt,
        temperature: 0.2,
        ...(signal ? { abortSignal: signal } : {}),
      },
    });

    let fullText = '';
    for await (const chunk of stream) {
      if (signal?.aborted) break;
      const text = chunk.text ?? '';
      if (text.length > 0) {
        fullText += text;
        onToken(text);
      }
    }

    return fullText;
  }
}
