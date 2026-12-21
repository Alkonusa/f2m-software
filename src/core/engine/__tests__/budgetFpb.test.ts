import { describe, expect, it } from 'vitest';

import { buildBudgetFpbNumber, summarizeBudgetFpbMaterials } from '../budgetFpb';

describe('buildBudgetFpbNumber', () => {
  it('memakai segmen KT untuk addendum dan OVER untuk overbudget', () => {
    expect(
      buildBudgetFpbNumber({
        sequence: 1,
        kind: 'ADDENDUM',
        subjectCode: 'MTM',
        periodYear: 2026,
        periodMonth: 12,
      }),
    ).toBe('0001/FPB-P/KT/MTM/ATI-SBY/12-26');

    expect(
      buildBudgetFpbNumber({
        sequence: 2,
        kind: 'OVERBUDGET',
        subjectCode: 'MTM',
        periodYear: 2026,
        periodMonth: 12,
      }),
    ).toBe('0002/FPB-P/OVER/MTM/ATI-SBY/12-26');
  });

  it('menormalisasi kode proyek dan mem-padding urutan', () => {
    expect(
      buildBudgetFpbNumber({
        sequence: 7,
        kind: 'ADDENDUM',
        subjectCode: 'gedung timur',
        periodYear: 2026,
        periodMonth: 1,
      }),
    ).toBe('0007/FPB-P/KT/GEDUNG-TIMUR/ATI-SBY/01-26');
  });

  it('menolak urutan di bawah 1', () => {
    expect(() =>
      buildBudgetFpbNumber({
        sequence: 0,
        kind: 'ADDENDUM',
        subjectCode: 'MTM',
        periodYear: 2026,
        periodMonth: 12,
      }),
    ).toThrow(RangeError);
  });
});

describe('summarizeBudgetFpbMaterials', () => {
  it('menjumlahkan qty material yang sama dari beberapa FPB', () => {
    const rows = summarizeBudgetFpbMaterials([
      {
        budgetFpbId: 'fpb-1',
        requestNumber: '0001/FPB-P/KT/MTM/ATI-SBY/12-26',
        materialMasterId: 'mat-1',
        materialCode: 'MAT-0001',
        materialName: 'Semen',
        uom: 'sak',
        qtyRequested: '5',
      },
      {
        budgetFpbId: 'fpb-2',
        requestNumber: '0002/FPB-P/KT/MTM/ATI-SBY/12-26',
        materialMasterId: 'mat-1',
        materialCode: 'MAT-0001',
        materialName: 'Semen',
        uom: 'sak',
        qtyRequested: '3',
      },
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].totalQty.toString()).toBe('8');
    expect(rows[0].fpbCount).toBe(2);
    expect(rows[0].requestNumbers).toEqual([
      '0001/FPB-P/KT/MTM/ATI-SBY/12-26',
      '0002/FPB-P/KT/MTM/ATI-SBY/12-26',
    ]);
  });

  it('memisahkan baris per UOM dan memakai nama bila tanpa master id', () => {
    const rows = summarizeBudgetFpbMaterials([
      {
        budgetFpbId: 'fpb-1',
        requestNumber: '0001/FPB-P/KT/MTM/ATI-SBY/12-26',
        materialMasterId: 'mat-1',
        materialCode: 'MAT-0001',
        materialName: 'Semen',
        uom: 'sak',
        qtyRequested: '1.5',
      },
      {
        budgetFpbId: 'fpb-1',
        requestNumber: '0001/FPB-P/KT/MTM/ATI-SBY/12-26',
        materialMasterId: 'mat-1',
        materialCode: 'MAT-0001',
        materialName: 'Semen',
        uom: 'kg',
        qtyRequested: '10',
      },
      {
        budgetFpbId: 'fpb-2',
        requestNumber: '0002/FPB-P/OVER/MTM/ATI-SBY/12-26',
        materialMasterId: null,
        materialCode: 'LOCAL',
        materialName: 'Pipa',
        uom: 'batang',
        qtyRequested: '2',
      },
    ]);

    expect(rows).toHaveLength(3);
    expect(rows.map((row) => `${row.materialCode}:${row.uom}:${row.totalQty.toString()}`)).toEqual([
      'LOCAL:batang:2',
      'MAT-0001:kg:10',
      'MAT-0001:sak:1.5',
    ]);
  });
});
