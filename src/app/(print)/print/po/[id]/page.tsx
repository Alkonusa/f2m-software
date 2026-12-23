import type { Metadata } from 'next';

import { PrintPo } from '@/components/print/print-po';
import { PrintToolbar } from '@/components/print/print-toolbar';
import { Alert } from '@/components/ui/alert';
import { buildPrintFooterInfo } from '@/lib/print/format';
import { buildPoPrintModel } from '@/lib/print/po-print';
import type { PoPrintModel } from '@/lib/print/types';
import { requireAuth } from '@/server/auth';
import { getPurchasingPo } from '@/server/services';

export const metadata: Metadata = {
  title: 'Cetak Purchase Order',
};

export const instant = false;

/** Cetak PO Master Purchasing (harga, diskon, PPN, total). */
export default async function PrintPoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ auto?: string }>;
}) {
  const user = await requireAuth();
  const { id } = await params;
  const search = await searchParams;

  let model: PoPrintModel | null = null;
  let error: string | null = null;

  try {
    model = buildPoPrintModel(await getPurchasingPo(user.id, id));
  } catch (cause) {
    error = cause instanceof Error ? cause.message : 'Purchase Order tidak dapat dimuat.';
  }

  const footer = buildPrintFooterInfo(new Date(), 'po');

  return (
    <>
      <PrintToolbar
        title={model ? `Purchase Order ${model.poNumber}` : 'Cetak Purchase Order'}
        backHref="/purchasing/po"
        autoPrint={search.auto === '1' && Boolean(model)}
      />
      {error || !model ? (
        <div className="mx-auto max-w-lg p-6">
          <Alert tone="danger" title="Tidak dapat mencetak Purchase Order">
            {error ?? 'Purchase Order tidak ditemukan.'}
          </Alert>
        </div>
      ) : (
        <PrintPo model={model} footer={footer} />
      )}
    </>
  );
}
