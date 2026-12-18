// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { RealizationMatrix } from '../realization-matrix';
import { makeCashFlow } from '@/test/fixtures';
import { formatCurrency } from '@/lib/format';

function makeRealizationCashFlow() {
  const flow = makeCashFlow();

  flow.contracts[0].months[0].realizedCashIn = '1000000.00';
  flow.items[0].periods = [
    {
      scheduleId: 'term-1',
      paymentType: 'DP',
      termId: 'term-1',
      label: 'DP',
      termStatus: 'LUNAS',
      dueDate: '2026-01-31',
      periodYear: 2026,
      periodMonth: 1,
      amount: '400000.00',
      isPaid: true,
      paidAt: '2026-01-31T00:00:00.000Z',
      isLocked: false,
      isClosedPeriod: false,
    },
    {
      scheduleId: 'term-2',
      paymentType: 'PELUNASAN',
      termId: 'term-2',
      label: 'Pelunasan',
      termStatus: 'BELUM_BAYAR',
      dueDate: '2026-02-20',
      periodYear: 2026,
      periodMonth: 2,
      amount: '900000.00',
      // Status termin harus menang atas isPaid yang menyesatkan.
      isPaid: true,
      paidAt: null,
      isLocked: false,
      isClosedPeriod: false,
    },
    {
      scheduleId: 'legacy-paid',
      paymentType: 'PELUNASAN',
      termId: null,
      label: null,
      termStatus: null,
      dueDate: '2026-03-10',
      periodYear: 2026,
      periodMonth: 3,
      amount: '100000.00',
      isPaid: true,
      paidAt: '2026-03-10T00:00:00.000Z',
      isLocked: false,
      isClosedPeriod: false,
    },
    {
      scheduleId: 'legacy-unpaid',
      paymentType: 'DP',
      termId: null,
      label: null,
      termStatus: null,
      dueDate: '2026-03-20',
      periodYear: 2026,
      periodMonth: 3,
      amount: '50000.00',
      isPaid: false,
      paidAt: null,
      isLocked: false,
      isClosedPeriod: false,
    },
  ];

  return flow;
}

function normalizedText(node: HTMLElement | null): string {
  return (node?.textContent ?? '').replace(/\u00a0/g, ' ');
}

function money(value: string): string {
  return formatCurrency(value).replace(/\u00a0/g, ' ');
}

describe('RealizationMatrix', () => {
  it('menampilkan Cash In realisasi, Cash Out LUNAS/legacy lunas, dan nett per periode', () => {
    render(<RealizationMatrix cashFlow={makeRealizationCashFlow()} />);

    expect(
      screen.getByText(/Matriks Cash Flow Bulanan \(Realisasi\)/),
    ).toBeInTheDocument();
    expect(screen.getByText('Total Cash In Realisasi')).toBeInTheDocument();
    expect(screen.getByText('Total Cash Out Realisasi')).toBeInTheDocument();
    expect(screen.getByText('Nett Cash Flow (Realisasi)')).toBeInTheDocument();
    expect(screen.queryByText(/Cumulative Cash Balance/i)).not.toBeInTheDocument();

    const cashInRow = screen
      .getByText('Total Cash In Realisasi')
      .closest('tr') as HTMLElement | null;
    expect(normalizedText(cashInRow)).toContain(money('1000000.00'));

    const cashOutRow = screen
      .getByText('Total Cash Out Realisasi')
      .closest('tr') as HTMLElement | null;
    expect(normalizedText(cashOutRow)).toContain(money('400000.00'));
    expect(normalizedText(cashOutRow)).toContain(money('100000.00'));
    // BELUM_BAYAR dan jadwal legacy belum lunas tidak boleh masuk realisasi.
    expect(normalizedText(cashOutRow)).not.toContain(money('900000.00'));
    expect(normalizedText(cashOutRow)).not.toContain(money('50000.00'));

    const nettRow = screen
      .getByText('Nett Cash Flow (Realisasi)')
      .closest('tr') as HTMLElement | null;
    expect(normalizedText(nettRow)).toContain(money('600000.00'));
    expect(normalizedText(nettRow)).toContain(money('-100000.00'));
  });

  it('menampilkan pesan kosong bila belum ada Cash Out realisasi', () => {
    const flow = makeCashFlow();

    render(<RealizationMatrix cashFlow={flow} />);

    expect(
      screen.getByText('Belum ada Cash Out realisasi (termin LUNAS).'),
    ).toBeInTheDocument();
  });
});
