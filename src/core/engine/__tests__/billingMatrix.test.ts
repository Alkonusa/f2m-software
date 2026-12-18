import { describe, expect, it } from 'vitest';

import { buildBillingMatrix } from '../billingMatrix';

const MONTHS = [
  { periodYear: 2026, periodMonth: 1 },
  { periodYear: 2026, periodMonth: 2 },
  { periodYear: 2026, periodMonth: 3 },
];

describe('billingMatrix.buildBillingMatrix', () => {
  it('memetakan 6 baris dan menghitung kumulatif Unbilled/Outstanding', () => {
    const points = buildBillingMatrix({
      months: MONTHS,
      contracts: [
        {
          months: [
            {
              periodYear: 2026,
              periodMonth: 1,
              totalCashIn: '1000000.00',
              realizedCashIn: '400000.00',
            },
            {
              periodYear: 2026,
              periodMonth: 2,
              totalCashIn: '500000.00',
              realizedCashIn: '300000.00',
            },
            {
              periodYear: 2026,
              periodMonth: 3,
              totalCashIn: '250000.00',
              realizedCashIn: '100000.00',
            },
          ],
        },
      ],
      billingEntries: [
        { periodYear: 2026, periodMonth: 1, submittedAmount: '250000.00', paidAmount: '100000.00' },
        { periodYear: 2026, periodMonth: 2, submittedAmount: '200000.00', paidAmount: '150000.00' },
      ],
    });

    expect(points).toEqual([
      {
        periodYear: 2026,
        periodMonth: 1,
        rencanaTagihan: 1_000_000,
        siapTagih: 400_000,
        diajukan: 250_000,
        cair: 100_000,
        unbilledWork: 150_000,
        outstandingTagihan: 150_000,
      },
      {
        periodYear: 2026,
        periodMonth: 2,
        rencanaTagihan: 500_000,
        siapTagih: 300_000,
        diajukan: 200_000,
        cair: 150_000,
        unbilledWork: 250_000,
        outstandingTagihan: 200_000,
      },
      {
        periodYear: 2026,
        periodMonth: 3,
        rencanaTagihan: 250_000,
        siapTagih: 100_000,
        diajukan: 0,
        cair: 0,
        unbilledWork: 350_000,
        outstandingTagihan: 200_000,
      },
    ]);
  });

  it('memakai total bulanan saat kontrak tidak tersedia (snapshot lama)', () => {
    const [point] = buildBillingMatrix({
      months: [
        {
          periodYear: 2026,
          periodMonth: 1,
          totalCashIn: '300000.00',
        },
      ],
      contracts: undefined,
    });

    expect(point).toEqual({
      periodYear: 2026,
      periodMonth: 1,
      rencanaTagihan: 300_000,
      siapTagih: 0,
      diajukan: 0,
      cair: 0,
      unbilledWork: 0,
      outstandingTagihan: 0,
    });
  });

  it('membiarkan Outstanding negatif bila pembayaran melebihi pengajuan (tanpa clamp)', () => {
    const [point] = buildBillingMatrix({
      months: [{ periodYear: 2026, periodMonth: 1 }],
      billingEntries: [
        { periodYear: 2026, periodMonth: 1, submittedAmount: '100000.00', paidAmount: '250000.00' },
      ],
    });

    expect(point.diajukan).toBe(100_000);
    expect(point.cair).toBe(250_000);
    expect(point.outstandingTagihan).toBe(-150_000);
  });

  it('menghasilkan 0 finite untuk nominal/periode tidak valid', () => {
    const points = buildBillingMatrix({
      months: [
        { periodYear: 2026, periodMonth: 1 },
        { periodYear: Number.NaN, periodMonth: 2 },
      ],
      contracts: [
        {
          months: [
            {
              periodYear: 2026,
              periodMonth: 1,
              totalCashIn: 'bukan-angka',
              realizedCashIn: 'Infinity',
            },
          ],
        },
      ],
      billingEntries: [
        { periodYear: 2026, periodMonth: 1, submittedAmount: 'NaN', paidAmount: 'x' },
        { periodYear: undefined as unknown as number, periodMonth: 1, submittedAmount: '999999.00' },
      ],
    });

    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({
      periodYear: 2026,
      periodMonth: 1,
      rencanaTagihan: 0,
      siapTagih: 0,
      diajukan: 0,
      cair: 0,
      unbilledWork: 0,
      outstandingTagihan: 0,
    });

    for (const value of Object.values(points[0])) {
      if (typeof value === 'number') {
        expect(Number.isFinite(value)).toBe(true);
      }
    }
  });

  it('mengembalikan array kosong bila tidak ada kolom periode', () => {
    expect(buildBillingMatrix({})).toEqual([]);
    expect(buildBillingMatrix({ months: [] })).toEqual([]);
  });
});
