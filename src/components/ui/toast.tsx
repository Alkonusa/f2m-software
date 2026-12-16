'use client';

import { CircleCheck, CircleX, Info, TriangleAlert, X, type LucideIcon } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { cn } from '@/lib/cn';

export type ToastTone = 'success' | 'danger' | 'warning' | 'info';

export interface ToastOptions {
  title?: string;
  durationMs?: number;
}

export interface ToastMessage {
  id: string;
  tone: ToastTone;
  message: string;
  title?: string;
}

export interface ToastContextValue {
  toast: (tone: ToastTone, message: string, options?: ToastOptions) => string;
  notify: (tone: ToastTone, message: string, options?: ToastOptions) => string;
  dismiss: (id: string) => void;
}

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

const DEFAULT_DURATION_MS: Record<ToastTone, number> = {
  success: 5000,
  danger: 8000,
  warning: 7000,
  info: 5000,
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
      className={cn(
        'toast-enter pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl border px-4 py-3 shadow-xl',
        TONE_CLASS[tone],
      )}
      role={tone === 'danger' ? 'alert' : 'status'}
      aria-live={tone === 'danger' ? 'assertive' : 'polite'}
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
  );
}

const NOOP_TOAST = (): string => '';

const FALLBACK_CONTEXT: ToastContextValue = {
  toast: NOOP_TOAST,
  notify: NOOP_TOAST,
  dismiss: () => undefined,
};

const ToastContext = createContext<ToastContextValue | null>(null);

/** Provider notifikasi global yang dipasang sekali di root layout. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const counter = useRef(0);

  const dismiss = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (tone: ToastTone, message: string, options?: ToastOptions): string => {
      counter.current += 1;
      const id = `toast-${counter.current}`;
      const item: ToastMessage = {
        id,
        tone,
        message,
        ...(options?.title ? { title: options.title } : {}),
      };

      setToasts((current) => [...current, item]);

      const duration = options?.durationMs ?? DEFAULT_DURATION_MS[tone];
      const timer = setTimeout(() => {
        timers.current.delete(id);
        setToasts((current) => current.filter((entry) => entry.id !== id));
      }, duration);
      timers.current.set(id, timer);

      return id;
    },
    [],
  );

  useEffect(() => {
    const activeTimers = timers.current;
    return () => {
      activeTimers.forEach((timer) => clearTimeout(timer));
      activeTimers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({ toast, notify: toast, dismiss }),
    [toast, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-label="Notifikasi aplikasi"
        className="pointer-events-none fixed inset-x-3 bottom-3 z-[70] flex flex-col items-center gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:items-end"
      >
        {toasts.map((item) => (
          <Toast
            key={item.id}
            tone={item.tone}
            message={item.message}
            title={item.title}
            onClose={() => dismiss(item.id)}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/**
 * Mengakses notifikasi global. Bila komponen dirender di luar provider
 * (misalnya unit test terisolasi), fallback no-op dipakai agar tidak error.
 */
export function useToast(): ToastContextValue {
  return useContext(ToastContext) ?? FALLBACK_CONTEXT;
}
