import { printDate, printQty } from './format';
import type { PrintSignature, TtmPrintLine, TtmPrintModel } from './types';

/** Subset DTO `MaterialReceiptDTO` yang dibutuhkan formulir TTM. */
export interface TtmPrintSource {
  receiptNumber: string;
  formNumber: string | null;
  receivedDate: string;
  notes: string | null;
  project: { code: string; name: string };
  poNumber: string;
  supplierName: string;
  receivedBy: { name: string };
  items: Array<{
    materialName: string;
    specification: string | null;
    qtyReceived: string;
    uom: string;
  }>;
}

/** Baris material TTM per halaman cetak. */
export const TTM_LINES_PER_PAGE = 12;

function toLines(items: TtmPrintSource['items']): TtmPrintLine[] {
  return items.map((item, index) => ({
    no: index + 1,
    description: [item.materialName, item.specification].filter(Boolean).join(' - '),
    qty: printQty(item.qtyReceived),
    uom: item.uom,
    note: '',
  }));
}

function toSignatures(source: TtmPrintSource): PrintSignature[] {
  return [
    { label: 'Logistik', name: source.receivedBy.name },
    { label: 'SM / PM', name: null },
    { label: 'Pengirim', name: null },
    { label: 'Penerima', name: null },
  ];
}

/**
 * Nomor sistem yang dicetak di kanan nomor formulir. Formulir kertas memakai
 * nomor manual di kiri, sedangkan nomor internal (segmen urut) tampil di kanan.
 */
function systemNumberOf(receiptNumber: string): string {
  return receiptNumber.split('/')[0] ?? receiptNumber;
}

/** Membangun model cetak TTM dari DTO penerimaan material. */
export function buildTtmPrintModel(source: TtmPrintSource): TtmPrintModel {
  return {
    formNumber: source.formNumber ?? '',
    systemNumber: systemNumberOf(source.receiptNumber),
    date: printDate(source.receivedDate, 'ttm'),
    projectCode: source.project.code,
    projectName: source.project.name,
    supplierName: source.supplierName,
    poNumber: source.poNumber,
    items: toLines(source.items),
    note: source.notes ?? '',
    signatures: toSignatures(source),
    linesPerPage: TTM_LINES_PER_PAGE,
  };
}
