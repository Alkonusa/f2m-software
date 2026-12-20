// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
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
}));

const apiRequestMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api')>();
  return { ...original, apiRequest: apiRequestMock };
});

import { ToastProvider } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api';
import type { MasterPageDTO, MaterialDTO } from '@/lib/dto';
import type { MasterFilters } from '@/lib/master';
import { MaterialTab } from '../material-tab';

const MATERIAL: MaterialDTO = {
  id: 'mat-1',
  code: 'MAT-0001',
  name: 'Semen 50 kg',
  category: 'UTAMA',
  unit: 'sak',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const FILTERS: MasterFilters = { q: '', status: 'all', category: 'all', page: 1 };

function pageOf(total: number, page = 1): MasterPageDTO<MaterialDTO> {
  const totalPages = Math.ceil(total / 10);

  return {
    items: total === 0 ? [] : [MATERIAL],
    total,
    page,
    pageSize: 10,
    totalPages,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

function renderTab(page: MasterPageDTO<MaterialDTO> = pageOf(1)) {
  return render(
    <ToastProvider>
      <MaterialTab page={page} filters={FILTERS} />
    </ToastProvider>,
  );
}

describe('Master Material: tombol & umpan balik', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
    routerMock.refresh.mockClear();
  });

  it('dialog Tambah Material: Batal bertipe button, submit loading lalu error melepas loading', async () => {
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    renderTab();

    const add = screen.getByRole('button', { name: 'Tambah Material' });
    expect(add).toHaveAttribute('type', 'button');
    await user.click(add);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Tambah Material');
    const cancel = within(dialog).getByRole('button', { name: 'Batal' });
    expect(cancel).toHaveAttribute('type', 'button');
    await user.click(cancel);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(apiRequestMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Tambah Material' }));
    const formDialog = screen.getByRole('dialog');
    await user.type(within(formDialog).getByLabelText(/Nama Material/i), 'Besi Beton');
    await user.type(within(formDialog).getByLabelText(/Satuan/i), 'batang');

    const submit = within(formDialog).getByRole('button', { name: 'Tambahkan Material' });
    expect(submit).toHaveAttribute('type', 'submit');
    await user.click(submit);
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute('aria-busy', 'true');

    pending.reject(
      new ApiClientError('Nama material sudah terdaftar.', 409, 'CONFLICT', {
        fieldErrors: { name: ['Nama material sudah terdaftar.'] },
      }),
    );

    await waitFor(() => {
      expect(within(formDialog).getByRole('alert')).toHaveTextContent(
        'Nama material sudah terdaftar.',
      );
    });
    expect(within(formDialog).getByRole('button', { name: 'Tambahkan Material' })).toBeEnabled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('Hapus meminta konfirmasi, mengirim DELETE, lalu toast sukses', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    apiRequestMock.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderTab();

    await user.click(screen.getByRole('button', { name: 'Hapus' }));

    expect(window.confirm).toHaveBeenCalled();
    expect(apiRequestMock).toHaveBeenCalledWith('/api/master/materials/mat-1', {
      method: 'DELETE',
    });
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        'Material "Semen 50 kg" berhasil dihapus.',
      );
    });
    expect(routerMock.refresh).toHaveBeenCalled();
  });

  it('pagination hanya memuat 10 baris dan tombol Berikutnya membentuk URL halaman', async () => {
    const user = userEvent.setup();
    renderTab(pageOf(25));

    expect(screen.getByText(/Menampilkan/i)).toHaveTextContent('Menampilkan 1–10 dari 25 data');
    expect(screen.getByText('Halaman 1 dari 3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));

    await waitFor(() => {
      expect(routerMock.push).toHaveBeenCalledWith('/master?tab=material&page=2');
    });
  });

  it('filter kategori mereset halaman ke 1 dan dikirim ke URL', async () => {
    const user = userEvent.setup();
    renderTab(pageOf(25, 2));

    await user.selectOptions(screen.getByLabelText('Filter kategori material'), 'BANTU');

    await waitFor(() => {
      expect(routerMock.replace).toHaveBeenCalledWith('/master?tab=material&category=BANTU');
    });
  });
});
