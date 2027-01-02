// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
import type { MasterPageDTO, MasterProjectDTO } from '@/lib/dto';
import type { MasterFilters } from '@/lib/master';
import { makeProject } from '@/test/fixtures';
import { ProjectContractSummary } from '../project-contract-summary';
import { ProjectIdentityForm } from '../project-identity-form';
import { ProjectTab } from '../project-tab';

const PROJECT: MasterProjectDTO = {
  id: 'project-1',
  code: 'F2M-001',
  name: 'Proyek Uji Coba',
  location: 'Merauke',
  ownerName: 'PT Owner',
  companyName: 'PT Alkonusa',
  status: 'AKTIF',
  startDate: '2026-01-05',
  cashFlow: { startYear: 2026, startMonth: 1, endYear: 2026, endMonth: 12 },
  contractValue: '1000000000.00',
  contractCount: 1,
  memberCount: 2,
};

const FILTERS: MasterFilters = { q: '', status: 'all', category: 'all', page: 1 };

function pageOf(items: MasterProjectDTO[]): MasterPageDTO<MasterProjectDTO> {
  return {
    items,
    total: items.length,
    page: 1,
    pageSize: 10,
    totalPages: items.length === 0 ? 0 : 1,
  };
}

function renderTab(page: MasterPageDTO<MasterProjectDTO> = pageOf([PROJECT])) {
  return render(
    <ToastProvider>
      <ProjectTab page={page} filters={FILTERS} />
    </ToastProvider>,
  );
}

describe('Master Proyek: tab daftar proyek', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
  });

  it('menampilkan daftar proyek dengan tombol Tambah Proyek dan tombol Edit per baris', () => {
    renderTab();

    expect(screen.getByText('Proyek Uji Coba')).toBeInTheDocument();
    expect(screen.getByText('F2M-001')).toBeInTheDocument();
    expect(screen.getByText('1 proyek')).toBeInTheDocument();

    const add = screen.getByRole('button', { name: 'Tambah Proyek' });
    expect(add).toHaveAttribute('type', 'button');

    const edit = screen.getByRole('link', { name: /Edit proyek Proyek Uji Coba/i });
    expect(edit).toHaveAttribute('href', '/master/proyek/project-1');
  });

  it('tombol Tambah Proyek membuka dialog Tambah Proyek Baru dan Batal menutupnya', async () => {
    const user = userEvent.setup();
    renderTab();

    await user.click(screen.getByRole('button', { name: 'Tambah Proyek' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Tambah Proyek Baru');

    const cancel = screen.getByRole('button', { name: 'Batal' });
    expect(cancel).toHaveAttribute('type', 'button');
    await user.click(cancel);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('menampilkan empty state dan filter status proyek saat daftar kosong', () => {
    renderTab(pageOf([]));

    expect(screen.getByText('Belum ada proyek')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Filter status proyek/i })).toBeInTheDocument();
  });
});

describe('Master Proyek: button Simpan Proyek (jalur Estimator)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
    routerMock.refresh.mockClear();
  });

  async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
    const dialog = screen.getByRole('dialog');
    await user.type(screen.getByLabelText(/Kode Proyek/i), 'F2M-EST-001');
    await user.type(screen.getByLabelText(/Nama Proyek/i), 'Proyek Estimator');
    await user.type(screen.getByLabelText(/Lokasi/i), 'Merauke');
    await user.type(screen.getByLabelText(/Nama Owner/i), 'PT Owner');
    fireEvent.change(screen.getByLabelText(/Tanggal Kontrak/i), {
      target: { value: '2026-01-01' },
    });
    await user.type(screen.getByLabelText(/Nilai Kontrak/i), '1000000000');
    return dialog;
  }

  it('klik Simpan Proyek: loading anti-klik-ganda, POST /api/projects, sukses menutup dialog & refresh', async () => {
    let resolveApi!: (value: unknown) => void;
    apiRequestMock.mockReturnValue(
      new Promise((resolve) => {
        resolveApi = resolve;
      }),
    );
    const user = userEvent.setup();
    renderTab();

    await user.click(screen.getByRole('button', { name: 'Tambah Proyek' }));
    await fillRequired(user);

    const save = screen.getByRole('button', { name: 'Simpan Proyek' });
    expect(save).toHaveAttribute('type', 'submit');
    await user.click(save);
    expect(save).toBeDisabled();
    expect(save).toHaveAttribute('aria-busy', 'true');

    resolveApi({ project: { id: 'project-baru' } });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/berhasil dibuat/);
    expect(routerMock.refresh).toHaveBeenCalled();

    expect(apiRequestMock).toHaveBeenCalledTimes(1);
    const [url, options] = apiRequestMock.mock.calls[0];
    expect(url).toBe('/api/projects');
    expect(options.method).toBe('POST');
    const body = JSON.parse(options.body);
    expect(body).toMatchObject({
      code: 'F2M-EST-001',
      name: 'Proyek Estimator',
      contracts: [{ type: 'UTAMA', name: 'Kontrak Utama', contractValue: '1000000000' }],
    });
  });

  it('error API (mis. 403): alert tampil di dialog, button aktif lagi, dialog tidak tertutup', async () => {
    apiRequestMock.mockRejectedValue(
      new ApiClientError('Anda tidak memiliki akses ke proyek ini.', 403, 'FORBIDDEN'),
    );
    const user = userEvent.setup();
    renderTab();

    await user.click(screen.getByRole('button', { name: 'Tambah Proyek' }));
    await fillRequired(user);
    await user.click(screen.getByRole('button', { name: 'Simpan Proyek' }));

    await waitFor(() => {
      expect(
        within(screen.getByRole('dialog')).getByRole('alert'),
      ).toHaveTextContent('Anda tidak memiliki akses ke proyek ini.');
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Simpan Proyek' })).toBeEnabled();
    expect(routerMock.refresh).not.toHaveBeenCalled();
  });
});

