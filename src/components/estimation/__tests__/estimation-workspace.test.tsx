// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequestMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api')>();

  return { ...original, apiRequest: apiRequestMock };
});

import { ToastProvider } from '@/components/ui/toast';
import type { EstimationBudgetDTO } from '@/lib/dto';
import { EstimationWorkspace } from '../estimation-workspace';

const initialBudget: EstimationBudgetDTO = {
  project: {
    id: 'project-1',
    code: 'HFM',
    name: 'Proyek HFM',
    location: 'Jakarta',
    status: 'AKTIF',
  },
  headers: [
    {
      id: 'hdr-ia',
      kodeBudget: 'I.A',
      namaPekerjaan: 'Pekerjaan Elektrikal',
      budgetKind: 'KONTRAK',
      sourceReference: null,
      sortOrder: 1,
      totalBudget: '3750000.00',
      itemCount: 1,
      items: [
        {
          id: 'item-1',
          no: 'I.A.1',
          materialMasterId: 'mat-1',
          materialName: 'Kabel NYM 3x2.5mm',
          specification: null,
          deskripsiTarikan: 'Panel MDP ke PP',
          qty: '150',
          uom: 'MTR',
          hargaSatuan: '25000.00',
          totalHarga: '3750000.00',
          sortOrder: 0,
        },
      ],
    },
    {
      id: 'hdr-ib',
      kodeBudget: 'I.B',
      namaPekerjaan: 'Pekerjaan Plumbing',
      budgetKind: 'KONTRAK',
      sourceReference: null,
      sortOrder: 2,
      totalBudget: '7200000.00',
      itemCount: 1,
      items: [
        {
          id: 'item-2',
          no: 'I.B.1',
          materialMasterId: 'mat-2',
          materialName: 'Pipa PVC AW 3 inch',
          specification: null,
          deskripsiTarikan: 'Water meter ke tandon',
          qty: '60',
          uom: 'BTG',
          hargaSatuan: '120000.00',
          totalHarga: '7200000.00',
          sortOrder: 0,
        },
      ],
    },
  ],
  totals: { totalEstimasi: '10950000.00', headerCount: 2, itemCount: 2 },
  approval: {
    status: 'DRAFT',
    submittedAt: null,
    submittedBy: null,
    approvedAt: null,
    approvedBy: null,
    rejectedReason: null,
  },
  permissions: { canEdit: true, canSubmit: true, canDecide: false },
  approvalHistory: [],
};

function renderWorkspace(budget: EstimationBudgetDTO = initialBudget) {
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <EstimationWorkspace initialBudget={budget} />
    </ToastProvider>,
  );

  return { user };
}

