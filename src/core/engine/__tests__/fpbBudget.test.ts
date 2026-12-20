import { describe, expect, it } from 'vitest';

import {
  activeApprovalStep,
  calculateFpbBudgetLines,
  fpbApprovalChainFor,
  isFinalApproval,
  summarizeQtyByUom,
  totalOverQty,
} from '../fpbBudget';

describe('rantai approval FPB', () => {
  it('mengikuti pool budget', () => {
    expect(fpbApprovalChainFor('KONTRAK')).toEqual(['DIREKSI']);
    expect(fpbApprovalChainFor('ADDENDUM')).toEqual(['QS', 'DIREKSI']);
    expect(fpbApprovalChainFor('OVERBUDGET')).toEqual(['PIC_PROYEK', 'DIREKSI']);
  });

  it('tanpa pool tetap berakhir di Direksi', () => {
    expect(fpbApprovalChainFor(null)).toEqual(['DIREKSI']);
    expect(fpbApprovalChainFor(undefined)).toEqual(['DIREKSI']);
  });
});

describe('calculateFpbBudgetLines', () => {
  it('tidak menandai over saat qty tepat sama dengan sisa', () => {
    const [line] = calculateFpbBudgetLines([
      { key: 'a', budgetQty: '10', usedQty: '4', requestedQty: '6' },
    ]);

    expect(line.remainingQty.toString()).toBe('6');
    expect(line.overQty.toString()).toBe('0');
    expect(line.isOver).toBe(false);
  });

  it('menghitung kelebihan terhadap sisa, bukan budget penuh', () => {
    const [line] = calculateFpbBudgetLines([
      { key: 'a', budgetQty: '10', usedQty: '8', requestedQty: '5' },
    ]);

    expect(line.remainingQty.toString()).toBe('2');
    expect(line.overQty.toString()).toBe('3');
    expect(line.isOver).toBe(true);
  });

  it('menampilkan sisa negatif bila FPB aktif sudah melebihi budget', () => {
    const [line] = calculateFpbBudgetLines([
      { key: 'a', budgetQty: '10', usedQty: '12', requestedQty: '1' },
    ]);

    expect(line.remainingQty.toString()).toBe('-2');
    expect(line.overQty.toString()).toBe('3');
  });

  it('menjaga presisi desimal', () => {
    const [line] = calculateFpbBudgetLines([
      { key: 'a', budgetQty: '0.3', requestedQty: '0.1' },
    ]);

    expect(line.remainingQty.toString()).toBe('0.3');
    expect(line.overQty.toString()).toBe('0');
  });

  it('menghitung tiap baris secara independen lalu menjumlahkan over', () => {
    const lines = calculateFpbBudgetLines([
      { key: 'a', budgetQty: '10', requestedQty: '12' },
      { key: 'b', budgetQty: '5', requestedQty: '2' },
    ]);

    expect(lines.map((line) => line.overQty.toString())).toEqual(['2', '0']);
    expect(totalOverQty(lines).toString()).toBe('2');
  });

  it('memperlakukan qty negatif sebagai nol', () => {
    const [line] = calculateFpbBudgetLines([
      { key: 'a', budgetQty: '-5', requestedQty: '-2' },
    ]);

    expect(line.budgetQty.toString()).toBe('0');
    expect(line.requestedQty.toString()).toBe('0');
    expect(line.overQty.toString()).toBe('0');
  });
});

describe('summarizeQtyByUom', () => {
  it('menggabungkan UOM yang sama dan memisahkan yang berbeda', () => {
    const rows = summarizeQtyByUom([
      { uom: 'sak', qty: '10' },
      { uom: 'SAK', qty: '5' },
      { uom: 'm3', qty: '2.5' },
      { uom: 'unit', qty: '0' },
    ]);

    expect(rows.map((row) => `${row.uom}:${row.qty.toString()}`)).toEqual([
      'M3:2.5',
      'SAK:15',
    ]);
  });

  it('menjaga presisi penjumlahan desimal', () => {
    const [row] = summarizeQtyByUom([
      { uom: 'm3', qty: '0.1' },
      { uom: 'm3', qty: '0.2' },
    ]);

    expect(row.qty.toString()).toBe('0.3');
  });

  it('memberi label untuk UOM kosong', () => {
    const [row] = summarizeQtyByUom([{ uom: '  ', qty: '1' }]);

    expect(row.uom).toBe('TANPA-UOM');
  });
});

describe('tahap approval', () => {
  it('memilih tahap aktif pertama', () => {
    const steps = [
      { id: 1, status: 'DISETUJUI' as const },
      { id: 2, status: 'MENUNGGU' as const },
      { id: 3, status: 'MENUNGGU' as const },
    ];

    expect(activeApprovalStep(steps)?.id).toBe(2);
    expect(isFinalApproval(steps)).toBe(false);
  });

  it('final hanya jika semua tahap disetujui', () => {
    expect(isFinalApproval([{ status: 'DISETUJUI' }, { status: 'DISETUJUI' }])).toBe(true);
    expect(isFinalApproval([{ status: 'DISETUJUI' }, { status: 'DITOLAK' }])).toBe(false);
    expect(isFinalApproval([])).toBe(false);
  });
});
