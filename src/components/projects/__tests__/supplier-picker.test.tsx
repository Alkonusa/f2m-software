// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
  usePathname: () => '/projects/project-1',
}));

const apiRequestMock = vi.hoisted(() => vi.fn());
const apiErrorClass = vi.hoisted(() => {
  class MockApiClientError extends Error {
    status: number;
    code: string;
    details: unknown;

    constructor(message: string, status: number, code: string, details?: unknown) {
      super(message);
      this.name = 'ApiClientError';
      this.status = status;
      this.code = code;
      this.details = details;
    }
  }

  return MockApiClientError;
});

vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...original,
    apiRequest: apiRequestMock,
    ApiClientError: apiErrorClass,
  };
});

import { PurchaseOrderDialog } from '../purchase-order-dialog';
import { makeProcurement } from '@/test/fixtures';

const budgetItem = makeProcurement().items[0];

function renderDialog(overrides: { purchaseOrder?: typeof budgetItem.purchaseOrders[number] } = {}) {
  const onClose = vi.fn();
  const user = userEvent.setup();
  render(
    <PurchaseOrderDialog
      open
      onClose={onClose}
      projectId="project-1"
      budgetItem={budgetItem}
      purchaseOrder={overrides.purchaseOrder}
      canEditDetails
      canEditMos
    />,
  );
  return { onClose, user };
}

function mockSupplierSearch(items: Array<{ id: string; name: string }> = []) {
  apiRequestMock.mockImplementation((url: string) => {
    if (url.startsWith('/api/master/suppliers/options')) {
      return Promise.resolve({ items });
    }
    return Promise.resolve({ purchaseOrder: { id: 'po-1' } });
  });
}

describe('Pemilih supplier pada dialog PO', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
    mockSupplierSearch();
  });

  it('menampilkan tombol Tambah saat belum ada supplier dan modal tidak memuat daftar sebelum mengetik', async () => {
    const { user } = renderDialog();

    const trigger = screen.getByRole('button', { name: /Supplier/i });
    expect(trigger).toHaveAttribute('type', 'button');
    expect(trigger).toHaveTextContent('Belum ada supplier');
    expect(trigger).toHaveTextContent('Tambah');

    await user.click(trigger);

    expect(screen.getByRole('dialog', { name: 'Pilih Supplier' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Cari supplier' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tambah Supplier Baru/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Nama Supplier/i)).not.toBeInTheDocument();
    expect(apiRequestMock).not.toHaveBeenCalledWith(
      expect.stringContaining('/api/master/suppliers/options'),
    );
  });

  it('menampilkan nama supplier + tombol Tambah setelah mengetik, memilihnya, lalu tombol berubah jadi Edit', async () => {
    mockSupplierSearch([{ id: 'sup-1', name: 'PT Sumber Makmur' }]);
    const { user } = renderDialog();

    await user.click(screen.getByRole('button', { name: /Supplier/i }));
    const search = screen.getByRole('textbox', { name: 'Cari supplier' });
    await user.type(search, 'Sumber');

    const addButton = await screen.findByRole(
      'button',
      { name: 'Tambah PT Sumber Makmur' },
      { timeout: 2000 },
    );
    expect(screen.getByText('PT Sumber Makmur')).toBeInTheDocument();
    expect(apiRequestMock).toHaveBeenCalledWith(
      '/api/master/suppliers/options?q=Sumber',
    );

    await user.click(addButton);

    expect(screen.queryByRole('dialog', { name: 'Pilih Supplier' })).not.toBeInTheDocument();
    const trigger = screen.getByRole('button', { name: /Supplier/i });
    expect(trigger).toHaveTextContent('PT Sumber Makmur');
    expect(trigger).toHaveTextContent('Edit');

    // Buka lagi: supplier terpilih ditandai dan tidak bisa ditambah dua kali.
    await user.click(trigger);
    await user.type(screen.getByRole('textbox', { name: 'Cari supplier' }), 'Sumber');
    const selectedButton = await screen.findByRole(
      'button',
      { name: 'PT Sumber Makmur sudah dipilih' },
      { timeout: 2000 },
    );
    expect(selectedButton).toBeDisabled();
  });

  it('menampilkan tombol Edit dan bisa mengosongkan supplier yang sudah ada', async () => {
    const { user } = renderDialog({ purchaseOrder: budgetItem.purchaseOrders[0] });

    const trigger = screen.getByRole('button', { name: /Supplier/i });
    expect(trigger).toHaveTextContent('Supplier A');
    expect(trigger).toHaveTextContent('Edit');

    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: 'Kosongkan Supplier' }));

    const cleared = screen.getByRole('button', { name: /Supplier/i });
    expect(cleared).toHaveTextContent('Belum ada supplier');
    expect(cleared).toHaveTextContent('Tambah');
  });

  it('menampilkan pesan kosong saat supplier tidak ditemukan dan tidak menyediakan form tambah baru', async () => {
    mockSupplierSearch([]);
    const { user } = renderDialog();

    await user.click(screen.getByRole('button', { name: /Supplier/i }));
    await user.type(screen.getByRole('textbox', { name: 'Cari supplier' }), 'Tidak Ada');

    expect(
      await screen.findByText('Supplier tidak ditemukan di master supplier.', {}, { timeout: 2000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tambah Supplier Baru/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Simpan Supplier/i })).not.toBeInTheDocument();
    expect(apiRequestMock).toHaveBeenCalledWith('/api/master/suppliers/options?q=Tidak%20Ada');
  });

  it('menampilkan Alert di dalam modal saat pencarian supplier gagal', async () => {
    apiRequestMock.mockImplementation((url: string) => {
      if (url.startsWith('/api/purchasing/po/options')) {
        return Promise.resolve({ options: [] });
      }
      return Promise.reject(
        new apiErrorClass('Terjadi kesalahan internal pada server.', 500, 'INTERNAL_ERROR'),
      );
    });
    const { user } = renderDialog();

    await user.click(screen.getByRole('button', { name: /Supplier/i }));
    await user.type(screen.getByRole('textbox', { name: 'Cari supplier' }), 'Sumber');

    await waitFor(
      () => {
        expect(screen.getByRole('alert')).toHaveTextContent(
          'Terjadi kesalahan internal pada server.',
        );
      },
      { timeout: 2000 },
    );
    expect(screen.getByText('Gagal memuat supplier')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Pilih Supplier' })).toBeInTheDocument();
  });

  it('Escape hanya menutup modal pemilih supplier, bukan modal PO', async () => {
    const { user, onClose } = renderDialog();

    await user.click(screen.getByRole('button', { name: /Supplier/i }));
    expect(screen.getByRole('dialog', { name: 'Pilih Supplier' })).toBeInTheDocument();

    await user.keyboard('{Escape}');

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Pilih Supplier' })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('dialog', { name: 'Tambah Item PO' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