describe('Tab Divisi Estimasi', () => {
  beforeEach(() => {
    apiRequestMock.mockReset();
    apiRequestMock.mockResolvedValue({});
  });

  it('otomatis memilih kode budget pertama dan hanya menampilkan item miliknya', () => {
    renderWorkspace();

    expect(screen.getByRole('button', { name: 'Pilih kode budget I.A' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('Kabel NYM 3x2.5mm')).toBeInTheDocument();
    expect(screen.queryByText('Pipa PVC AW 3 inch')).not.toBeInTheDocument();
    expect(screen.getByTestId('estimation-grand-total')).toHaveTextContent('Rp 10.950.000');
  });

  it('mengganti isi tabel content saat kode budget lain dipilih', async () => {
    const { user } = renderWorkspace();

    await user.click(screen.getByRole('button', { name: 'Pilih kode budget I.B' }));

    expect(screen.getByRole('button', { name: 'Pilih kode budget I.B' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('Pipa PVC AW 3 inch')).toBeInTheDocument();
    expect(screen.queryByText('Kabel NYM 3x2.5mm')).not.toBeInTheDocument();
  });

  it('menghitung ulang total baris, footer, header, dan grand total saat QTY berubah', async () => {
    const { user } = renderWorkspace();
    const qty = screen.getByLabelText('QTY item I.A.1');

    await user.clear(qty);
    await user.type(qty, '200');

    expect(screen.getByTestId('estimation-line-total-item-1')).toHaveTextContent('Rp 5.000.000');
    expect(screen.getByTestId('estimation-active-total')).toHaveTextContent('Rp 5.000.000');
    expect(screen.getByTestId('estimation-header-total-hdr-ia')).toHaveTextContent('Rp 5.000.000');
    expect(screen.getByTestId('estimation-grand-total')).toHaveTextContent('Rp 12.200.000');
  });

  it('menambah material lewat checkbox picker (maks. 15 dari server)', async () => {
    apiRequestMock.mockImplementation((url: string) => {
      if (url.startsWith('/api/master/materials/options')) {
        return Promise.resolve({
          materials: [
            {
              id: 'mat-3',
              code: 'MAT-0003',
              name: 'Kabel NYY 4x10mm',
              unit: 'm',
              category: 'UTAMA',
            },
          ],
        });
      }

      return Promise.resolve({});
    });
    const { user } = renderWorkspace();

    await user.click(screen.getByRole('button', { name: 'Tambah Item' }));
    const checkbox = await screen.findByLabelText('Pilih material Kabel NYY 4x10mm');
    await user.click(checkbox);
    await user.click(screen.getByRole('button', { name: 'Tambahkan 1 Material' }));

    expect(screen.getByText('Kabel NYY 4x10mm')).toBeInTheDocument();
    expect(screen.getByLabelText('QTY item I.A.2')).toHaveValue(1);
    expect(screen.getByLabelText('UOM item I.A.2')).toHaveValue('MTR');
  });

  it('menghapus baris dan memperbarui seluruh total', async () => {
    const { user } = renderWorkspace();

    await user.click(screen.getByRole('button', { name: 'Hapus item I.A.1' }));

    expect(screen.queryByText('Kabel NYM 3x2.5mm')).not.toBeInTheDocument();
    expect(screen.getByTestId('estimation-active-total')).toHaveTextContent('Rp 0');
    expect(screen.getByTestId('estimation-header-total-hdr-ia')).toHaveTextContent('Rp 0');
    expect(screen.getByTestId('estimation-grand-total')).toHaveTextContent('Rp 7.200.000');
  });

  it('Cancel mengembalikan perubahan ke kondisi terakhir yang tersimpan', async () => {
    const { user } = renderWorkspace();
    const qty = screen.getByLabelText('QTY item I.A.1');

    await user.clear(qty);
    await user.type(qty, '200');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByLabelText('QTY item I.A.1')).toHaveValue(150);
    expect(screen.getByTestId('estimation-grand-total')).toHaveTextContent('Rp 10.950.000');
  });

  it('Simpan Pekerjaan mengirim item aktif dan menampilkan toast sukses', async () => {
    apiRequestMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/estimation/budget/project-1/headers/hdr-ia' && init?.method === 'PUT') {
        return Promise.resolve({
          header: { ...initialBudget.headers[0], totalBudget: '3750000.00' },
        });
      }

      return Promise.resolve({});
    });
    const { user } = renderWorkspace();

    await user.click(screen.getByRole('button', { name: 'Simpan Pekerjaan' }));

    expect(apiRequestMock).toHaveBeenCalledWith(
      '/api/estimation/budget/project-1/headers/hdr-ia',
      expect.objectContaining({ method: 'PUT' }),
    );
    expect(await screen.findByText('Pekerjaan I.A berhasil disimpan.')).toBeInTheDocument();
  });

  it('menolak Simpan Pekerjaan bila QTY kosong atau di bawah 1', async () => {
    const { user } = renderWorkspace();
    const qty = screen.getByLabelText('QTY item I.A.1');

    await user.clear(qty);
    await user.click(screen.getByRole('button', { name: 'Simpan Pekerjaan' }));

    expect(apiRequestMock).not.toHaveBeenCalled();
    expect(screen.getAllByText('Item I.A.1 (I.A): QTY wajib diisi minimal 1.').length).toBeGreaterThan(0);

    await user.type(qty, '0');
    await user.click(screen.getByRole('button', { name: 'Simpan Pekerjaan' }));

    expect(apiRequestMock).not.toHaveBeenCalled();
  });

  it('menolak Simpan Semua bila harga satuan 0', async () => {
    const { user } = renderWorkspace();
    const harga = screen.getByLabelText('Harga satuan item I.A.1');

    await user.clear(harga);
    await user.type(harga, '0');
    await user.click(screen.getByRole('button', { name: 'Simpan Semua' }));

    expect(apiRequestMock).not.toHaveBeenCalled();
    expect(
      screen.getAllByText('Item I.A.1 (I.A): Harga satuan wajib diisi minimal 1.').length,
    ).toBeGreaterThan(0);
  });

  it('menambah kode budget baru dengan kode otomatis dari server', async () => {
    apiRequestMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/estimation/budget/project-1/headers' && init?.method === 'POST') {
        return Promise.resolve({
          header: {
            id: 'hdr-ic',
            kodeBudget: 'I.C',
            namaPekerjaan: 'Pekerjaan Tata Udara',
            sortOrder: 3,
            totalBudget: '0.00',
            itemCount: 0,
            items: [],
          },
        });
      }

      return Promise.resolve({});
    });
    const { user } = renderWorkspace();

    await user.click(screen.getByRole('button', { name: 'Tambah Kode Budget' }));
    await user.type(screen.getByPlaceholderText('Nama pekerjaan'), 'Pekerjaan Tata Udara');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));

    expect(
      await screen.findByRole('button', { name: 'Pilih kode budget I.C' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('menghapus kode budget setelah konfirmasi', async () => {
    apiRequestMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/estimation/budget/project-1/headers/hdr-ia' && init?.method === 'DELETE') {
        return Promise.resolve({ id: 'hdr-ia' });
      }

      return Promise.resolve({});
    });
    const { user } = renderWorkspace();

    await user.click(screen.getByRole('button', { name: 'Hapus kode budget I.A' }));
    await user.click(screen.getByRole('button', { name: 'Hapus' }));

    expect(screen.queryByText('I.A')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pilih kode budget I.B' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('non-ADMIN tidak melihat tombol edit sama sekali', () => {
    renderWorkspace({
      ...initialBudget,
      permissions: { canEdit: false, canSubmit: false, canDecide: false },
    });

    expect(screen.queryByRole('button', { name: 'Tambah Kode Budget' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tambah Item' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simpan Semua' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hapus item I.A.1' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('QTY item I.A.1')).toBeDisabled();
  });

  it('ADMIN pada budget DISETUJUI tidak melihat tombol edit/ajukan', () => {
    renderWorkspace({
      ...initialBudget,
      approval: { ...initialBudget.approval, status: 'DISETUJUI' },
      permissions: { canEdit: false, canSubmit: false, canDecide: false },
    });

    expect(screen.getByText('Disetujui Direksi')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajukan ke Direksi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simpan Semua' })).not.toBeInTheDocument();
  });

  it('Direksi melihat Setujui/Tolak hanya saat DIAJUKAN dan reject butuh alasan', async () => {
    const { user } = renderWorkspace({
      ...initialBudget,
      approval: { ...initialBudget.approval, status: 'DIAJUKAN' },
      permissions: { canEdit: false, canSubmit: false, canDecide: true },
    });

    await user.click(screen.getByRole('button', { name: 'Tolak' }));
    expect(screen.getByRole('button', { name: 'Ya, Tolak' })).toBeDisabled();
    await user.type(
      screen.getByPlaceholderText('Contoh: harga satuan belum sesuai penawaran'),
      'Harga belum sesuai',
    );
    expect(screen.getByRole('button', { name: 'Ya, Tolak' })).toBeEnabled();
  });

  it('menampilkan riwayat pengajuan', () => {
    renderWorkspace({
      ...initialBudget,
      approval: { ...initialBudget.approval, status: 'DITOLAK', rejectedReason: 'Harga belum sesuai' },
      approvalHistory: [
        {
          status: 'DITOLAK',
          actor: { id: 'direksi-1', name: 'Direksi Satu' },
          reason: 'Harga belum sesuai',
          at: '2026-12-25T10:00:00.000Z',
        },
        {
          status: 'DIAJUKAN',
          actor: { id: 'admin-1', name: 'Admin Satu' },
          reason: null,
          at: '2026-12-25T09:00:00.000Z',
        },
      ],
      permissions: { canEdit: true, canSubmit: true, canDecide: false },
    });

    expect(screen.getByText('Riwayat Pengajuan')).toBeInTheDocument();
    expect(screen.getByText(/Direksi Satu/)).toBeInTheDocument();
    expect(screen.getByText(/Admin Satu/)).toBeInTheDocument();
  });

  it('Ajukan ke Direksi nonaktif selama perubahan belum disimpan', async () => {
    const { user } = renderWorkspace();

    expect(screen.getByRole('button', { name: 'Ajukan ke Direksi' })).toBeEnabled();
    await user.clear(screen.getByLabelText('QTY item I.A.1'));
    await user.type(screen.getByLabelText('QTY item I.A.1'), '200');

    expect(screen.getByRole('button', { name: 'Ajukan ke Direksi' })).toBeDisabled();
  });
});
