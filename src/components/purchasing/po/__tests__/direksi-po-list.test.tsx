// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DireksiPoList } from '../direksi-po-list';
import { makePo } from './direksi-po-test-fixtures';

function renderList(busyId: string | null = null) {
  const handlers = {
    onFilterChange: vi.fn(),
    onFind: vi.fn(),
    onReset: vi.fn(),
    onView: vi.fn(),
    onApprove: vi.fn(),
    onReject: vi.fn(),
    onPrev: vi.fn(),
    onNext: vi.fn(),
  };
  const po = makePo();
  const approved = makePo({ id: 'po-2', poNumber: '0002/PO/CTR/ATI-SBY/12-26', status: 'DISETUJUI' });

  render(
    <DireksiPoList
      rows={[po, approved]}
      filters={{ q: '', status: 'ALL', projectId: '' }}
      projectOptions={[{ id: 'project-1', code: 'CTR', name: 'Proyek CTR', status: 'AKTIF' }]}
      page={1}
      totalPages={1}
      total={2}
      busyId={busyId}
      {...handlers}
    />,
  );
  return { handlers, po, approved };
}

describe('DireksiPoList', () => {
  it('menampilkan Lihat untuk semua baris dan Setujui/Tolak hanya untuk DIAJUKAN', async () => {
    const user = userEvent.setup();
    const { handlers, po } = renderList();

    expect(screen.getAllByRole('button', { name: 'Lihat' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Setujui' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tolak' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'PO Baru' })).not.toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Lihat' })[0]);
    await user.click(screen.getByRole('button', { name: 'Setujui' }));
    await user.click(screen.getByRole('button', { name: 'Tolak' }));

    expect(handlers.onView).toHaveBeenCalledWith(po);
    expect(handlers.onApprove).toHaveBeenCalledWith(po);
    expect(handlers.onReject).toHaveBeenCalledWith(po);
  });

  it('menonaktifkan tombol baris yang sedang diproses', () => {
    renderList('po-1');
    expect(screen.getAllByRole('button', { name: 'Lihat' })[0]).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Setujui' })).toBeDisabled();
    expect(screen.getAllByRole('button', { name: 'Lihat' })[1]).not.toBeDisabled();
  });
});
