interface BrandLogoProps {
  compact?: boolean;
}

export function BrandLogo({ compact = false }: BrandLogoProps) {
  return (
    <div className="flex items-center gap-3">
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-600 shadow-glow-blue">
        <svg
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-6 w-6 text-white"
          aria-hidden="true"
        >
          <ellipse
            cx="16"
            cy="16"
            rx="11"
            ry="4.5"
            transform="rotate(-32 16 16)"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeOpacity="0.92"
          />
          <ellipse
            cx="16"
            cy="16"
            rx="11"
            ry="4.5"
            transform="rotate(32 16 16)"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeOpacity="0.92"
          />
          <path
            d="M16 10.5L17.4 14.6L21.5 16L17.4 17.4L16 21.5L14.6 17.4L10.5 16L14.6 14.6L16 10.5Z"
            fill="currentColor"
          />
        </svg>
        <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-cyan-400 dark:border-[#0F172A]" />
      </div>
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              Acadex
            </span>
            <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-blue-600 dark:text-blue-400">
              AI
            </span>
          </div>
          <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
            v1.2.0 • AI Academic Copilot
          </p>
        </div>
      )}
    </div>
  );
}
