import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';

import {
  assertReceiptQtyWithinOrder,
  buildFieldDocumentNumber,
  nextStockQty,
  receivedQtyByLine,
  remainingPoQty,
  sumQty,
} from '../fieldLogistics';

describe('fieldLogistics engine', () => {
  it('menjumlahkan qty diterima per baris PO', () => {
    const totals = receivedQtyByLine([
      { purchaseOrderLineId: 'a', qtyReceived: '2.5' },
      { purchaseOrderLineId: 'b', qtyReceived: '1' },
      { purchaseOrderLineId: 'a', qtyReceived: '0.5' },
    ]);

    expect(totals.get('a')?.toString()).toBe('3');
    expect(totals.get('b')?.toString()).toBe('1');
  });

  it('menghitung sisa PO tanpa nilai negatif', () => {
    expect(remainingPoQty('10', '4').toString()).toBe('6');
    expect(remainingPoQty('10', '12').toString()).toBe('0');
    expect(remainingPoQty('10', '10').toString()).toBe('0');
  });

  it('menolak TTM yang melebihi sisa PO', () => {
    expect(() => assertReceiptQtyWithinOrder('10', '7', '4')).toThrow(RangeError);
    expect(assertReceiptQtyWithinOrder('10', '7', '3').toString()).toBe('0');
    expect(assertReceiptQtyWithinOrder('10', '0', '4').toString()).toBe('6');
  });

  it('menolak qty TTM nol atau negatif', () => {
    expect(() => assertReceiptQtyWithinOrder('10', '0', '0')).toThrow(RangeError);
    expect(() => assertReceiptQtyWithinOrder('10', '0', '-1')).toThrow(RangeError);
  });

  it('menjaga stok tidak minus', () => {
    expect(nextStockQty('5', '-2').toString()).toBe('3');
    expect(() => nextStockQty('1', '-2')).toThrow(RangeError);
  });

  it('menjumlahkan qty memakai Decimal', () => {
    expect(sumQty(['0.1', '0.2']).toString()).toBe('0.3');
  });

  it('membangun nomor dokumen lapangan', () => {
    expect(
      buildFieldDocumentNumber({
        sequence: 7,
        prefix: 'TTM',
        subjectCode: 'PRJ-01',
        periodYear: 2026,
        periodMonth: 12,
      }),
    ).toBe('0007/TTM/PRJ-01/ATI-SBY/12-26');

    expect(
      buildFieldDocumentNumber({
        sequence: 12,
        prefix: 'fpmp',
        subjectCode: 'prj 02',
        periodYear: 2026,
        periodMonth: 1,
      }),
    ).toBe('0012/FPMP/PRJ-02/ATI-SBY/01-26');
  });

  it('menolak nomor urut tidak valid', () => {
    expect(() =>
      buildFieldDocumentNumber({
        sequence: 0,
        prefix: 'TTM',
        subjectCode: 'PRJ',
        periodYear: 2026,
        periodMonth: 1,
      }),
    ).toThrow(RangeError);
  });

  it('memakai Decimal dari input number tanpa kehilangan presisi umum', () => {
    expect(new Decimal(0.1).plus(0.2).toString()).toBe('0.3');
  });
});
