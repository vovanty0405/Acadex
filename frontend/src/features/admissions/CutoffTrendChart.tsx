import { useState } from 'react';
import { toNumber } from '../../lib/format';
import type { TrendPoint } from '../../types/api';

interface CutoffTrendChartProps {
  points: TrendPoint[];
}

export function CutoffTrendChart({ points }: CutoffTrendChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400 dark:border-[#1E293B]">
        Chưa có dữ liệu điểm chuẩn cho tổ hợp / phương thức đã chọn.
      </div>
    );
  }

  const sorted = [...points].sort((a, b) => a.year - b.year);
  const scores = sorted.map((p) => toNumber(p.cutoffScore));
  const scaleMax = toNumber(sorted[0].scaleMax, 30);

  const rawMin = Math.min(...scores);
  const rawMax = Math.max(...scores);
  const span = Math.max(rawMax - rawMin, scaleMax > 100 ? 60 : 1.5);
  const yMin = Math.max(0, Math.floor((rawMin - span * 0.45) * 10) / 10);
  const yMax = Math.min(scaleMax, Math.ceil((rawMax + span * 0.35) * 10) / 10);
  const yRange = Math.max(yMax - yMin, 0.5);

  const width = 560;
  const height = 240;
  const padLeft = 48;
  const padRight = 28;
  const padTop = 32;
  const padBottom = 38;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => yMin + yRange * t);

  const toY = (val: number): number => padTop + chartH - ((val - yMin) / yRange) * chartH;

  const slotWidth = chartW / Math.max(sorted.length, 1);
  const barWidth = Math.min(72, slotWidth * 0.46);

  const coords = sorted.map((pt, idx) => {
    const score = toNumber(pt.cutoffScore);
    const cx = padLeft + slotWidth * idx + slotWidth / 2;
    const cy = toY(score);
    return { pt, score, cx, cy };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.cx.toFixed(1)} ${c.cy.toFixed(1)}`)
    .join(' ');

  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].cx.toFixed(1)} ${(padTop + chartH).toFixed(1)} L ${coords[0].cx.toFixed(1)} ${(padTop + chartH).toFixed(1)} Z`
      : '';

  const hovered = hoveredIdx !== null ? coords[hoveredIdx] : null;

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-60 w-full overflow-visible"
        role="img"
        aria-label="Biểu đồ xu hướng điểm chuẩn 3 năm"
      >
        <defs>
          <linearGradient id="acadexBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.45" />
          </linearGradient>
          <linearGradient id="acadexBarGradHover" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="1" />
            <stop offset="100%" stopColor="#2563EB" stopOpacity="0.7" />
          </linearGradient>
          <linearGradient id="acadexAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines */}
        {yTicks.map((tick, idx) => {
          const y = toY(tick);
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                strokeDasharray="4 4"
                className="stroke-slate-200 dark:stroke-[#1E293B]"
                strokeWidth={1}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-medium tabular-nums dark:fill-slate-500"
              >
                {scaleMax > 100 ? Math.round(tick) : tick.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* Area under trend line */}
        {areaPath && <path d={areaPath} fill="url(#acadexAreaGrad)" />}

        {/* Bars */}
        {coords.map(({ pt, cx, cy }, idx) => {
          const barHeight = Math.max(4, padTop + chartH - cy);
          const isHovered = hoveredIdx === idx;
          return (
            <g
              key={pt.year}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <rect
                x={cx - barWidth / 2}
                y={cy}
                width={barWidth}
                height={barHeight}
                rx={8}
                fill={isHovered ? 'url(#acadexBarGradHover)' : 'url(#acadexBarGrad)'}
                className="transition-all duration-200"
              />
              {/* X-axis label */}
              <text
                x={cx}
                y={height - 14}
                textAnchor="middle"
                className={`text-xs font-semibold ${
                  isHovered
                    ? 'fill-blue-600 dark:fill-cyan-300'
                    : 'fill-slate-600 dark:fill-slate-300'
                }`}
              >
                {pt.year}
              </text>
            </g>
          );
        })}

        {/* Trend line */}
        {coords.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="#38BDF8"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Dots and score labels */}
        {coords.map(({ pt, score, cx, cy }, idx) => {
          const isHovered = hoveredIdx === idx;
          return (
            <g
              key={`dot-${pt.year}`}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <circle
                cx={cx}
                cy={cy}
                r={isHovered ? 7 : 5}
                className="fill-white stroke-[#38BDF8] dark:fill-[#0F172A]"
                strokeWidth={2.5}
              />
              <text
                x={cx}
                y={cy - 13}
                textAnchor="middle"
                className="fill-slate-800 text-[11px] font-bold tabular-nums dark:fill-white"
              >
                {scaleMax > 100 ? Math.round(score) : score.toFixed(2)}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Interactive Tooltip */}
      {hovered && (
        <div className="pointer-events-none absolute right-2 top-1 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur dark:border-[#334155] dark:bg-[#0F172A]/95">
          <p className="font-bold text-slate-900 dark:text-white">
            Năm {hovered.pt.year}
          </p>
          <p className="tabular-nums text-blue-600 dark:text-cyan-400">
            Điểm chuẩn:{' '}
            <strong>
              {scaleMax > 100 ? Math.round(hovered.score) : hovered.score.toFixed(2)}
            </strong>{' '}
            / {scaleMax}
          </p>
          {hovered.pt.note && (
            <p className="mt-0.5 max-w-[200px] text-[10.5px] text-amber-600 dark:text-amber-300">
              {hovered.pt.note}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
