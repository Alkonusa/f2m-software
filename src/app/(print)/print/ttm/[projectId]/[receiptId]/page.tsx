import type { Metadata } from 'next';

import { PrintToolbar } from '@/components/print/print-toolbar';
import { PrintTtm } from '@/components/print/print-ttm';
import { Alert } from '@/components/ui/alert';
import { buildPrintFooterInfo } from '@/lib/print/format';
import { buildTtmPrintModel } from '@/lib/print/ttm-print';
import type { TtmPrintModel } from '@/lib/print/types';
import { requireAuth } from '@/server/auth';
import { getMaterialReceipt } from '@/server/services';

export const metadata: Metadata = {
  title: 'Cetak Tanda Terima Material',
};

export const instant = false;

/** Cetak TTM berdasarkan proyek & id penerimaan material. */
export default async function PrintTtmPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string; receiptId: string }>;
  searchParams: Promise<{ auto?: string }>;
}) {
  const user = await requireAuth();
  const { projectId, receiptId } = await params;
  const search = await searchParams;

  let model: TtmPrintModel | null = null;
  let error: string | null = null;

  try {
    model = buildTtmPrintModel(await getMaterialReceipt(user.id, projectId, receiptId));
  } catch (cause) {
    error = cause instanceof Error ? cause.message : 'TTM tidak dapat dimuat.';
  }

  const footer = buildPrintFooterInfo(new Date(), 'ttm');

  return (
    <>
      <PrintToolbar
        title={model ? `TTM ${model.formNumber || model.systemNumber}` : 'Cetak TTM'}
        backHref="/lapangan"
        autoPrint={search.auto === '1' && Boolean(model)}
      />
      {error || !model ? (
        <div className="mx-auto max-w-lg p-6">
          <Alert tone="danger" title="Tidak dapat mencetak TTM">
            {error ?? 'TTM tidak ditemukan.'}
          </Alert>
        </div>
      ) : (
        <PrintTtm model={model} footer={footer} />
      )}
    </>
  );
}
