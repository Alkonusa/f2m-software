import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

type KpiTone = 'default' | 'positive' | 'negative' | 'warning' | 'info';

const TONE_CLASS: Record<KpiTone, string> = {
  default: 'text-slate-900',
  positive: 'text-emerald-600',
  negative: 'text-rose-600',
  warning: 'text-amber-600',
  info: 'text-indigo-600',
};

const ACCENT_CLASS: Record<KpiTone, string> = {
  default: 'from-slate-400/70',
  positive: 'from-emerald-400/80',
  negative: 'from-rose-400/80',
  warning: 'from-amber-400/80',
  info: 'from-indigo-400/80',
};

export function KpiCard({
  label,
  value,
  hint,
  tone = 'default',
  icon,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: KpiTone;
  icon?: ReactNode;
}) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r to-transparent',
          ACCENT_CLASS[tone],
        )}
      />
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
        {icon ? <span className="text-slate-400">{icon}</span> : null}
      </div>
      <p className={cn('mt-2 text-xl font-semibold tabular-nums tracking-tight', TONE_CLASS[tone])}>
        {value}
      </p>
      {hint ? <p className="mt-1 text-[11px] text-slate-500">{hint}</p> : null}
    </div>
  );
}
