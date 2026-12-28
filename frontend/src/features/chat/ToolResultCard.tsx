import {
  ArrowRight,
  Award,
  CheckCircle2,
  Database,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import { CircularProgress } from '../../components/CircularProgress';
import { isRecord, LIKELIHOOD_META, toNumber } from '../../lib/format';
import type { Likelihood, ToolEventPayload } from '../../types/api';

interface ToolResultCardProps {
  tool: ToolEventPayload;
}

function isLikelihood(val: unknown): val is Likelihood {
  return val === 'AN_TOAN' || val === 'KHA_NANG_CAO' || val === 'CANH_TRANH';
}

export function ToolResultCard({ tool }: ToolResultCardProps) {
  const data = isRecord(tool.data) ? tool.data : null;

  // 1. GPA / Transcript summary card
  if (data && isRecord(data.summary) && typeof data.summary.cumulativeGpa4 === 'number') {
    const gpa = toNumber(data.summary.cumulativeGpa4);
    const completed = toNumber(data.summary.completedCredits);
    const required = toNumber(data.summary.requiredCredits, 130);
    const remaining = Math.max(0, required - completed);

    return (
      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 dark:bg-[#0B1120]/80">
        <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          <Award className="h-4 w-4" />
          <span>{tool.summary || 'Tóm tắt bảng điểm cá nhân'}</span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <CircularProgress
            value={gpa}
            max={4}
            size={84}
            strokeWidth={8}
            label={gpa.toFixed(2)}
            sublabel="GPA / 4.0"
            colorClass="stroke-emerald-500"
          />
          <div className="grid flex-1 grid-cols-3 gap-2 min-w-[190px]">
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-[#1E293B] dark:bg-[#131C31]">
              <p className="text-[10px] uppercase text-slate-400">Đã tích lũy</p>
              <p className="tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                {completed} TC
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-[#1E293B] dark:bg-[#131C31]">
              <p className="text-[10px] uppercase text-slate-400">Còn lại</p>
              <p className="tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                {remaining} TC
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-[#1E293B] dark:bg-[#131C31]">
              <p className="text-[10px] uppercase text-slate-400">Yêu cầu</p>
              <p className="tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                {required} TC
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. GPA Simulation card
  if (
    data &&
    typeof data.projectedCumulativeGpa4 === 'number' &&
    typeof data.currentCumulativeGpa4 === 'number'
  ) {
    const delta = toNumber(data.gpaDelta);
    return (
      <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 p-3.5 dark:bg-[#0B1120]/80">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400">
            <Award className="h-4 w-4" />
            Mô phỏng cải thiện điểm • {String(data.courseCode ?? '')}
          </span>
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 tabular-nums text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            {delta >= 0 ? '+' : ''}
            {delta.toFixed(2)} GPA
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700 dark:text-slate-300">
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-[#1E293B] dark:bg-[#131C31]">
            <span className="text-slate-400">Hiện tại: </span>
            <strong className="tabular-nums text-slate-900 dark:text-white">
              {toNumber(data.currentCumulativeGpa4).toFixed(2)}
            </strong>{' '}
            <span className="text-slate-400">({String(data.currentGrade ?? '')})</span>
          </div>
          <ArrowRight className="h-3.5 w-3.5 text-blue-500" />
          <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-1.5">
            <span className="text-blue-600 dark:text-blue-300">Dự kiến: </span>
            <strong className="tabular-nums text-blue-700 dark:text-blue-200">
              {toNumber(data.projectedCumulativeGpa4).toFixed(2)}
            </strong>{' '}
            <span className="text-blue-500">({String(data.targetGrade ?? '')})</span>
          </div>
        </div>
      </div>
    );
  }

  // 3. Admission Trends mini-table
  if (data && Array.isArray(data.points) && data.points.length > 0) {
    const major = isRecord(data.major) ? data.major : null;
    const points = data.points.filter(isRecord);
    return (
      <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 p-3.5 dark:bg-[#0B1120]/80">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400">
            <TrendingUp className="h-4 w-4" />
            {major ? `${String(major.name ?? '')} (${String(major.code ?? '')})` : tool.summary}
          </span>
          {typeof data.deltaFromPrevious === 'number' && (
            <span className="rounded-full bg-blue-500/15 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-blue-700 dark:text-blue-300">
              {data.deltaFromPrevious >= 0 ? '+' : ''}
              {data.deltaFromPrevious.toFixed(2)} điểm
            </span>
          )}
        </div>
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-[#1E293B] dark:bg-[#131C31]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-400 dark:border-[#1E293B]">
                <th className="px-3 py-1.5">Năm</th>
                <th className="px-3 py-1.5">Điểm chuẩn</th>
                <th className="px-3 py-1.5">Thang</th>
                <th className="px-3 py-1.5">Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E293B]">
              {points.map((pt, idx) => (
                <tr key={idx}>
                  <td className="px-3 py-1.5 font-semibold text-slate-800 dark:text-slate-100">
                    {String(pt.year ?? '')}
                  </td>
                  <td className="px-3 py-1.5 tabular-nums font-bold text-blue-600 dark:text-blue-400">
                    {toNumber(pt.cutoffScore).toFixed(2)}
                  </td>
                  <td className="px-3 py-1.5 tabular-nums text-slate-500">
                    /{toNumber(pt.scaleMax, 30)}
                  </td>
                  <td className="px-3 py-1.5 text-slate-500 dark:text-slate-400">
                    {typeof pt.note === 'string' && pt.note ? pt.note : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 4. Eligible majors badges
  if (data && Array.isArray(data.eligible) && data.eligible.length > 0) {
    const items = data.eligible.filter(isRecord).slice(0, 6);
    return (
      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 dark:bg-[#0B1120]/80">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4" />
          <span>{tool.summary || 'Ngành phù hợp với mức điểm'}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {items.map((item, idx) => {
            const lk = isLikelihood(item.likelihood) ? LIKELIHOOD_META[item.likelihood] : null;
            return (
              <div
                key={idx}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-[#1E293B] dark:bg-[#131C31]"
              >
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {String(item.majorName ?? item.majorCode ?? '')}
                </span>
                <span className="tabular-nums text-[11px] text-slate-500">
                  {toNumber(item.cutoffScore).toFixed(2)}
                </span>
                {lk && (
                  <span className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${lk.badgeClass}`}>
                    {lk.label}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Default compact tool invocation pill
  const isRag = tool.name.toLowerCase().includes('search') || tool.name.toLowerCase().includes('rag');
  return (
    <div className="inline-flex max-w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300">
      {isRag ? (
        <Database className="h-3.5 w-3.5 shrink-0 text-blue-500" />
      ) : (
        <Wrench className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
      )}
      <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
        {tool.name}
      </span>
      {tool.summary && (
        <span className="truncate text-slate-500 dark:text-slate-400">• {tool.summary}</span>
      )}
    </div>
  );
}
