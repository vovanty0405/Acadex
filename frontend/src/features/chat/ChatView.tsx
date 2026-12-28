import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileText,
  GraduationCap,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { formatMs } from '../../lib/format';
import { streamChat } from '../../lib/sse';
import type {
  ChatDoneEvent,
  ChatMessagesResponse,
  ChatMode,
  CitationItem,
  ToolEventPayload,
} from '../../types/api';
import { CitationDrawer } from './CitationDrawer';
import { MarkdownContent } from './MarkdownContent';
import { ToolResultCard } from './ToolResultCard';

interface DisplayMessage {
  id: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  citations: CitationItem[];
  toolCalls: ToolEventPayload[];
  meta?: {
    ttftMs?: number;
    totalLatencyMs?: number;
    cacheHit?: boolean;
    blocked?: boolean;
    rerankerFallback?: boolean;
  };
  isStreaming?: boolean;
  isError?: boolean;
}

interface ChatViewProps {
  activeSessionId: string | null;
  onSessionCreated: (sessionId: string) => void;
  pendingPrompt: { text: string; mode?: ChatMode; courseCode?: string; nonce: number } | null;
  onClearPendingPrompt: () => void;
  courseFilter: string | null;
  onClearCourseFilter: () => void;
  onSessionsChanged: () => void;
}

const GUEST_SUGGESTIONS = [
  'Điểm chuẩn ngành Công nghệ thông tin 3 năm gần đây?',
  'Với 23.5 điểm tổ hợp A00 năm 2025 em đỗ ngành nào?',
  'Học phí ngành Khoa học máy tính và An toàn thông tin?',
  'Phương thức xét tuyển đánh giá năng lực HCM cần bao nhiêu điểm?',
];

const STUDENT_SUGGESTIONS = [
  'Điều kiện xét học bổng khuyến khích học tập loại Giỏi và Xuất sắc?',
  'Thủ tục, biểu mẫu xin bảo lưu hoặc đăng ký học cải thiện như thế nào?',
  'Tóm tắt nội dung quan trọng trong slide bài giảng môn học của em',
  'Điều kiện cảnh báo học vụ và tốt nghiệp theo quy chế đào tạo?',
];

const STAFF_SUGGESTIONS = [
  'So sánh xu hướng điểm chuẩn CNTT và Khoa học máy tính 2023-2025',
  'Tóm tắt các điểm chính trong đề án tuyển sinh mới nhất',
  'Với 24.0 điểm khối A00 thí sinh có cơ hội đỗ những ngành nào?',
  'Tra cứu quy định, biểu mẫu học vụ hiện hành cho giảng viên và sinh viên',
];

