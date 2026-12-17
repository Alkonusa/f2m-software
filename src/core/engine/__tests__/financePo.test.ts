import { describe, expect, it } from 'vitest';

import {
  compareFinancePoRows,
  daysBetweenDateOnly,
  summarizeFinancePo,
  summarizeFinancePoKpis,
  type FinancePoScheduleInput,
} from '../financePo';

const TODAY = '2026-06-15';

function schedule(overrides: Partial<FinancePoScheduleInput> = {}): FinancePoScheduleInput {
  return {
    paymentType: 'PELUNASAN',
    amount: '1000000',
    isPaid: false,
    dueDate: TODAY,
    ...overrides,
  };
}

describe('financePo.daysBetweenDateOnly', () => {
  it('menghitung selisih hari kalender tanpa pergeseran zona waktu', () => {
    expect(daysBetweenDateOnly('2026-06-15', '2026-06-15')).toBe(0);
    expect(daysBetweenDateOnly('2026-06-15', '2026-06-01')).toBe(-14);
    expect(daysBetweenDateOnly('2026-06-15', '2026-07-01')).toBe(16);
  });
});

describe('financePo.summarizeFinancePo', () => {
  it('menghitung sisa penuh bila belum ada pembayaran', () => {
    const result = summarizeFinancePo(
      { poValue: '1000000', isForecast: false, schedules: [schedule({ dueDate: null })] },
      TODAY,
    );

    expect(result.remainingAmount).toBe('1000000.00');
    expect(result.paidAmount).toBe('0.00');
    expect(result.status).toBe('BELUM_DIBAYAR');
    expect(result.daysUntilDue).toBeNull();
  });

  it('menandai OVERDUE bila termin belum dibayar melewati jatuh tempo', () => {
    const result = summarizeFinancePo(
      { poValue: '1000000', isForecast: false, schedules: [schedule({ dueDate: '2026-06-01' })] },
      TODAY,
    );

    expect(result.status).toBe('OVERDUE');
    expect(result.daysUntilDue).toBe(-14);
    expect(result.dueSoonOrOverdueAmount).toBe('1000000.00');
  });

  it('menandai JATUH_TEMPO bila termin jatuh tempo ≤ 14 hari', () => {
    const result = summarizeFinancePo(
      { poValue: '1000000', isForecast: false, schedules: [schedule({ dueDate: '2026-06-25' })] },
      TODAY,
    );

    expect(result.status).toBe('JATUH_TEMPO');
    expect(result.daysUntilDue).toBe(10);
  });

  it('menandai SEBAGIAN bila sudah ada pembayaran namun sisa masih ada', () => {
    const result = summarizeFinancePo(
      {
        poValue: '1000000',
        isForecast: false,
        schedules: [
          schedule({ paymentType: 'DP', amount: '200000', isPaid: true }),
          schedule({ dueDate: '2026-12-31', amount: '800000' }),
        ],
      },
      TODAY,
    );

    expect(result.paidAmount).toBe('200000.00');
    expect(result.remainingAmount).toBe('800000.00');
    expect(result.status).toBe('SEBAGIAN');
  });

  it('menandai LUNAS dan tidak menyisakan hutang negatif bila kelebihan bayar', () => {
    const result = summarizeFinancePo(
      {
        poValue: '1000000',
        isForecast: false,
        schedules: [schedule({ amount: '1100000', isPaid: true })],
      },
      TODAY,
    );

    expect(result.status).toBe('LUNAS');
    expect(result.remainingAmount).toBe('0.00');
  });

  it('selalu FORECAST untuk PO estimasi meski termin belum dibayar', () => {
    const result = summarizeFinancePo(
      { poValue: '500000', isForecast: true, schedules: [schedule({ dueDate: '2026-06-01' })] },
      TODAY,
    );

    expect(result.status).toBe('FORECAST');
  });

  it('memilih termin belum dibayar dengan jatuh tempo terdekat', () => {
    const result = summarizeFinancePo(
      {
        poValue: '1000000',
        isForecast: false,
        schedules: [
          schedule({ paymentType: 'PELUNASAN', dueDate: '2026-08-01', amount: '800000' }),
          schedule({ paymentType: 'DP', dueDate: '2026-06-20', amount: '200000' }),
        ],
      },
      TODAY,
    );

    expect(result.nextDueDate).toBe('2026-06-20');
    expect(result.nextDuePaymentType).toBe('DP');
  });
});

describe('financePo.summarizeFinancePoKpis', () => {
  it('mengagregasi nominal aktif dan mengabaikan PO forecast', () => {
    const kpis = summarizeFinancePoKpis([
      {
        isForecast: false,
        status: 'OVERDUE',
        poValue: '1000000',
        paidAmount: '200000',
        remainingAmount: '800000',
        dueSoonOrOverdueAmount: '500000',
      },
      {
        isForecast: false,
        status: 'JATUH_TEMPO',
        poValue: '500000',
        paidAmount: '0',
        remainingAmount: '500000',
        dueSoonOrOverdueAmount: '500000',
      },
      {
        isForecast: true,
        status: 'FORECAST',
        poValue: '999999',
        paidAmount: '0',
        remainingAmount: '999999',
        dueSoonOrOverdueAmount: '0',
      },
    ]);

    expect(kpis.totalActivePoValue).toBe('1500000.00');
    expect(kpis.totalPaid).toBe('200000.00');
    expect(kpis.remainingDebt).toBe('1300000.00');
    expect(kpis.dueOrOverdueAmount).toBe('1000000.00');
    expect(kpis.activePoCount).toBe(2);
    expect(kpis.overduePoCount).toBe(1);
    expect(kpis.dueSoonPoCount).toBe(1);
  });
});

describe('financePo.compareFinancePoRows', () => {
  it('mengurutkan overdue lebih dulu lalu jatuh tempo terdekat', () => {
    const rows = [
      { status: 'LUNAS' as const, nextDueDate: null },
      { status: 'JATUH_TEMPO' as const, nextDueDate: '2026-06-20' },
      { status: 'OVERDUE' as const, nextDueDate: '2026-06-30' },
      { status: 'JATUH_TEMPO' as const, nextDueDate: '2026-06-18' },
    ];

    expect(rows.sort(compareFinancePoRows).map((row) => row.status)).toEqual([
      'OVERDUE',
      'JATUH_TEMPO',
      'JATUH_TEMPO',
      'LUNAS',
    ]);
  });
});
