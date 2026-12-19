// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { formatCurrency } from '@/lib/format';
import { makePortfolio } from '@/test/fixtures';
import { PortfolioCashFlowMatrix } from '../portfolio-cash-flow-matrix';

function normalizedText(node: HTMLElement | null): string {
  return (node?.textContent ?? '').replace(/\u00a0/g, ' ');
}

function money(value: string): string {
  return formatCurrency(value).replace(/\u00a0/g, ' ');
}

describe('PortfolioCashFlowMatrix', () => {
  it('menampilkan Cash In, Cash Out, dan saldo proyeksi/realisasi per periode serta total', () => {
    const portfolio = makePortfolio();

    render(<PortfolioCashFlowMatrix months={portfolio.months} totals={portfolio.totals} />);

    expect(screen.getByText('Matriks Arus Kas Portofolio')).toBeInTheDocument();
    expect(screen.getByText('Cash In Rencana')).toBeInTheDocument();
    expect(screen.getByText('Cash In Realisasi')).toBeInTheDocument();
    expect(screen.getByText('Cash Out Rencana')).toBeInTheDocument();
    expect(screen.getByText('Cash Out Realisasi')).toBeInTheDocument();
    expect(screen.getByText('Saldo Proyeksi')).toBeInTheDocument();
    expect(screen.getByText('Saldo Realisasi')).toBeInTheDocument();

    const rows = screen.getAllByRole('row');
    const bodyRow = rows[1];
    expect(normalizedText(bodyRow)).toContain(money('200000000.00'));
    expect(normalizedText(bodyRow)).toContain(money('120000000.00'));
    expect(normalizedText(bodyRow)).toContain(money('4000000.00'));
    expect(normalizedText(bodyRow)).toContain(money('6000000.00'));
    expect(normalizedText(bodyRow)).toContain(money('190000000.00'));
    expect(normalizedText(bodyRow)).toContain(money('114000000.00'));

    const footerRow = rows[rows.length - 1];
    expect(normalizedText(footerRow)).toContain('Total');
    expect(normalizedText(footerRow)).toContain(money('200000000.00'));
    expect(normalizedText(footerRow)).toContain(money('114000000.00'));
  });

  it('menampilkan pesan kosong bila belum ada bulan', () => {
    const portfolio = makePortfolio({ months: [] });

    render(<PortfolioCashFlowMatrix months={portfolio.months} totals={portfolio.totals} />);

    expect(
      screen.getByText('Belum ada data arus kas untuk ditampilkan.'),
    ).toBeInTheDocument();
  });
});
