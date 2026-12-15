import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

type KpiTone = 'default' | 'positive' | 'negative' | 'warning' | 'info';

const TONE_CLASS: Record<KpiTone, string> = {
  default: 'text-slate-900',
  positive: 'text-emerald-700',
  negative: 'text-rose-700',
  warning: 'text-amber-700',
  info: 'text-indigo-700',
};

const ACCENT_CLASS: Record<KpiTone, string> = {
  default: 'from-slate-500/80',
  positive: 'from-emerald-500/90',
  negative: 'from-rose-500/90',
  warning: 'from-amber-500/90',
  info: 'from-indigo-500/90',
};

const ICON_CLASS: Record<KpiTone, string> = {
  default: 'bg-slate-100 text-slate-600',
  positive: 'bg-emerald-100 text-emerald-700',
  negative: 'bg-rose-100 text-rose-700',
  warning: 'bg-amber-100 text-amber-700',
  info: 'bg-indigo-100 text-indigo-700',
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
          'pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r to-transparent',
          ACCENT_CLASS[tone],
        )}
      />
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">{label}</p>
        {icon ? (
          <span
            aria-hidden
            className={cn('grid size-8 shrink-0 place-items-center rounded-lg', ICON_CLASS[tone])}
          >
            {icon}
          </span>
        ) : null}
      </div>
      <p className={cn('num mt-2 text-2xl font-semibold tracking-tight', TONE_CLASS[tone])}>
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs leading-relaxed text-slate-600">{hint}</p> : null}
    </div>
  );
}
