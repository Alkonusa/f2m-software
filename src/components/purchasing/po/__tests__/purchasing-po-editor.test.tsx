// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PurchasingPoEditor } from '../purchasing-po-editor';
import {
  emptyPurchasingPoDraft,
  newDraftLine,
  type PurchasingPoDraft,
} from '../purchasing-po-draft';

function makeDraft(): PurchasingPoDraft {
  return {
    ...emptyPurchasingPoDraft('project-1'),
    supplierName: 'PT Sinar Elektrik',
    brand: 'Schneider',
    lines: [
      newDraftLine({
        materialName: 'Kabel Ladder',
        qty: '2',
        unitPrice: '200000',
        budgetUnitPrice: '100000',
        budgetKind: 'KONTRAK',
      }),
      newDraftLine({
        materialName: 'Elbow',
        qty: '3',
        unitPrice: '50000',
        budgetUnitPrice: '60000',
        budgetKind: 'OVERBUDGET',
      }),
    ],
  };
}

function renderEditor(role = 'PURCHASING', draft = makeDraft()) {
  const handlers = {
    onChange: vi.fn(),
    onLineChange: vi.fn(),
    onDeleteLine: vi.fn(),
    onAddFromFpb: vi.fn(),
    onSave: vi.fn(),
    onSubmit: vi.fn(),
    onApprove: vi.fn(),
    onReject: vi.fn(),
    onDelete: vi.fn(),
    onCancel: vi.fn(),
  };

  render(
    <PurchasingPoEditor
      draft={draft}
      detail={null}
      mode="CREATE"
      role={role}
      projectOptions={[{ id: 'project-1', code: 'CTR', name: 'Proyek CTR', status: 'AKTIF' }]}
      saving={false}
      {...handlers}
    />,
  );

  return handlers;
}

describe('PurchasingPoEditor', () => {
  it('menampilkan peringatan harga dan qty sesuai pool budget', () => {
    renderEditor();

    expect(screen.getByText('Harga > budget')).toBeInTheDocument();
    expect(screen.getByText('Qty overbudget')).toBeInTheDocument();
  });

  it('hanya menampilkan tombol simpan untuk role pengelola', () => {
    renderEditor('PURCHASING');
    expect(screen.getByRole('button', { name: 'Simpan' })).toBeInTheDocument();
  });

  it('menyembunyikan aksi tulis untuk role pembaca', () => {
    renderEditor('KEUANGAN');
    expect(screen.queryByRole('button', { name: 'Simpan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hapus' })).not.toBeInTheDocument();
  });

  it('meneruskan penambahan baris ke onChange', async () => {
    const user = userEvent.setup();
    const draft = makeDraft();
    const handlers = renderEditor('PURCHASING', draft);

    await user.click(screen.getByRole('button', { name: 'Tambah Baris' }));

    expect(handlers.onChange).toHaveBeenCalledWith({
      lines: expect.arrayContaining([...draft.lines, expect.objectContaining({ materialName: '' })]),
    });
    expect(handlers.onChange.mock.calls[0][0].lines).toHaveLength(draft.lines.length + 1);
  });
});
