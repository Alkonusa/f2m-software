import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'violet' | 'indigo';

const TONE_CLASS: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-700 ring-amber-200',
  danger: 'bg-rose-50 text-rose-700 ring-rose-200',
  info: 'bg-sky-50 text-sky-700 ring-sky-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
  indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
};

export function Badge({
  children,
  tone = 'neutral',
  className,
  title,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset',
        TONE_CLASS[tone],
        className,
      )}
    >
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
        : role === 'LAPANGAN'
          ? 'success'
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