export function ChatView({
  activeSessionId,
  onSessionCreated,
  pendingPrompt,
  onClearPendingPrompt,
  courseFilter,
  onClearCourseFilter,
  onSessionsChanged,
}: ChatViewProps) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<ChatMode | 'AUTO'>('AUTO');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [selectedCitation, setSelectedCitation] = useState<CitationItem | null>(null);
  const [drawerOpenMobile, setDrawerOpenMobile] = useState(false);
  const [expandedToolsByMsg, setExpandedToolsByMsg] = useState<Record<string, boolean>>({});

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const lastHandledNonceRef = useRef<number | null>(null);
  const skipNextHistoryLoadRef = useRef<string | null>(null);

  const latestCitations = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].citations.length > 0) return messages[i].citations;
    }
    return [];
  })();

  const suggestions = !user
    ? GUEST_SUGGESTIONS
    : user.role === 'STUDENT'
      ? STUDENT_SUGGESTIONS
      : STAFF_SUGGESTIONS;

  // Auto-scroll on new content
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Load session history when switching sessions
  useEffect(() => {
    if (!activeSessionId) {
      setMessages([]);
      setSelectedCitation(null);
      return;
    }

    if (skipNextHistoryLoadRef.current === activeSessionId) {
      skipNextHistoryLoadRef.current = null;
      return;
    }

    let cancelled = false;
    setIsLoadingHistory(true);
    setSelectedCitation(null);

    void apiRequest<ChatMessagesResponse>(
      `/api/v1/chat/sessions/${encodeURIComponent(activeSessionId)}/messages`,
    )
      .then((res) => {
        if (cancelled) return;
        const mapped: DisplayMessage[] = res.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          citations: Array.isArray(m.citations) ? m.citations : [],
          toolCalls: Array.isArray(m.toolCalls) ? m.toolCalls : [],
        }));
        setMessages(mapped);
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingHistory(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSessionId]);

  const sendMessage = useCallback(
    async (
      rawText: string,
      options?: { modeOverride?: ChatMode; courseCodeOverride?: string | null },
    ) => {
      const text = rawText.trim();
      if (!text || isStreaming) return;

      const userMsgId = `user-${Date.now()}`;
      const assistantMsgId = `assistant-${Date.now()}`;

      setInput('');
      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: 'USER', content: text, citations: [], toolCalls: [] },
        {
          id: assistantMsgId,
          role: 'ASSISTANT',
          content: '',
          citations: [],
          toolCalls: [],
          isStreaming: true,
        },
      ]);

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);

      const effectiveMode: ChatMode | undefined =
        options?.modeOverride ?? (mode === 'AUTO' ? undefined : mode);
      const effectiveCourseCode =
        options?.courseCodeOverride !== undefined
          ? options.courseCodeOverride ?? undefined
          : courseFilter ?? undefined;

      try {
        await streamChat(
          {
            message: text,
            sessionId: activeSessionId ?? undefined,
            mode: effectiveMode,
            courseCode: effectiveCourseCode,
            signal: controller.signal,
          },
          {
            onMeta: (meta) => {
              if (meta.sessionId && meta.sessionId !== activeSessionId) {
                skipNextHistoryLoadRef.current = meta.sessionId;
                onSessionCreated(meta.sessionId);
              }
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, meta: { ...m.meta, cacheHit: meta.cacheHit } }
                    : m,
                ),
              );
            },
            onTool: (tool) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, toolCalls: [...m.toolCalls, tool] }
                    : m,
                ),
              );
            },
            onToken: (chunk) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: m.content + chunk } : m,
                ),
              );
            },
            onCitations: (citations) => {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, citations } : m)),
              );
            },
            onDone: (done: ChatDoneEvent) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        id: done.messageId || m.id,
                        isStreaming: false,
                        meta: {
                          ttftMs: done.ttftMs,
                          totalLatencyMs: done.totalLatencyMs,
                          cacheHit: done.cacheHit,
                          blocked: done.blocked,
                          rerankerFallback: done.rerankerFallback,
                        },
                      }
                    : m,
                ),
              );
              onSessionsChanged();
            },
            onError: (errPayload) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        isStreaming: false,
                        isError: true,
                        content:
                          m.content ||
                          `Lỗi từ hệ thống (${errPayload.code}): ${errPayload.message}`,
                      }
                    : m,
                ),
              );
            },
          },
        );

        // Ensure streaming flag cleared even if backend closed silently
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantMsgId ? { ...m, isStreaming: false } : m)),
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    isStreaming: false,
                    content: m.content || 'Đã dừng tạo câu trả lời.',
                  }
                : m,
            ),
          );
        } else {
          const message =
            err instanceof Error
              ? err.message
              : 'Không thể kết nối tới máy chủ Acadex AI.';
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? { ...m, isStreaming: false, isError: true, content: message }
                : m,
            ),
          );
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [activeSessionId, courseFilter, isStreaming, mode, onSessionCreated, onSessionsChanged],
  );

  // Execute pending prompt injected from Admissions or Slides view
  useEffect(() => {
    if (!pendingPrompt) return;
    if (lastHandledNonceRef.current === pendingPrompt.nonce) return;
    lastHandledNonceRef.current = pendingPrompt.nonce;

    if (pendingPrompt.mode) {
      setMode(pendingPrompt.mode);
    }
    const text = pendingPrompt.text;
    const modeOverride = pendingPrompt.mode;
    const courseOverride = pendingPrompt.courseCode ?? null;
    onClearPendingPrompt();

    if (text.trim()) {
      void sendMessage(text, { modeOverride, courseCodeOverride: courseOverride });
    }
  }, [pendingPrompt, onClearPendingPrompt, sendMessage]);

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  const handleSelectCitation = (citation: CitationItem) => {
    setSelectedCitation(citation);
    setDrawerOpenMobile(true);
  };

  const getThinkingLabel = (toolCalls: ToolEventPayload[]): string => {
    const lastTool = toolCalls[toolCalls.length - 1];
    if (!lastTool) return 'Đang suy nghĩ...';
    switch (lastTool.name) {
      case 'searchKnowledgeBase':
        return 'Đang tra cứu tài liệu & quy chế...';
      case 'getAdmissionScores':
      case 'compareAdmissionTrends':
      case 'suggestEligibleMajors':
        return 'Đang phân tích dữ liệu điểm chuẩn...';
      case 'getStudentTranscript':
      case 'getEnrolledCourses':
      case 'simulateGpaImprovement':
        return 'Đang tính toán bảng điểm & GPA...';
      default:
        return 'Đang suy nghĩ...';
    }
  };

  const isStructuredCardTool = (name: string): boolean =>
    name === 'getStudentTranscript' ||
    name === 'simulateGpaImprovement' ||
    name === 'compareAdmissionTrends' ||
    name === 'suggestEligibleMajors' ||
    name === 'getAdmissionScores';

  return (
    <div className="relative flex h-full overflow-hidden">
      {/* Main Chat Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Context Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/60 px-4 py-2.5 lg:px-6 dark:border-[#1E293B] dark:bg-[#0B1120]/60">
          <div className="flex flex-wrap items-center gap-2">
            {user ? (
              <>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Chế độ:
                </span>
                {(['AUTO', 'ADMISSION', 'ACADEMIC'] as const).map((item) => {
                  const active = mode === item;
                  const label =
                    item === 'AUTO'
                      ? 'Tự động'
                      : item === 'ADMISSION'
                        ? 'Tuyển sinh'
                        : 'Học vụ';
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setMode(item)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? 'bg-[#2563EB] text-white shadow-sm'
                          : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-[#1E293B] dark:bg-[#131C31] dark:text-slate-300 dark:hover:border-[#334155]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Chế độ Khách — Tuyển sinh công khai (đăng nhập để tra quy chế & điểm số)
              </span>
            )}

            {courseFilter && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                <BookOpen className="h-3.5 w-3.5" />
                Lọc môn: {courseFilter}
                <button
                  type="button"
                  onClick={onClearCourseFilter}
                  className="rounded hover:bg-indigo-500/20"
                  aria-label="Xóa lọc môn học"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpenMobile(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-700 xl:hidden dark:text-amber-300"
          >
            <BookMarked className="h-3.5 w-3.5" />
            Trích dẫn ({latestCitations.length})
          </button>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto px-4 py-6 lg:px-6">
          {isLoadingHistory ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-400">
              Đang tải lịch sử hội thoại...
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto flex max-w-3xl flex-col items-center justify-center py-8 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-600 text-white shadow-glow-blue">
                <Sparkles className="h-7 w-7" />
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Xin chào{user ? `, ${user.fullName.split(' ').pop()}` : ''}! Tôi là Acadex AI
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                Trợ lý tư vấn tuyển sinh & tra cứu quy chế đào tạo, quy định, biểu mẫu tích hợp{' '}
                <strong className="text-slate-700 dark:text-slate-200">Hybrid RAG</strong> và kiểm
                chứng trích dẫn gốc theo thời gian thực.
              </p>

              {/* Quick Suggestion Grid */}
              <div className="mt-8 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                {suggestions.map((text, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => void sendMessage(text)}
                    className="surface-card-hover group flex items-start gap-3 p-4 text-left"
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 transition group-hover:bg-blue-600 group-hover:text-white dark:text-blue-400">
                      {idx % 2 === 0 ? (
                        <GraduationCap className="h-4 w-4" />
                      ) : (
                        <Sparkles className="h-4 w-4" />
                      )}
                    </div>
                    <span className="text-xs font-medium leading-relaxed text-slate-700 group-hover:text-slate-900 dark:text-slate-200 dark:group-hover:text-white">
                      {text}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-5">
              {messages.map((msg) => {
                const isUser = msg.role === 'USER';
                if (isUser) {
                  return (
                    <div key={msg.id} className="flex justify-end animate-fade-in">
                      <div className="max-w-[85%] rounded-2xl rounded-tr-md bg-[#2563EB] px-4 py-3 text-sm leading-relaxed text-white shadow-glow-blue">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                const structuredTools = msg.toolCalls.filter((t) => isStructuredCardTool(t.name));
                const showToolLog = Boolean(expandedToolsByMsg[msg.id]);

                return (
                  <div key={msg.id} className="flex items-start gap-3 animate-fade-in">
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-sm ${
                        msg.isStreaming && !msg.content ? 'ring-4 ring-blue-500/20' : ''
                      }`}
                    >
                      {msg.isStreaming && !msg.content ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Sparkles className="h-4 w-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-2.5">
                      {/* Rich structured tool result cards (GPA ring, Trends, Eligible Majors) */}
                      {structuredTools.length > 0 && (
                        <div className="space-y-2">
                          {structuredTools.map((tool, idx) => (
                            <ToolResultCard key={`${msg.id}-tool-${idx}`} tool={tool} />
                          ))}
                        </div>
                      )}

                      {/* Assistant message bubble */}
                      <div
                        className={`rounded-2xl rounded-tl-md border px-4 py-3.5 ${
                          msg.isError
                            ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-200'
                            : 'border-slate-200 bg-white dark:border-[#1E293B] dark:bg-[#131C31]'
                        }`}
                      >
                        {msg.meta?.blocked && (
                          <div className="mb-2 flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                            <ShieldAlert className="h-4 w-4 shrink-0" />
                            Bộ lọc bảo mật đã kích hoạt để bảo vệ hệ thống.
                          </div>
                        )}

                        {msg.isError ? (
                          <div className="flex items-start gap-2 text-sm">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>{msg.content}</span>
                          </div>
                        ) : msg.content ? (
                          <MarkdownContent
                            content={msg.content}
                            citations={msg.citations}
                            onSelectCitation={handleSelectCitation}
                            isStreaming={msg.isStreaming}
                          />
                        ) : (
                          <div className="flex items-center gap-2.5 py-0.5 text-sm font-medium text-slate-500 dark:text-slate-300">
                            <span className="relative flex h-5 w-5 items-center justify-center">
                              <span className="absolute inset-0 rounded-full border-2 border-blue-500/20 border-t-blue-500 animate-spin" />
                            </span>
                            <span>{getThinkingLabel(msg.toolCalls)}</span>
                          </div>
                        )}

                        {/* Citations Pill Bar */}
                        {msg.citations.length > 0 && (
                          <div className="mt-3 border-t border-slate-100 pt-2.5 dark:border-[#1E293B]">
                            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Nguồn trích dẫn ({msg.citations.length})
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {msg.citations.map((cit) => {
                                const isActive = selectedCitation?.chunkId === cit.chunkId;
                                return (
                                  <button
                                    key={cit.chunkId}
                                    type="button"
                                    onClick={() => handleSelectCitation(cit)}
                                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                                      isActive
                                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400 hover:bg-blue-50/70 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-blue-500/60'
                                    }`}
                                  >
                                    <FileText className="h-3 w-3 shrink-0 text-blue-500" />
                                    <span className="max-w-[200px] truncate">
                                      {cit.citationLabel}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Telemetry meta line + optional expandable tool trace */}
                      {msg.meta && msg.meta.totalLatencyMs !== undefined && (
                        <div className="space-y-1.5 px-1">
                          <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-slate-400 dark:text-slate-500">
                            <span className="tabular-nums">
                              TTFT: {formatMs(msg.meta.ttftMs)}
                            </span>
                            <span>•</span>
                            <span className="tabular-nums">
                              Tổng: {formatMs(msg.meta.totalLatencyMs)}
                            </span>
                            {msg.meta.cacheHit && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
                                <Zap className="h-2.5 w-2.5" />
                                Redis Cache Hit
                              </span>
                            )}
                            {msg.meta.rerankerFallback && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-medium text-amber-600 dark:text-amber-400">
                                Rerank fallback
                              </span>
                            )}
                            {msg.toolCalls.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedToolsByMsg((prev) => ({
                                    ...prev,
                                    [msg.id]: !prev[msg.id],
                                  }))
                                }
                                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-[#1E293B] dark:hover:text-slate-200"
                              >
                                <span>Đã kiểm tra {msg.toolCalls.length} bước</span>
                                {showToolLog ? (
                                  <ChevronUp className="h-3 w-3" />
                                ) : (
                                  <ChevronDown className="h-3 w-3" />
                                )}
                              </button>
                            )}
                          </div>

                          {showToolLog && msg.toolCalls.length > 0 && (
                            <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50/80 p-2 text-[11px] text-slate-600 dark:border-[#1E293B] dark:bg-[#0B1120]/80 dark:text-slate-400">
                              {msg.toolCalls.map((t, idx) => (
                                <div key={`${msg.id}-log-${idx}`} className="flex items-center gap-1.5">
                                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                                    {t.name}
                                  </span>
                                  <span>•</span>
                                  <span className="truncate">{t.summary}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={scrollEndRef} />
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="border-t border-slate-200 bg-white/90 px-4 py-3.5 backdrop-blur-md lg:px-6 dark:border-[#1E293B] dark:bg-[#0F172A]/90">
          <form
            onSubmit={handleSubmit}
            className="mx-auto flex max-w-3xl items-end gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-2 shadow-sm transition focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 dark:border-[#1E293B] dark:bg-[#0B1120]"
          >
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                courseFilter
                  ? `Đặt câu hỏi về môn ${courseFilter}...`
                  : 'Hỏi Acadex AI về tuyển sinh, quy chế đào tạo, quy định, biểu mẫu hoặc slide bài giảng...'
              }
              className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            {isStreaming ? (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white transition hover:bg-rose-500"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Dừng
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Gửi tin nhắn"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </form>
          <p className="mx-auto mt-1.5 max-w-3xl text-center text-[10.5px] text-slate-400 dark:text-slate-500">
            Câu trả lời luôn dựa trên dữ liệu đã kiểm chứng. Nhấn vào các thẻ trích dẫn để xem nguồn gốc.
          </p>
        </div>
      </div>

      {/* Right Citation Drawer (Desktop xl+) */}
      <aside className="hidden w-80 shrink-0 xl:block 2xl:w-96">
        <CitationDrawer
          citation={selectedCitation}
          allCitations={latestCitations}
          onSelectCitation={handleSelectCitation}
          onClose={() => setSelectedCitation(null)}
        />
      </aside>

      {/* Mobile / Tablet Citation Slide-over */}
      {drawerOpenMobile && (
        <div className="fixed inset-0 z-40 flex justify-end xl:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setDrawerOpenMobile(false)}
          />
          <aside className="relative z-10 h-full w-80 max-w-[90vw] animate-slide-in-right shadow-2xl">
            <CitationDrawer
              citation={selectedCitation}
              allCitations={latestCitations}
              onSelectCitation={handleSelectCitation}
              onClose={() => setDrawerOpenMobile(false)}
            />
          </aside>
        </div>
      )}
    </div>
  );
}
