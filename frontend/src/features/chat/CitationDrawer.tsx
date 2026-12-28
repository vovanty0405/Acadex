import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  FileText,
  Layers,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { ACCESS_SCOPE_LABELS, DOC_TYPE_LABELS, formatPercent } from '../../lib/format';
import type { CitationDetailResponse, CitationItem } from '../../types/api';

interface CitationDrawerProps {
  citation: CitationItem | null;
  allCitations: CitationItem[];
  onSelectCitation: (citation: CitationItem) => void;
  onClose: () => void;
}

export function CitationDrawer({
  citation,
  allCitations,
  onSelectCitation,
  onClose,
}: CitationDrawerProps) {
  const [detail, setDetail] = useState<CitationDetailResponse['citation'] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!citation) {
      setDetail(null);
      setError(null);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    void apiRequest<CitationDetailResponse>(
      `/api/v1/citations/${encodeURIComponent(citation.chunkId)}`,
      { signal: controller.signal },
    )
      .then((res) => {
        if (!cancelled) {
          setDetail(res.citation);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled && !(err instanceof DOMException && err.name === 'AbortError')) {
          setError(
            err instanceof Error
              ? err.message
              : 'Không thể tải nội dung đoạn trích dẫn gốc.',
          );
          setDetail(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [citation]);

  return (
    <div className="flex h-full flex-col border-l border-slate-200 bg-white dark:border-[#1E293B] dark:bg-[#0F172A]">
      {/* Drawer Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-[#1E293B]">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <BookMarked className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Nguồn trích dẫn gốc
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Đối chiếu văn bản Hybrid RAG
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 xl:hidden dark:hover:bg-[#1E293B] dark:hover:text-slate-200"
          aria-label="Đóng ngăn trích dẫn"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4">
        {!citation ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center dark:border-[#1E293B] dark:bg-[#0B1120]/70">
              <FileText className="mx-auto mb-2.5 h-8 w-8 text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Chọn một thẻ trích dẫn trong câu trả lời
              </p>
              <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                Nội dung gốc, số trang/slide và điểm độ liên quan sẽ hiển thị tại đây.
              </p>
            </div>

            {allCitations.length > 0 && (
              <div>
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                  Trích dẫn gần nhất ({allCitations.length})
                </p>
                <div className="space-y-2">
                  {allCitations.map((item) => (
                    <button
                      key={item.chunkId}
                      type="button"
                      onClick={() => onSelectCitation(item)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-left transition hover:border-blue-400 hover:bg-blue-50/50 dark:border-[#1E293B] dark:bg-[#131C31] dark:hover:border-blue-500/50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {item.documentTitle}
                        </span>
                        <span className="shrink-0 rounded bg-blue-500/15 px-1.5 py-0.5 tabular-nums text-[10px] font-bold text-blue-600 dark:text-blue-300">
                          {formatPercent(item.score, 0)}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {item.citationLabel}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4 animate-fade-in">
            {/* Metadata Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-[#1E293B] dark:bg-[#131C31]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {detail?.documentTitle ?? citation.documentTitle}
                  </h4>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {detail?.originalFilename ?? citation.originalFilename}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 tabular-nums text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  <Sparkles className="h-3 w-3" />
                  {formatPercent(citation.score, 0)}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {citation.pageNumber !== null && (
                  <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300">
                    Trang {citation.pageNumber}
                  </span>
                )}
                {citation.slideNumber !== null && (
                  <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300">
                    Slide {citation.slideNumber}
                  </span>
                )}
                {detail && (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-md border border-blue-500/25 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">
                      <Layers className="h-2.5 w-2.5" />
                      {DOC_TYPE_LABELS[detail.docType]}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-[#334155] dark:bg-[#0B1120] dark:text-slate-300">
                      <ShieldCheck className="h-2.5 w-2.5 text-emerald-500" />
                      {ACCESS_SCOPE_LABELS[detail.accessScope]}
                    </span>
                  </>
                )}
              </div>

              {(detail?.sectionHeading ?? citation.sectionHeading) && (
                <div className="mt-3 border-t border-slate-200 pt-2.5 dark:border-[#1E293B]">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Mục / Tiêu đề
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                    {detail?.sectionHeading ?? citation.sectionHeading}
                  </p>
                </div>
              )}
            </div>

            {/* Highlighted Quote Box (Amber signature from mockup) */}
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Đoạn trích nổi bật
              </p>
              <blockquote className="text-xs leading-relaxed text-amber-950 dark:text-amber-100">
                “{citation.snippet || detail?.content.slice(0, 260) || ''}”
              </blockquote>
            </div>

            {/* Full Chunk Content */}
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Toàn văn đoạn dữ liệu gốc {detail ? `(Chunk #${detail.chunkIndex})` : ''}
              </p>

              {isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-8 text-xs text-slate-500 dark:border-[#1E293B] dark:bg-[#0B1120]">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
                  Đang tải văn bản gốc...
                </div>
              ) : error ? (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300">
                  {detail?.content ?? citation.snippet}
                </div>
              )}
            </div>

            {/* Quick switcher if multiple citations in active message */}
            {allCitations.length > 1 && (
              <div className="border-t border-slate-200 pt-3 dark:border-[#1E293B]">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Các nguồn liên quan khác
                </p>
                <div className="space-y-1.5">
                  {allCitations.map((item) => {
                    const active = item.chunkId === citation.chunkId;
                    return (
                      <button
                        key={item.chunkId}
                        type="button"
                        onClick={() => onSelectCitation(item)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-[11px] transition ${
                          active
                            ? 'border-blue-500 bg-blue-500/10 font-semibold text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-[#1E293B] dark:bg-[#131C31] dark:text-slate-300 dark:hover:border-[#334155]'
                        }`}
                      >
                        <span className="truncate">{item.citationLabel}</span>
                        <span className="shrink-0 tabular-nums opacity-75">
                          {formatPercent(item.score, 0)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
