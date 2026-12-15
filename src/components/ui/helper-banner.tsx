import { Lightbulb } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

/**
 * Panduan langkah singkat di atas konten tab/halaman. Ditulis dengan kalimat
 * pendek dan bernomor agar mudah diikuti pengguna yang tidak terbiasa dengan
 * antarmuka tabel padat.
 */
export function HelperBanner({
  title,
  description,
  steps,
  action,
  tone = 'brand',
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  steps?: string[];
  action?: ReactNode;
  tone?: 'brand' | 'neutral';
  className?: string;
}) {
  return (
    <section
      aria-label={typeof title === 'string' ? title : 'Panduan langkah'}
      className={cn(
        'rounded-xl border px-4 py-3 shadow-sm',
        tone === 'brand'
          ? 'border-indigo-200 bg-gradient-to-r from-indigo-50 to-white'
          : 'border-slate-200 bg-slate-50',
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span
            aria-hidden
            className={cn(
              'mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg',
              tone === 'brand' ? 'bg-indigo-600 text-white' : 'bg-slate-700 text-white',
            )}
          >
            <Lightbulb className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900">{title}</p>
            {description ? (
              <p className="mt-0.5 text-sm leading-relaxed text-slate-700">{description}</p>
            ) : null}
            {steps && steps.length > 0 ? (
              <ol className="mt-2 grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
                {steps.map((step, index) => (
                  <li key={step} className="flex items-start gap-2 text-sm text-slate-800">
                    <span
                      aria-hidden
                      className={cn(
                        'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold',
                        tone === 'brand'
                          ? 'bg-indigo-100 text-indigo-800 ring-1 ring-indigo-300'
                          : 'bg-slate-200 text-slate-800 ring-1 ring-slate-300',
                      )}
                    >
                      {index + 1}
                    </span>
                    <span className="leading-snug">{step}</span>
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </section>
  );
}
