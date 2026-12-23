// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { calculatePoSummary } from '@/core/engine/poTotals';
import { PODetailGrid } from '../po-detail-grid';
import type { PoPreviewLine } from '../po-types';

function line(overrides: Partial<PoPreviewLine> & Pick<PoPreviewLine, 'id'>): PoPreviewLine {
  return {
    fpbNo: 'FPB-P/0001/CTR',
    budgetNo: 'I.A.1',
    description: 'Deskripsi',
    material: 'Material',
    qty: '1',
    unit: 'pcs',
    price: '100',
    discType: 'PERCENTAGE',
    discValue: '0',
    budgetPrice: '100',
    note: '',
    ...overrides,
  };
}

function renderGrid(lines: PoPreviewLine[], options: { readOnly?: boolean; budgetPool?: string } = {}) {
  const summary = calculatePoSummary({
    lines,
    headerDiscounts: [],
    taxMode: 'NON_TAX',
    taxPercent: '0',
    budgetPool: options.budgetPool ?? '1000',
  });

  const handlers = {
    onLineChange: vi.fn(),
    onDeleteLine: vi.fn(),
    onAddLine: vi.fn(),
    onUpdateDetail: vi.fn(),
    onUnlock: vi.fn(),
  };

  render(
    <PODetailGrid
      lines={lines}
      summary={summary}
      readOnly={options.readOnly ?? false}
      {...handlers}
    />,
  );

  return handlers;
}

describe('PODetailGrid', () => {
  it('menandai baris over budget dengan latar kuning dan selisih negatif', () => {
    renderGrid([
      line({ id: 'l1', price: '100', budgetPrice: '100' }),
      line({ id: 'l2', price: '200', budgetPrice: '100' }),
    ]);

    const badge = screen.getByText('Over budget');
    const row = badge.closest('tr');

    expect(row).toHaveAttribute('data-over-budget', 'true');
    expect(row?.className).toContain('bg-amber-50');
  });

  it('menandai baris anomali harga dengan latar merah', () => {
    renderGrid([line({ id: 'l1', price: '0' })]);

    const badge = screen.getByText('Harga 0');
    const row = badge.closest('tr');

    expect(row?.className).toContain('bg-rose-50');
  });

  it('meneruskan perubahan qty yang sudah disanitasi', async () => {
    const user = userEvent.setup();

    function Harness() {
      const [lines, setLines] = useState<PoPreviewLine[]>([line({ id: 'l1' })]);
      const summary = calculatePoSummary({
        lines,
        headerDiscounts: [],
        taxMode: 'NON_TAX',
        taxPercent: '0',
        budgetPool: '1000',
      });

      return (
        <PODetailGrid
          lines={lines}
          summary={summary}
          readOnly={false}
          onLineChange={(id, patch) =>
            setLines((current) =>
              current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
            )
          }
          onDeleteLine={vi.fn()}
          onAddLine={vi.fn()}
          onUpdateDetail={vi.fn()}
          onUnlock={vi.fn()}
        />
      );
    }

    render(<Harness />);

    const qty = screen.getByLabelText('Qty baris 1');
    await user.clear(qty);
    await user.type(qty, '5');

    expect(qty).toHaveValue('5');
  });

  it('meneruskan aksi hapus baris, tambah baris, update detail, dan unlock', async () => {
    const user = userEvent.setup();
    const handlers = renderGrid([line({ id: 'l1' })]);

    await user.click(screen.getByRole('button', { name: 'Hapus baris 1' }));
    await user.click(screen.getByRole('button', { name: 'Tambah Baris' }));
    await user.click(screen.getByRole('button', { name: 'Update Detail' }));
    await user.click(screen.getByRole('button', { name: 'Unlock' }));

    expect(handlers.onDeleteLine).toHaveBeenCalledWith('l1');
    expect(handlers.onAddLine).toHaveBeenCalledTimes(1);
    expect(handlers.onUpdateDetail).toHaveBeenCalledTimes(1);
    expect(handlers.onUnlock).toHaveBeenCalledTimes(1);
  });

  it('menonaktifkan input dan aksi saat mode baca-saja', () => {
    renderGrid([line({ id: 'l1' })], { readOnly: true });

    expect(screen.getByLabelText('Qty baris 1')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Unlock' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Update Detail' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Hapus baris 1' })).toBeDisabled();
  });
});
