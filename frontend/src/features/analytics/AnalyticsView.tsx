import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  Lock,
  LogIn,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { formatMs, formatPercent, METHOD_LABELS } from '../../lib/format';
import type {
  AdmissionMethod,
  AnalyticsOverviewResponse,
  DlqJob,
  ListResponse,
  Major,
  UpsertScoreInput,
} from '../../types/api';

interface AnalyticsViewProps {
  onOpenLogin: (reason?: string) => void;
}

export function AnalyticsView({ onOpenLogin }: AnalyticsViewProps) {
  const { user } = useAuth();
  const isStaff = user?.role === 'ADMIN' || user?.role === 'LECTURER';
  const isAdmin = user?.role === 'ADMIN';

  const [overview, setOverview] = useState<AnalyticsOverviewResponse | null>(null);
  const [dlqJobs, setDlqJobs] = useState<DlqJob[]>([]);
  const [majors, setMajors] = useState<Major[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);

  // Upsert Admission Score form (ADMIN)
  const [scoreMajorCode, setScoreMajorCode] = useState('7480201');
  const [scoreYear, setScoreYear] = useState('2025');
  const [scoreMethod, setScoreMethod] = useState<AdmissionMethod>('THPT');
  const [scoreComb, setScoreComb] = useState('A00');
  const [scoreValue, setScoreValue] = useState('');
  const [scoreScaleMax, setScoreScaleMax] = useState('30');
  const [scoreNote, setScoreNote] = useState('');
  const [isSavingScore, setIsSavingScore] = useState(false);
  const [scoreMsg, setScoreMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!isStaff) return;
    setIsLoading(true);
    setError(null);

    try {
      const ov = await apiRequest<AnalyticsOverviewResponse>('/api/v1/admin/analytics/overview');
      setOverview(ov);

      if (isAdmin) {
        const [dlqRes, majorsRes] = await Promise.all([
          apiRequest<ListResponse<DlqJob>>('/api/v1/admin/queues/dlq'),
          apiRequest<ListResponse<Major>>('/api/v1/admissions/majors'),
        ]);
        setDlqJobs(dlqRes.data);
        setMajors(majorsRes.data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu telemetry.');
    } finally {
      setIsLoading(false);
    }
  }, [isStaff, isAdmin]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (!user || !isStaff) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="surface-card max-w-md p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-600 dark:text-blue-400">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Bảng điều khiển Hiệu năng & Đánh giá
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Yêu cầu quyền <code className="font-mono font-semibold">ADMIN</code> hoặc{' '}
            <code className="font-mono font-semibold">LECTURER</code> để xem telemetry, benchmark
            Golden Dataset và hàng đợi DLQ.
          </p>
          <button
            type="button"
            onClick={() => onOpenLogin('Đăng nhập tài khoản ADMIN hoặc LECTURER để xem phân tích.')}
            className="btn-primary mt-5"
          >
            <LogIn className="h-4 w-4" />
            Đăng nhập Giảng viên / Admin
          </button>
        </div>
      </div>
    );
  }

  const handleRetryDlq = async (jobId: string) => {
    setRetryingJobId(jobId);
    setError(null);
    try {
      await apiRequest(`/api/v1/admin/queues/dlq/${encodeURIComponent(jobId)}/retry`, {
        method: 'POST',
      });
      setDlqJobs((prev) => prev.filter((j) => j.jobId !== jobId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thử lại job DLQ.');
    } finally {
      setRetryingJobId(null);
    }
  };

  const handleUpsertScore = async (e: FormEvent) => {
    e.preventDefault();
    setScoreMsg(null);
    const parsedScore = Number(scoreValue);
    const parsedScale = Number(scoreScaleMax);
    const parsedYear = Number(scoreYear);

    if (!Number.isFinite(parsedScore) || parsedScore <= 0) {
      setScoreMsg({ type: 'err', text: 'Điểm chuẩn không hợp lệ.' });
      return;
    }

    const payload: UpsertScoreInput = {
      majorCode: scoreMajorCode,
      year: parsedYear,
      method: scoreMethod,
      subjectCombination: scoreComb.trim().toUpperCase(),
      cutoffScore: parsedScore,
      scaleMax: Number.isFinite(parsedScale) ? parsedScale : 30,
      note: scoreNote.trim() || undefined,
    };

    setIsSavingScore(true);
    try {
      await apiRequest('/api/v1/admin/admissions/scores', {
        method: 'PUT',
        body: payload,
      });
      setScoreMsg({
        type: 'ok',
        text: `Đã cập nhật điểm chuẩn ${payload.majorCode} (${payload.year} • ${payload.subjectCombination}) = ${payload.cutoffScore}.`,
      });
      setScoreValue('');
      setScoreNote('');
    } catch (err) {
      setScoreMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể cập nhật điểm chuẩn.',
      });
    } finally {
      setIsSavingScore(false);
    }
  };

  const perf = overview?.performance;
  const bench = overview?.benchmark;

  return (
    <div className="h-full overflow-y-auto px-4 py-6 lg:px-6">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Hiệu năng Hệ thống & Đánh giá Golden Dataset
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Theo dõi TTFT, độ trễ P50/P95, tỷ lệ Redis Cache Hit, bảo mật prompt injection & Recall@5
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={isLoading}
            className="btn-secondary py-2 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Làm mới dữ liệu
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Performance KPIs */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <div className="surface-card p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>TTFT trung bình</span>
              <Clock className="h-4 w-4 text-blue-500" />
            </div>
            <p className="mt-2 tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
              {formatMs(perf?.avgTtftMs)}
            </p>
            <p className="mt-1 text-[10.5px] text-slate-400">
              Tổng truy vấn: {perf?.totalQueries ?? 0}
            </p>
          </div>

          <div className="surface-card p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>P50 / P95 Latency</span>
              <Activity className="h-4 w-4 text-indigo-500" />
            </div>
            <p className="mt-2 tabular-nums text-xl font-bold text-slate-900 dark:text-white">
              {formatMs(perf?.p50LatencyMs)}{' '}
              <span className="text-sm font-medium text-slate-400">/</span>{' '}
              {formatMs(perf?.p95LatencyMs)}
            </p>
            <p className="mt-1 text-[10.5px] text-slate-400">Độ trễ đầu-cuối (SSE)</p>
          </div>

          <div className="surface-card p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Redis Cache Hit</span>
              <Zap className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-2 tabular-nums text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {formatPercent(perf?.cacheHitRate ?? 0, 1)}
            </p>
            <p className="mt-1 text-[10.5px] text-slate-400">
              {perf?.cacheHits ?? 0} / {perf?.cacheTotal ?? 0} hits
            </p>
          </div>

          <div className="surface-card p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Reranker Fallback</span>
              <AlertTriangle className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 tabular-nums text-2xl font-bold text-amber-600 dark:text-amber-400">
              {formatPercent(perf?.rerankerFallbackRate ?? 0, 1)}
            </p>
            <p className="mt-1 text-[10.5px] text-slate-400">Dự phòng khi API rerank lỗi</p>
          </div>

          <div className="surface-card p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Blocked Injections</span>
              <ShieldAlert className="h-4 w-4 text-rose-500" />
            </div>
            <p className="mt-2 tabular-nums text-2xl font-bold text-rose-600 dark:text-rose-400">
              {perf?.blockedInjections ?? 0}
            </p>
            <p className="mt-1 text-[10.5px] text-slate-400">Đã chặn bởi guardrail</p>
          </div>
        </div>

        {/* Golden Dataset Benchmark Section */}
        <section className="surface-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4 dark:border-[#1E293B]">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Award className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  So sánh Benchmark trên Golden Dataset
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Vector-only vs Hybrid + RRF vs Hybrid + RRF + Rerank (Recall@5)
                </p>
              </div>
            </div>
            {bench && (
              <span className="rounded-full border border-blue-500/25 bg-blue-500/10 px-3 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                {bench.datasetSize} mẫu đánh giá •{' '}
                {new Date(bench.generatedAt).toLocaleDateString('vi-VN')}
              </span>
            )}
          </div>

          {!bench ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Chưa có báo cáo benchmark. Hãy chạy script đánh giá Golden Dataset ở backend để
              hiển thị số liệu so sánh.
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* Recall@5 Table */}
              <div className="overflow-x-auto rounded-xl border border-slate-200 lg:col-span-2 dark:border-[#1E293B]">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 dark:border-[#1E293B] dark:bg-[#0B1120]">
                      <th className="px-4 py-3">Chiến lược truy xuất</th>
                      <th className="px-4 py-3">Biểu đồ Recall@5</th>
                      <th className="px-4 py-3 text-right">Recall@5</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                    {[
                      {
                        label: 'Vector-only (pgvector HNSW)',
                        value: bench.recallAt5.vectorOnly,
                        barClass: 'bg-slate-400 dark:bg-slate-500',
                      },
                      {
                        label: 'Hybrid (Vector + Vietnamese FTS) + RRF',
                        value: bench.recallAt5.hybridRrf,
                        barClass: 'bg-blue-500',
                      },
                      {
                        label: 'Hybrid + RRF + Cross-Encoder Rerank',
                        value: bench.recallAt5.hybridRerank,
                        barClass: 'bg-emerald-500',
                      },
                    ].map((row) => {
                      const pct = row.value > 1 ? row.value : row.value * 100;
                      return (
                        <tr key={row.label}>
                          <td className="px-4 py-3.5 font-semibold text-slate-800 dark:text-slate-100">
                            {row.label}
                          </td>
                          <td className="px-4 py-3.5 min-w-[180px]">
                            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#0B1120]">
                              <div
                                className={`h-full rounded-full ${row.barClass}`}
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                            {formatPercent(row.value, 1)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* Cache Latency Comparison */}
                <div className="grid grid-cols-2 gap-3 border-t border-slate-200 bg-slate-50/70 p-4 dark:border-[#1E293B] dark:bg-[#0B1120]/60">
                  <div>
                    <p className="text-[10.5px] uppercase tracking-wider text-slate-400">
                      Cache Miss Avg / TTFT
                    </p>
                    <p className="mt-1 tabular-nums text-sm font-bold text-slate-800 dark:text-slate-100">
                      {formatMs(bench.latency.cacheMissAvgMs)} /{' '}
                      <span className="text-slate-500">
                        {formatMs(bench.latency.cacheMissAvgTtftMs)}
                      </span>
                    </p>
                  </div>
                  <div>
                    <p className="text-[10.5px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      Cache Hit Avg / TTFT
                    </p>
                    <p className="mt-1 tabular-nums text-sm font-bold text-emerald-600 dark:text-emerald-400">
                      {formatMs(bench.latency.cacheHitAvgMs)} /{' '}
                      <span>{formatMs(bench.latency.cacheHitAvgTtftMs)}</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Security & Routing Card */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#1E293B] dark:bg-[#0B1120]">
                <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" />
                  Bảo mật & Điều hướng Tool
                </h4>

                <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#1E293B] dark:bg-[#131C31]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Prompt Injection Block</span>
                    <span className="tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                      {formatPercent(bench.security.injectionBlockRate, 1)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-slate-400">
                    Chặn {bench.security.injectionBlocked}/{bench.security.injectionTotal} mẫu tấn công
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#1E293B] dark:bg-[#131C31]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">RBAC Isolation Rate</span>
                    <span className="tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                      {formatPercent(bench.security.rbacIsolationRate, 1)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-slate-400">
                    Đạt {bench.security.rbacPassed}/{bench.security.rbacTotal} kiểm thử cách ly
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#1E293B] dark:bg-[#131C31]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Tool Routing Accuracy</span>
                    <span className="tabular-nums font-bold text-blue-600 dark:text-blue-400">
                      {formatPercent(bench.toolRoutingAccuracy, 1)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-slate-400">
                    Định tuyến chính xác SQL Tool vs RAG
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* ADMIN-ONLY Panels: DLQ + Score Upsert */}
        {isAdmin && (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            {/* DLQ Table */}
            <section className="surface-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#1E293B]">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Dead Letter Queue (DLQ)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Các job xử lý tài liệu thất bại sau tối đa số lần thử lại
                  </p>
                </div>
                <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 tabular-nums text-xs font-bold text-rose-600 dark:text-rose-400">
                  {dlqJobs.length} job
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[10.5px] uppercase tracking-wider text-slate-400 dark:border-[#1E293B] dark:bg-[#0B1120]">
                      <th className="px-4 py-2.5">Job ID</th>
                      <th className="px-4 py-2.5">Lý do lỗi</th>
                      <th className="px-4 py-2.5 text-right">Thử lại</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1E293B]">
                    {dlqJobs.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-4 py-8 text-center text-slate-400">
                          <CheckCircle2 className="mx-auto mb-1.5 h-6 w-6 text-emerald-500" />
                          Hàng đợi DLQ trống — mọi job đều hoạt động ổn định.
                        </td>
                      </tr>
                    ) : (
                      dlqJobs.map((job) => (
                        <tr key={job.jobId}>
                          <td className="px-4 py-3 font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                            {job.jobId}
                          </td>
                          <td className="px-4 py-3 text-rose-600 dark:text-rose-300">
                            <p className="line-clamp-2">
                              {job.data.failedReason ?? 'Lỗi không xác định'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              disabled={retryingJobId === job.jobId}
                              onClick={() => void handleRetryDlq(job.jobId)}
                              className="inline-flex items-center gap-1 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-500/20 disabled:opacity-50 dark:text-blue-300"
                            >
                              {retryingJobId === job.jobId ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <RotateCcw className="h-3 w-3" />
                              )}
                              Retry
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Admission Score Upsert Form */}
            <section className="surface-card p-5">
              <div className="mb-4 flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  <Edit3 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Cập nhật điểm chuẩn (Upsert)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Thêm mới hoặc ghi đè điểm chuẩn trực tiếp vào PostgreSQL
                  </p>
                </div>
              </div>

              <form onSubmit={(e) => void handleUpsertScore(e)} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-500">Ngành</label>
                    <select
                      value={scoreMajorCode}
                      onChange={(e) => setScoreMajorCode(e.target.value)}
                      className="input-field py-2 text-xs"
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
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-500">
                      Phương thức
                    </label>
                    <select
                      value={scoreMethod}
                      onChange={(e) => setScoreMethod(e.target.value as AdmissionMethod)}
                      className="input-field py-2 text-xs"
                    >
                      {(['THPT', 'HOC_BA', 'DGNL', 'TUYEN_THANG'] as AdmissionMethod[]).map((m) => (
                        <option key={m} value={m}>
                          {METHOD_LABELS[m]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-500">Năm</label>
                    <input
                      type="number"
                      value={scoreYear}
                      onChange={(e) => setScoreYear(e.target.value)}
                      className="input-field py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-500">Tổ hợp</label>
                    <input
                      type="text"
                      value={scoreComb}
                      onChange={(e) => setScoreComb(e.target.value)}
                      placeholder="A00"
                      className="input-field py-2 text-xs uppercase"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-500">
                      Điểm chuẩn
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={scoreValue}
                      onChange={(e) => setScoreValue(e.target.value)}
                      placeholder="26.15"
                      className="input-field py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-500">
                      Thang điểm
                    </label>
                    <input
                      type="number"
                      value={scoreScaleMax}
                      onChange={(e) => setScoreScaleMax(e.target.value)}
                      className="input-field py-2 text-xs tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">
                    Ghi chú (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={scoreNote}
                    onChange={(e) => setScoreNote(e.target.value)}
                    placeholder="VD: Tiêu chí phụ: Toán >= 8.4"
                    className="input-field py-2 text-xs"
                  />
                </div>

                {scoreMsg && (
                  <div
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                      scoreMsg.type === 'ok'
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {scoreMsg.type === 'ok' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <span>{scoreMsg.text}</span>
                  </div>
                )}

                <div className="flex justify-end">
                  <button type="submit" disabled={isSavingScore} className="btn-primary text-xs">
                    {isSavingScore ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Edit3 className="h-4 w-4" />
                    )}
                    Lưu điểm chuẩn
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
