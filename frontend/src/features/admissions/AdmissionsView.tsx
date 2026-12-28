import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Calculator,
  Loader2,
  Search,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatVnd, LIKELIHOOD_META, METHOD_LABELS, toNumber } from '../../lib/format';
import type {
  AdmissionMethod,
  AdmissionTrendsResponse,
  ListResponse,
  Major,
  SuggestMajorsResponse,
} from '../../types/api';
import { CutoffTrendChart } from './CutoffTrendChart';

interface AdmissionsViewProps {
  onAskAi: (prompt: string) => void;
}

const COMBINATION_OPTIONS: Record<AdmissionMethod, string[]> = {
  THPT: ['A00', 'A01', 'D01'],
  HOC_BA: ['A00', 'D01'],
  DGNL: ['DGNL_HCM'],
  TUYEN_THANG: ['A00'],
};

export function AdmissionsView({ onAskAi }: AdmissionsViewProps) {
  const [aiSearch, setAiSearch] = useState('');
  const [majors, setMajors] = useState<Major[]>([]);
  const [majorCode, setMajorCode] = useState('7480201');
  const [method, setMethod] = useState<AdmissionMethod>('THPT');
  const [combination, setCombination] = useState('A00');
  const [trends, setTrends] = useState<AdmissionTrendsResponse | null>(null);
  const [isLoadingTrends, setIsLoadingTrends] = useState(false);
  const [trendsError, setTrendsError] = useState<string | null>(null);

  // Eligible calculator state
  const [calcScore, setCalcScore] = useState('23.5');
  const [calcCombination, setCalcCombination] = useState('A00');
  const [calcMethod, setCalcMethod] = useState<AdmissionMethod>('THPT');
  const [calcYear, setCalcYear] = useState('2025');
  const [suggestions, setSuggestions] = useState<SuggestMajorsResponse | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);

  // Load majors once
  useEffect(() => {
    void apiRequest<ListResponse<Major>>('/api/v1/admissions/majors')
      .then((res) => {
        setMajors(res.data);
        if (res.data.length > 0 && !res.data.some((m) => m.code === '7480201')) {
          setMajorCode(res.data[0].code);
        }
      })
      .catch(() => {
        // Silently keep empty list if offline
      });
  }, []);

  // Keep combination valid when method changes
  const handleMethodChange = (next: AdmissionMethod) => {
    setMethod(next);
    const allowed = COMBINATION_OPTIONS[next];
    if (!allowed.includes(combination)) {
      setCombination(allowed[0]);
    }
  };

  // Load trends
  useEffect(() => {
    if (!majorCode) return;
    let cancelled = false;
    setIsLoadingTrends(true);
    setTrendsError(null);

    const qs = new URLSearchParams({
      majorCode,
      method,
      combination,
    });

    void apiRequest<AdmissionTrendsResponse>(`/api/v1/admissions/trends?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) setTrends(res);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setTrends(null);
          setTrendsError(
            err instanceof Error ? err.message : 'Không thể tải xu hướng điểm chuẩn.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingTrends(false);
      });

    return () => {
      cancelled = true;
    };
  }, [majorCode, method, combination]);

  // Run eligible calculator
  const runSuggest = async (scoreVal: string, comb: string, yr: string, meth: AdmissionMethod) => {
    const parsedScore = Number(scoreVal);
    if (!Number.isFinite(parsedScore) || parsedScore <= 0) {
      setCalcError('Vui lòng nhập mức điểm hợp lệ.');
      return;
    }

    setIsCalculating(true);
    setCalcError(null);
    const qs = new URLSearchParams({
      score: String(parsedScore),
      combination: comb,
      year: yr,
      method: meth,
    });

    try {
      const res = await apiRequest<SuggestMajorsResponse>(
        `/api/v1/admissions/suggest?${qs.toString()}`,
      );
      setSuggestions(res);
    } catch (err) {
      setCalcError(err instanceof Error ? err.message : 'Không thể tính toán gợi ý ngành.');
      setSuggestions(null);
    } finally {
      setIsCalculating(false);
    }
  };

  useEffect(() => {
    void runSuggest('23.5', 'A00', '2025', 'THPT');
  }, []);

  const handleQuickAiSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = aiSearch.trim();
    if (!q) return;
    onAskAi(q);
  };

  const handleCalcSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runSuggest(calcScore, calcCombination, calcYear, calcMethod);
  };

  const delta = trends?.deltaFromPrevious ?? null;
  const currentMajor = majors.find((m) => m.code === majorCode);

  const aiInsightText = (() => {
    if (!trends || trends.points.length === 0) {
      return 'Hãy chọn ngành và tổ hợp có dữ liệu điểm chuẩn để Acadex AI phân tích xu hướng cạnh tranh.';
    }
    const latest = trends.points[trends.points.length - 1];
    const latestScore = toNumber(latest.cutoffScore);
    if (delta === null) {
      return `Ngành ${trends.major.name} có điểm chuẩn năm ${latest.year} là ${latestScore.toFixed(2)} (${trends.combination}). Chưa đủ dữ liệu năm trước để tính biên độ tăng giảm.`;
    }
    if (delta > 0.3) {
      return `Điểm chuẩn ngành ${trends.major.name} đang tăng rõ rệt (+${delta.toFixed(2)} so với năm trước), phản ánh nhu cầu thí sinh cao. Thí sinh nên dự phòng thêm 0.5–1.0 điểm để an toàn.`;
    }
    if (delta >= 0) {
      return `Ngành ${trends.major.name} duy trì xu hướng ổn định nhích nhẹ (+${delta.toFixed(2)}). Mức cạnh tranh khá dự đoán được cho kỳ tuyển sinh kế tiếp.`;
    }
    return `Điểm chuẩn có xu hướng giảm nhẹ (${delta.toFixed(2)} điểm) so với năm trước. Đây là cơ hội thuận lợi nếu điểm thi của bạn xấp xỉ mức ${latestScore.toFixed(2)}.`;
  })();

  return (
    <div className="h-full overflow-y-auto px-4 py-6 lg:px-6">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Top Quick AI Search Bar */}
        <form
          onSubmit={handleQuickAiSubmit}
          className="surface-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
            <input
              type="text"
              value={aiSearch}
              onChange={(e) => setAiSearch(e.target.value)}
              placeholder="Hỏi nhanh Acadex AI về điểm chuẩn, học phí, tiêu chí phụ, chỉ tiêu..."
              className="input-field pl-10"
            />
          </div>
          <button type="submit" className="btn-primary shrink-0">
            <Sparkles className="h-4 w-4" />
            Hỏi AI ngay
          </button>
        </form>

        {/* Main Trend Chart + AI Insight Side Card */}
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <section className="surface-card p-5 xl:col-span-2">
            <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 lg:flex-row lg:items-start lg:justify-between dark:border-[#1E293B]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-400">
                    <TrendingUp className="h-4 w-4" />
                  </span>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Xu hướng điểm chuẩn 3 năm
                  </h2>
                  {delta !== null && (
                    <span
                      className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-bold ${
                        delta >= 0
                          ? 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {delta >= 0 ? (
                        <ArrowUpRight className="h-3 w-3" />
                      ) : (
                        <ArrowDownRight className="h-3 w-3" />
                      )}
                      {delta >= 0 ? '+' : ''}
                      {delta.toFixed(2)}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {trends?.major.name ?? currentMajor?.name ?? 'Đang tải...'} •{' '}
                  {trends?.major.facultyName ?? currentMajor?.faculty.name ?? ''}
                </p>
              </div>

              {/* Filters */}
              <div className="flex flex-wrap gap-2">
                <select
                  value={majorCode}
                  onChange={(e) => setMajorCode(e.target.value)}
                  className="input-field w-auto min-w-[190px] py-2 text-xs"
                  aria-label="Chọn ngành"
                >
                  {majors.length === 0 ? (
                    <option value="7480201">7480201 - Công nghệ thông tin</option>
                  ) : (
                    majors.map((m) => (
                      <option key={m.id} value={m.code}>
                        {m.code} - {m.name}
                      </option>
                    ))
                  )}
                </select>

                <select
                  value={method}
                  onChange={(e) => handleMethodChange(e.target.value as AdmissionMethod)}
                  className="input-field w-auto py-2 text-xs"
                  aria-label="Phương thức"
                >
                  {(['THPT', 'HOC_BA', 'DGNL'] as AdmissionMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>

                <select
                  value={combination}
                  onChange={(e) => setCombination(e.target.value)}
                  className="input-field w-auto py-2 text-xs"
                  aria-label="Tổ hợp xét tuyển"
                >
                  {COMBINATION_OPTIONS[method].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Key stats strip */}
            {trends && (
              <div className="mt-4 flex flex-wrap gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/25 bg-blue-500/10 px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-300">
                  <Users className="h-3.5 w-3.5" />
                  Chỉ tiêu: <strong>{trends.major.annualQuota ?? '—'}</strong> SV/năm
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300">
                  <Wallet className="h-3.5 w-3.5 text-emerald-500" />
                  Học phí: <strong>{formatVnd(trends.major.tuitionPerYearVnd)}</strong>
                </span>
                {trends.minScore !== null && trends.maxScore !== null && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 tabular-nums text-xs text-slate-600 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300">
                    Biên độ: <strong>{trends.minScore.toFixed(2)}</strong> –{' '}
                    <strong>{trends.maxScore.toFixed(2)}</strong>
                  </span>
                )}
              </div>
            )}

            <div className="mt-5">
              {isLoadingTrends ? (
                <div className="flex h-60 items-center justify-center gap-2 text-sm text-slate-400">
                  <Loader2 className="h-5 w-5 animate-spin text-blue-500" />
                  Đang tải biểu đồ điểm chuẩn...
                </div>
              ) : trendsError ? (
                <div className="flex h-56 items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">
                  <AlertCircle className="h-5 w-5 shrink-0" />
                  <span>{trendsError}</span>
                </div>
              ) : (
                <CutoffTrendChart points={trends?.points ?? []} />
              )}
            </div>
          </section>

          {/* Acadex AI Analysis Side Card */}
          <aside className="surface-card flex flex-col justify-between p-5">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-glow-blue">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Phân tích từ Acadex AI
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Nhận định dựa trên dữ liệu lịch sử
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-blue-500/20 bg-blue-500/5 p-4 text-xs leading-relaxed text-slate-700 dark:bg-[#0B1120]/80 dark:text-slate-200">
                {aiInsightText}
              </div>

              {currentMajor?.description && (
                <div className="mt-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Mô tả ngành học
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {currentMajor.description}
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() =>
                onAskAi(
                  `Phân tích chi tiết xu hướng điểm chuẩn ngành ${trends?.major.name ?? majorCode} (${majorCode}) phương thức ${method} tổ hợp ${combination} và cơ hội việc làm?`,
                )
              }
              className="btn-secondary mt-5 w-full justify-between"
            >
              <span>Phân tích sâu hơn với AI</span>
              <ArrowRight className="h-4 w-4 text-blue-500" />
            </button>
          </aside>
        </div>

        {/* Eligible Majors Calculator */}
        <section className="surface-card p-5">
          <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#1E293B]">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Calculator className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Gợi ý ngành phù hợp theo mức điểm
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tính toán biên độ an toàn và khả năng trúng tuyển từ dữ liệu chính thức
                </p>
              </div>
            </div>

            <form onSubmit={handleCalcSubmit} className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Điểm:
                </label>
                <input
                  type="number"
                  step="0.05"
                  value={calcScore}
                  onChange={(e) => setCalcScore(e.target.value)}
                  className="input-field w-24 py-2 tabular-nums text-xs font-semibold"
                />
              </div>

              <select
                value={calcMethod}
                onChange={(e) => {
                  const next = e.target.value as AdmissionMethod;
                  setCalcMethod(next);
                  const allowed = COMBINATION_OPTIONS[next];
                  if (!allowed.includes(calcCombination)) {
                    setCalcCombination(allowed[0]);
                  }
                }}
                className="input-field w-auto py-2 text-xs"
              >
                <option value="THPT">THPT</option>
                <option value="HOC_BA">Học bạ</option>
                <option value="DGNL">ĐGNL</option>
              </select>

              <select
                value={calcCombination}
                onChange={(e) => setCalcCombination(e.target.value)}
                className="input-field w-auto py-2 text-xs"
              >
                {COMBINATION_OPTIONS[calcMethod].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={calcYear}
                onChange={(e) => setCalcYear(e.target.value)}
                className="input-field w-auto py-2 text-xs"
              >
                <option value="2025">2025</option>
                <option value="2024">2024</option>
                <option value="2023">2023</option>
              </select>

              <button type="submit" disabled={isCalculating} className="btn-primary py-2 text-xs">
                {isCalculating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Calculator className="h-3.5 w-3.5" />
                )}
                Tính toán
              </button>
            </form>
          </div>

          {calcError && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{calcError}</span>
            </div>
          )}

          <div className="mt-4">
            {isCalculating ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin text-blue-500" />
                Đang đối chiếu mức điểm...
              </div>
            ) : !suggestions || suggestions.eligible.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-[#1E293B] dark:text-slate-400">
                Không tìm thấy ngành phù hợp với mức điểm{' '}
                <strong>{calcScore}</strong> ({calcCombination} • {calcYear}). Thử tăng điểm hoặc đổi tổ hợp.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 dark:border-[#1E293B]">
                      <th className="px-3 py-2.5">Mã & Tên ngành</th>
                      <th className="px-3 py-2.5">Khoa</th>
                      <th className="px-3 py-2.5 text-right">Điểm chuẩn</th>
                      <th className="px-3 py-2.5 text-right">Chênh lệch</th>
                      <th className="px-3 py-2.5">Xác suất</th>
                      <th className="px-3 py-2.5">Đánh giá</th>
                      <th className="px-3 py-2.5 text-right">Chỉ tiêu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                    {suggestions.eligible.map((item) => {
                      const lk = LIKELIHOOD_META[item.likelihood];
                      const margin = toNumber(item.margin);
                      const pct = Math.min(100, Math.max(0, toNumber(item.likelihoodPercent)));
                      return (
                        <tr
                          key={`${item.majorCode}-${item.subjectCombination}`}
                          className="transition hover:bg-slate-50 dark:hover:bg-[#0B1120]/60"
                        >
                          <td className="px-3 py-3">
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {item.majorName}
                            </p>
                            <p className="font-mono text-[10.5px] text-slate-400">
                              {item.majorCode} • {item.subjectCombination}
                            </p>
                          </td>
                          <td className="px-3 py-3 text-slate-600 dark:text-slate-300">
                            {item.facultyName}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums font-bold text-slate-800 dark:text-slate-100">
                            {toNumber(item.cutoffScore).toFixed(2)}
                          </td>
                          <td
                            className={`px-3 py-3 text-right tabular-nums font-semibold ${
                              margin >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {margin >= 0 ? '+' : ''}
                            {margin.toFixed(2)}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E293B]">
                                <div
                                  className={`h-full rounded-full ${lk.dotClass}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                                {Math.round(pct)}%
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${lk.badgeClass}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${lk.dotClass}`} />
                              {lk.label}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-500 dark:text-slate-400">
                            {item.annualQuota ?? '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
