import Decimal from 'decimal.js';

import {
  OPERATIONAL_BRANCH_CODE,
  formatDocumentPeriod,
  normalizeDocumentSegment,
} from './operational';

/**
 * Engine murni Logistik Lapangan (TTM, Gudang Proyek, FPMP).
 *
 * Semua qty memakai `decimal.js`. Modul ini bebas I/O, React, Next, dan Prisma.
 */

export type DecimalInput = Decimal.Value;

/** Satu baris PO beserta qty yang sudah pernah diterima lewat TTM. */
export interface ReceiptLineQty {
  purchaseOrderLineId: string;
  orderedQty: DecimalInput;
  receivedQty: DecimalInput;
}

/** Menjumlahkan qty yang sudah diterima per baris PO. */
export function receivedQtyByLine(
  items: ReadonlyArray<{ purchaseOrderLineId: string; qtyReceived: DecimalInput }>,
): Map<string, Decimal> {
  const totals = new Map<string, Decimal>();

  for (const item of items) {
    const previous = totals.get(item.purchaseOrderLineId) ?? new Decimal(0);
    totals.set(item.purchaseOrderLineId, previous.plus(item.qtyReceived));
  }

  return totals;
}

/** Sisa qty PO yang masih boleh diterima: `max(ordered - received, 0)`. */
export function remainingPoQty(orderedQty: DecimalInput, receivedQty: DecimalInput): Decimal {
  const remaining = new Decimal(orderedQty).minus(receivedQty);
  return remaining.gt(0) ? remaining : new Decimal(0);
}

/**
 * Memastikan qty TTM tidak melebihi sisa PO.
 * Mengembalikan sisa setelah penerimaan ini, atau melempar `RangeError`.
 */
export function assertReceiptQtyWithinOrder(
  orderedQty: DecimalInput,
  receivedQty: DecimalInput,
  incomingQty: DecimalInput,
  lineLabel = 'baris PO',
): Decimal {
  const ordered = new Decimal(orderedQty);
  const alreadyReceived = new Decimal(receivedQty);
  const incoming = new Decimal(incomingQty);

  if (!incoming.isFinite() || incoming.lte(0)) {
    throw new RangeError(`Qty TTM untuk ${lineLabel} harus lebih dari 0.`);
  }

  const remaining = remainingPoQty(ordered, alreadyReceived);

  if (incoming.gt(remaining)) {
    throw new RangeError(
      `Qty TTM untuk ${lineLabel} melebihi sisa PO (sisa ${remaining.toString()} dari ${ordered.toString()}).`,
    );
  }

  return remaining.minus(incoming);
}

/** Saldo stok setelah mutasi; stok tidak boleh minus. */
export function nextStockQty(currentQty: DecimalInput, deltaQty: DecimalInput): Decimal {
  const next = new Decimal(currentQty).plus(deltaQty);

  if (next.lt(0)) {
    throw new RangeError(
      `Stok tidak mencukupi: tersedia ${new Decimal(currentQty).toString()}, diminta ${new Decimal(deltaQty).abs().toString()}.`,
    );
  }

  return next;
}

/** Menjumlahkan qty (mis. total material TTM/FPMP per UOM). */
export function sumQty(values: ReadonlyArray<DecimalInput>): Decimal {
  return values.reduce<Decimal>((total, value) => total.plus(value), new Decimal(0));
}

export interface FieldDocumentNumberInput {
  /** Nomor urut global per jenis dokumen dan proyek, dimulai dari 1. */
  sequence: number;
  /** Prefix dokumen: `TTM` atau `FPMP`. */
  prefix: string;
  /** Kode proyek. */
  subjectCode: string;
  periodYear: number;
  periodMonth: number;
}

/**
 * Nomor dokumen lapangan: `{urut 4 digit}/{prefix}/{kode proyek}/ATI-SBY/{MM-yy}`.
 * Contoh: `0007/TTM/PRJ-01/ATI-SBY/12-26`.
 */
export function buildFieldDocumentNumber(input: FieldDocumentNumberInput): string {
  if (!Number.isInteger(input.sequence) || input.sequence < 1) {
    throw new RangeError('Nomor urut dokumen harus bilangan bulat positif.');
  }

  return [
    String(input.sequence).padStart(4, '0'),
    normalizeDocumentSegment(input.prefix),
    normalizeDocumentSegment(input.subjectCode),
    OPERATIONAL_BRANCH_CODE,
    formatDocumentPeriod(input.periodYear, input.periodMonth),
  ].join('/');
}