describe('Master Proyek: form identitas & ringkasan kontrak', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
    routerMock.refresh.mockClear();
  });

  it('Simpan Perubahan mengirim PATCH /api/projects/[id] berisi identitas proyek', async () => {
    apiRequestMock.mockResolvedValue({});
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ProjectIdentityForm project={makeProject()} />
      </ToastProvider>,
    );

    fireEvent.change(screen.getByLabelText(/Nama Proyek/i), {
      target: { value: 'Proyek Uji Coba Revisi' },
    });

    const save = screen.getByRole('button', { name: 'Simpan Perubahan' });
    expect(save).toHaveAttribute('type', 'submit');
    await user.click(save);

    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    expect(apiRequestMock).toHaveBeenCalledTimes(1);
    const [url, options] = apiRequestMock.mock.calls[0];
    expect(url).toBe('/api/projects/project-1');
    expect(options.method).toBe('PATCH');
    const body = JSON.parse(options.body);
    expect(body).toMatchObject({
      project: {
        name: 'Proyek Uji Coba Revisi',
        location: 'Merauke',
        ownerName: 'PT Owner',
        status: 'AKTIF',
        cashFlowStartYear: 2026,
        cashFlowStartMonth: 1,
        cashFlowEndYear: 2026,
        cashFlowEndMonth: 12,
      },
    });
  });

  it('Ringkasan Kontrak menampilkan total dan menghapus kontrak lewat DELETE', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    apiRequestMock.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ProjectContractSummary project={makeProject()} />
      </ToastProvider>,
    );

    expect(screen.getByText('Ringkasan Kontrak')).toBeInTheDocument();
    expect(screen.getByText('Kontrak Utama')).toBeInTheDocument();

    const deleteButton = screen.getByRole('button', { name: 'Hapus' });
    expect(deleteButton).toHaveAttribute('type', 'button');
    await user.click(deleteButton);

    await waitFor(() => {
      expect(apiRequestMock).toHaveBeenCalledWith('/api/projects/project-1/contracts/contract-1', {
        method: 'DELETE',
      });
    });
    expect(confirmSpy).toHaveBeenCalledWith(
      'Hapus kontrak "Kontrak Utama" beserta rencana progresnya?',
    );
    confirmSpy.mockRestore();
  });
});
