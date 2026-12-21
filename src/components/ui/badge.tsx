import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';
import { PROJECT_STATUS_CLASS, PROJECT_STATUS_LABELS } from '@/lib/roles';

type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'violet' | 'indigo';

const TONE_CLASS: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-slate-800 ring-slate-300',
  success: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
  warning: 'bg-amber-100 text-amber-900 ring-amber-300',
  danger: 'bg-rose-100 text-rose-800 ring-rose-300',
  info: 'bg-sky-100 text-sky-800 ring-sky-300',
  violet: 'bg-violet-100 text-violet-800 ring-violet-300',
  indigo: 'bg-indigo-100 text-indigo-800 ring-indigo-300',
};

const DOT_CLASS: Record<BadgeTone, string> = {
  neutral: 'bg-slate-500',
  success: 'bg-emerald-600',
  warning: 'bg-amber-600',
  danger: 'bg-rose-600',
  info: 'bg-sky-600',
  violet: 'bg-violet-600',
  indigo: 'bg-indigo-600',
};

export function Badge({
  children,
  tone = 'neutral',
  className,
  title,
  dot = false,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
  title?: string;
  dot?: boolean;
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset',
        TONE_CLASS[tone],
        className,
      )}
    >
      {dot ? <span aria-hidden className={cn('size-1.5 rounded-full', DOT_CLASS[tone])} /> : null}
      {children}
    </span>
  );
}

/** Badge role dengan warna konsisten di seluruh aplikasi. */
export function RoleBadge({
  role,
  className,
  title,
}: {
  role: string;
  className?: string;
  title?: string;
}) {
  const tone: BadgeTone =
    role === 'ADMIN'
      ? 'indigo'
      : role === 'DIREKSI'
        ? 'warning'
        : role === 'ESTIMATOR'
          ? 'info'
          : role === 'PIC_PROYEK'
            ? 'success'
            : role === 'QS'
              ? 'violet'
              : role === 'PM_PROYEK'
                ? 'info'
                : role === 'PURCHASING'
                  ? 'info'
                  : role === 'KEUANGAN'
                    ? 'violet'
                    : 'neutral';

  return (
    <Badge tone={tone} className={className} title={title}>
      {role}
    </Badge>
  );
}

/**
 * Status pengadaan yang konsisten di Schedule MOS dan Matriks Cash Flow:
 * FORECAST (estimasi), PO RESMI (bernomor), dan SPLIT PO (satu anggaran
 * dipecah menjadi beberapa PO).
 */
export function PoStatusBadge({
  isForecast,
  split,
  className,
}: {
  isForecast: boolean;
  split?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-1', className)}>
      <Badge tone={isForecast ? 'info' : 'success'} dot>
        {isForecast ? 'FORECAST' : 'PO RESMI'}
      </Badge>
      {split ? <Badge tone="violet">SPLIT PO</Badge> : null}
    </span>
  );
}

/** Badge status proyek dengan warna dan label yang konsisten. */
export function ProjectStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset',
        PROJECT_STATUS_CLASS[status] ?? PROJECT_STATUS_CLASS.PERENCANAAN,
        className,
      )}
    >
      {PROJECT_STATUS_LABELS[status] ?? status}
    </span>
  );
}
