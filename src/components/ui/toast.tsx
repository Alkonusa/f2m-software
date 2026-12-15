'use client';

import { CircleCheck, CircleX, Info, TriangleAlert, X, type LucideIcon } from 'lucide-react';

import { cn } from '@/lib/cn';

export type ToastTone = 'success' | 'danger' | 'warning' | 'info';

const TONE_CLASS: Record<ToastTone, string> = {
  success: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  danger: 'border-rose-300 bg-rose-50 text-rose-900',
  warning: 'border-amber-300 bg-amber-50 text-amber-900',
  info: 'border-sky-300 bg-sky-50 text-sky-900',
};

const ICON_WRAP_CLASS: Record<ToastTone, string> = {
  success: 'bg-emerald-600 text-white',
  danger: 'bg-rose-600 text-white',
  warning: 'bg-amber-500 text-white',
  info: 'bg-sky-600 text-white',
};

const ICONS: Record<ToastTone, LucideIcon> = {
  success: CircleCheck,
  danger: CircleX,
  warning: TriangleAlert,
  info: Info,
};

const TITLES: Record<ToastTone, string> = {
  success: 'Berhasil',
  danger: 'Gagal',
  warning: 'Perhatian',
  info: 'Informasi',
};

/**
 * Notifikasi mengambang untuk memberi umpan balik instan setelah aksi
 * simpan/reset/tandai lunas. `role="alert"` dipakai untuk pesan gagal agar
 * langsung dibacakan pembaca layar.
 */
export function Toast({
  tone,
  message,
  title,
  onClose,
}: {
  tone: ToastTone;
  message: string;
  title?: string;
  onClose: () => void;
}) {
  const Icon = ICONS[tone];

  return (
    <div
      className="pointer-events-none fixed inset-x-3 bottom-3 z-[70] flex justify-center sm:inset-x-auto sm:right-5 sm:bottom-5 sm:justify-end"
      role={tone === 'danger' ? 'alert' : 'status'}
      aria-live={tone === 'danger' ? 'assertive' : 'polite'}
    >
      <div
        className={cn(
          'toast-enter pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl border px-4 py-3 shadow-xl',
          TONE_CLASS[tone],
        )}
      >
        <span
          aria-hidden
          className={cn('mt-0.5 grid size-7 shrink-0 place-items-center rounded-full', ICON_WRAP_CLASS[tone])}
        >
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">{title ?? TITLES[tone]}</p>
          <p className="mt-0.5 text-sm leading-relaxed">{message}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-white/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500"
        >
          <X aria-hidden className="size-3.5" />
          Tutup
        </button>
      </div>
    </div>
  );
}
