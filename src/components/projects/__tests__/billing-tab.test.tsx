// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { BillingTab } from '../billing-tab';
import { makeCashFlow, makeContractBilling, makeProject } from '@/test/fixtures';

const routerMock = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  prefetch: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => routerMock,
}));

const MATRIX_LABELS = [
  'Rencana Tagihan',
  'Realisasi Siap Tagih',
  'Pengajuan Tagihan (DIAJUKAN)',
  'Pembayaran / Cash In Aktual (LUNAS)',
  'Unbilled Work (Kumulatif)',
  'Outstanding Tagihan (Kumulatif)',
];

function renderTab(
  overrides: Partial<ComponentProps<typeof BillingTab>> = {},
) {
  return render(
    <BillingTab
      project={makeProject()}
      cashFlow={makeCashFlow()}
      billings={[]}
      effectiveRole="ADMIN"
      notify={vi.fn()}
      {...overrides}
    />,
  );
}

describe('BillingTab', () => {
  it('menampilkan 4 KPI, grafik 4 seri, dan 6 baris matriks penagihan', () => {
    renderTab();

    for (const label of [
      'Belum Ditagih (Unbilled)',
      'Billing Rate',
      'Collection Rate',
      'Rata-rata Hari Cair (DSO)',
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }

    expect(screen.getByText('Grafik Perbandingan Penagihan')).toBeInTheDocument();
    expect(screen.getByText('Matriks Cash In & Penagihan Bulanan')).toBeInTheDocument();
    expect(screen.getByTestId('billing-comparison-chart')).toBeInTheDocument();

    for (const label of MATRIX_LABELS) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }

    expect(screen.queryByText(/Saldo Kumulatif/i)).not.toBeInTheDocument();
  });

  it('menampilkan empty state bila belum ada tagihan', () => {
    renderTab();

    expect(screen.getByText('Belum ada tagihan')).toBeInTheDocument();
  });

  it('menampilkan daftar tagihan dan statusnya', () => {
    renderTab({
      billings: [
        makeContractBilling(),
        makeContractBilling({
          id: 'billing-2',
          invoiceNumber: 'INV/002/2026',
          status: 'LUNAS',
          paidDate: '2026-02-09',
          isOverdue: false,
        }),
      ],
    });

    expect(screen.getByText('INV/001/2026')).toBeInTheDocument();
    expect(screen.getByText('INV/002/2026')).toBeInTheDocument();
    expect(screen.getByText('DIAJUKAN')).toBeInTheDocument();
    expect(screen.getByText('LUNAS')).toBeInTheDocument();
  });

  it('membuka dialog Ajukan Tagihan dan Catat Pembayaran', async () => {
    const user = userEvent.setup();
    renderTab({ billings: [makeContractBilling()] });

    await user.click(screen.getByRole('button', { name: 'Ajukan Tagihan' }));
    expect(screen.getByText('Simpan Tagihan')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Batal' }));

    await user.click(screen.getByRole('button', { name: 'Catat Pembayaran' }));
    expect(screen.getByText('Tandai Lunas')).toBeInTheDocument();
  });

  it('menampilkan konteks periode dan memblokir persentase melebihi sisa untuk non-admin', async () => {
    const user = userEvent.setup();
    const flow = makeCashFlow();
    flow.contracts[0].months[0].realizedDeltaProgress = '30.00';
    flow.contracts[0].months[0].realizedCashIn = '150000000.00';

    renderTab({
      cashFlow: flow,
      billings: [makeContractBilling({ billedProgressPct: '10.00' })],
      effectiveRole: 'KEUANGAN',
    });

    await user.click(screen.getByRole('button', { name: 'Ajukan Tagihan' }));

    const context = screen.getByTestId('billing-period-context');
    expect(context.textContent).toContain('30.00%');
    expect(context.textContent).toContain('10.00%');
    expect(context.textContent).toContain('20.00%');

    fireEvent.change(screen.getByLabelText(/Persentase yang Ditagih/), {
      target: { value: '25' },
    });

    expect(screen.getByText('Melebihi sisa siap tagih')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Simpan Tagihan' })).toBeDisabled();
  });

  it('mengizinkan ADMIN override batas sisa siap tagih', async () => {
    const user = userEvent.setup();
    const flow = makeCashFlow();
    flow.contracts[0].months[0].realizedDeltaProgress = '30.00';
    flow.contracts[0].months[0].realizedCashIn = '150000000.00';

    renderTab({
      cashFlow: flow,
      billings: [makeContractBilling({ billedProgressPct: '10.00' })],
      effectiveRole: 'ADMIN',
    });

    await user.click(screen.getByRole('button', { name: 'Ajukan Tagihan' }));

    fireEvent.change(screen.getByLabelText(/Persentase yang Ditagih/), {
      target: { value: '25' },
    });

    expect(screen.getByText('Override ADMIN')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Simpan Tagihan' })).toBeEnabled();
  });

  it('menampilkan sisa DELTA periode: Mar 6% ditagih, Apr kumulatif 10% → sisa 4%', async () => {
    const user = userEvent.setup();
    const flow = makeCashFlow();
    const baseMonth = flow.contracts[0].months[0];

    flow.contracts[0].months = [
      {
        ...baseMonth,
        periodMonth: 3,
        realizationProgress: '6.00',
        realizedDeltaProgress: '6.00',
      },
      {
        ...baseMonth,
        periodMonth: 4,
        realizationProgress: '10.00',
        realizedDeltaProgress: '4.00',
      },
    ];
    flow.months = [...flow.months, { ...flow.months[2], periodMonth: 4 }];

    renderTab({
      cashFlow: flow,
      billings: [makeContractBilling({ periodMonth: 3, billedProgressPct: '6.00' })],
      effectiveRole: 'KEUANGAN',
    });

    await user.click(screen.getByRole('button', { name: 'Ajukan Tagihan' }));
    fireEvent.change(screen.getByLabelText(/Periode Tagihan/), {
      target: { value: '2026-04' },
    });

    const context = screen.getByTestId('billing-period-context');
    expect(context.textContent).toContain('4.00%');
    expect(context.textContent).not.toContain('10.00%');
    expect(screen.getByLabelText(/Persentase yang Ditagih/)).toHaveValue(4);
  });
});
