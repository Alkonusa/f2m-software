import type { Metadata } from 'next';

import { PrintFpb } from '@/components/print/print-fpb';
import { PrintToolbar } from '@/components/print/print-toolbar';
import { Alert } from '@/components/ui/alert';
import { buildPrintFooterInfo } from '@/lib/print/format';
import { buildBudgetFpbPrintModel, buildFpbPrintModel } from '@/lib/print/fpb-print';
import type { FpbPrintModel } from '@/lib/print/types';
import { requireAuth } from '@/server/auth';
import { getBudgetFpb, getMaterialRequest } from '@/server/services';

export const metadata: Metadata = {
  title: 'Cetak FPB',
};

export const instant = false;

/**
 * Cetak FPB utama (`?source=material`, default) atau FPB Addendum/Overbudget
 * (`?source=budget`). Otorisasi tetap dijalankan service masing-masing.
 */
export default async function PrintFpbPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ source?: string; auto?: string }>;
}) {
  const user = await requireAuth();
  const { id } = await params;
  const search = await searchParams;
  const isBudget = search.source === 'budget';

  let model: FpbPrintModel | null = null;
  let error: string | null = null;

  try {
    model = isBudget
      ? buildBudgetFpbPrintModel(await getBudgetFpb(user.id, id))
      : buildFpbPrintModel(await getMaterialRequest(user.id, id));
  } catch (cause) {
    error = cause instanceof Error ? cause.message : 'Dokumen FPB tidak dapat dimuat.';
  }

  const footer = buildPrintFooterInfo(new Date(), 'fpb');

  return (
    <>
      <PrintToolbar
        title={model ? `FPB ${model.formNumber || model.requestNumber}` : 'Cetak FPB'}
        backHref={isBudget ? '/operasional/fpb/addendum' : '/operasional/fpb'}
        autoPrint={search.auto === '1' && Boolean(model)}
      />
      {error || !model ? (
        <div className="mx-auto max-w-lg p-6">
          <Alert tone="danger" title="Tidak dapat mencetak FPB">
            {error ?? 'Data FPB tidak ditemukan.'}
          </Alert>
        </div>
      ) : (
        <PrintFpb model={model} footer={footer} />
      )}
    </>
  );
}
