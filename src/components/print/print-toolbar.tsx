'use client';

import { useEffect } from 'react';

import { ArrowLeft, Printer } from 'lucide-react';

import { Button } from '@/components/ui/button';

/**
 * Toolbar layar cetak: tidak ikut tercetak (`@media print` menyembunyikannya).
 * Bila `autoPrint`, dialog cetak browser dibuka otomatis sekali setelah render.
 */
export function PrintToolbar({
  title,
  backHref,
  autoPrint = false,
}: {
  title: string;
  backHref?: string;
  autoPrint?: boolean;
}) {
  useEffect(() => {
    if (!autoPrint) {
      return;
    }

    const timer = window.setTimeout(() => window.print(), 500);

    return () => window.clearTimeout(timer);
  }, [autoPrint]);

  return (
    <div className="print-toolbar">
      <div className="flex items-center gap-3">
        {backHref ? (
          <a
            href={backHref}
            className="inline-flex items-center gap-1 text-sm text-slate-200 hover:text-white"
          >
            <ArrowLeft aria-hidden className="size-4" />
            Kembali
          </a>
        ) : null}
        <span className="print-toolbar-title">{title}</span>
      </div>
      <div className="print-toolbar-actions">
        <Button
          type="button"
          variant="outline"
          size="sm"
          leadingIcon={<Printer aria-hidden className="size-4" />}
          onClick={() => window.print()}
        >
          Cetak / Simpan PDF
        </Button>
      </div>
    </div>
  );
}
