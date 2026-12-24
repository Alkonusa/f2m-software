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
  usePathname: () => '/',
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

import { NewProjectDialog } from '@/components/master/new-project-dialog';
import { MemberDialog } from '@/components/projects/member-dialog';
import { MasterTab } from '@/components/projects/master-tab';
import { ContractDialog } from '@/components/projects/contract-dialog';
import { ASSIGNABLE_USERS, makeProject } from '@/test/fixtures';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

describe('NewProjectDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
  });

  function fillRequiredProjectFields() {
    fireEvent.change(screen.getByLabelText(/Kode Proyek/i), {
      target: { value: 'F2M-NEW-001' },
    });
    fireEvent.change(screen.getByLabelText(/Nama Proyek/i), {
      target: { value: 'Proyek Baru Uji' },
    });
    fireEvent.change(screen.getByLabelText(/Lokasi/i), {
      target: { value: ' Merauke ' },
    });
    fireEvent.change(screen.getByLabelText(/Nama Owner/i), {
      target: { value: 'PT Owner Baru' },
    });
    fireEvent.change(screen.getByLabelText(/Tanggal Kontrak/i), {
      target: { value: '2026-01-01' },
    });
    fireEvent.change(screen.getByLabelText(/Nilai Kontrak/i), {
      target: { value: '500000000' },
    });
  }

  it('tombol Batal bertipe button dan menutup dialog tanpa memanggil API', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<NewProjectDialog open onClose={onClose} />);

    const cancel = screen.getByRole('button', { name: 'Batal' });
    expect(cancel).toHaveAttribute('type', 'button');
    await user.click(cancel);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(apiRequestMock).not.toHaveBeenCalled();
  });

  it('mengirim payload proyek bersih, menutup dialog, dan membuka workspace pada sukses', async () => {
    apiRequestMock.mockResolvedValue({ project: { id: 'project-9' } });
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<NewProjectDialog open onClose={onClose} />);
    fillRequiredProjectFields();

    fireEvent.change(screen.getByLabelText(/Lokasi/i), { target: { value: ' Merauke ' } });
    fireEvent.change(screen.getByLabelText(/Nama Owner/i), { target: { value: 'PT Owner Baru' } });

    const submit = screen.getByRole('button', { name: /Simpan & Buka Workspace/i });
    expect(submit).toHaveAttribute('type', 'submit');
    await user.click(submit);

    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith('/projects/project-9'));
    expect(apiRequestMock).toHaveBeenCalledTimes(1);
    const [url, options] = apiRequestMock.mock.calls[0];
    expect(url).toBe('/api/projects');
    expect(options.method).toBe('POST');
    const body = JSON.parse(options.body);
    expect(body).toMatchObject({
      code: 'F2M-NEW-001',
      name: 'Proyek Baru Uji',
      location: 'Merauke',
      ownerName: 'PT Owner Baru',
      contracts: [
        expect.objectContaining({
          type: 'UTAMA',
          contractValue: '500000000',
        }),
      ],
    });
    expect(onClose).toHaveBeenCalled();
    expect(routerMock.refresh).toHaveBeenCalled();
  });

  it('dengan onCreated: tidak membuka workspace, memanggil onCreated untuk refresh daftar master', async () => {
    apiRequestMock.mockResolvedValue({ project: { id: 'project-9' } });
    const onClose = vi.fn();
    const onCreated = vi.fn();
    const user = userEvent.setup();
    render(<NewProjectDialog open onClose={onClose} onCreated={onCreated} />);
    fillRequiredProjectFields();

    const submit = screen.getByRole('button', { name: 'Simpan Proyek' });
    expect(submit).toHaveAttribute('type', 'submit');
    await user.click(submit);

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('project-9'));
    expect(routerMock.push).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('menahan loading ganda dan melepas loading saat server menolak (409)', async () => {
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<NewProjectDialog open onClose={onClose} />);
    fillRequiredProjectFields();

    const submit = screen.getByRole('button', { name: /Simpan & Buka Workspace/i });
    await user.click(submit);

    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute('aria-busy', 'true');
    await user.click(submit);
    expect(apiRequestMock).toHaveBeenCalledTimes(1);

    pending.reject(
      new apiErrorClass('Kode proyek sudah dipakai.', 409, 'CONFLICT', {
        fieldErrors: { code: ['Kode proyek sudah dipakai.'] },
      }),
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Kode proyek sudah dipakai.');
    });
    expect(screen.getByRole('button', { name: /Simpan & Buka Workspace/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Simpan & Buka Workspace/i })).not.toHaveAttribute(
      'aria-busy',
    );
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('MemberDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
  });

  it('tombol Tambahkan mengirim POST /api/projects/[id]/members dengan role proyek terpilih', async () => {
    apiRequestMock.mockResolvedValue({ member: { id: 'member-2' } });
    const onClose = vi.fn();
    const onSaved = vi.fn();
    const user = userEvent.setup();
    render(
      <MemberDialog
        open
        onClose={onClose}
        projectId="project-1"
        users={ASSIGNABLE_USERS}
        existingUserIds={[]}
        onSaved={onSaved}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Peran dalam Proyek/i), {
      target: { value: 'PURCHASING' },
    });

    const submit = screen.getByRole('button', { name: 'Tambahkan' });
    expect(submit).toHaveAttribute('type', 'submit');
    await user.click(submit);

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(apiRequestMock).toHaveBeenCalledWith('/api/projects/project-1/members', {
      method: 'POST',
      body: JSON.stringify({ userId: 'user-pic', projectRole: 'PURCHASING' }),
    });
    expect(onSaved).toHaveBeenCalledWith('Anggota proyek berhasil ditambahkan.');
    expect(routerMock.refresh).toHaveBeenCalled();
  });

  it('Batal bertipe button dan menutup modal tanpa submit', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <MemberDialog
        open
        onClose={onClose}
        projectId="project-1"
        users={ASSIGNABLE_USERS}
        existingUserIds={[]}
      />,
    );

    const cancel = screen.getByRole('button', { name: 'Batal' });
    expect(cancel).toHaveAttribute('type', 'button');
    await user.click(cancel);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(apiRequestMock).not.toHaveBeenCalled();
  });

  it.each([
    [409, 'Pengguna ini sudah terdaftar sebagai anggota pada proyek ini.'],
    [400, 'Data anggota tidak valid.'],
    [500, 'Terjadi kesalahan internal pada server.'],
    [408, 'Permintaan ke server melebihi batas waktu. Silakan coba lagi.'],
  ])('menampilkan Alert dan melepas loading saat API gagal %i', async (status, message) => {
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <MemberDialog
        open
        onClose={onClose}
        projectId="project-1"
        users={ASSIGNABLE_USERS}
        existingUserIds={[]}
      />,
    );

    const submit = screen.getByRole('button', { name: 'Tambahkan' });
    await user.click(submit);
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute('aria-busy', 'true');

    pending.reject(new apiErrorClass(message, status, 'ERROR'));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(message);
    });
    expect(screen.getByText('Gagal menambah anggota')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tambahkan' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Tambahkan' })).not.toHaveAttribute('aria-busy');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('menonaktifkan Tambahkan bila seluruh pengguna sudah menjadi anggota', () => {
    render(
      <MemberDialog
        open
        onClose={vi.fn()}
        projectId="project-1"
        users={ASSIGNABLE_USERS}
        existingUserIds={ASSIGNABLE_USERS.map((user) => user.id)}
      />,
    );

    expect(screen.getByRole('button', { name: 'Tambahkan' })).toBeDisabled();
    expect(
      screen.getByText(/Seluruh pengguna aktif sudah menjadi anggota proyek ini/i),
    ).toBeInTheDocument();
  });
});

describe('MasterTab & ContractDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
  });

  it('tombol Tambah Anggota membuka MemberDialog dan Keluarkan memanggil DELETE anggota', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    apiRequestMock.mockResolvedValue(undefined);
    const notify = vi.fn();
    const user = userEvent.setup();
    render(
      <MasterTab
        project={makeProject()}
        users={ASSIGNABLE_USERS}
        globalRole="ADMIN"
        effectiveRole="ADMIN"
        notify={notify}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Tambah Anggota' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Tambah Anggota Proyek');
    const cancel = screen.getByRole('button', { name: 'Batal' });
    expect(cancel).toHaveAttribute('type', 'button');
    await user.click(cancel);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Keluarkan' }));
    await waitFor(() => {
      expect(apiRequestMock).toHaveBeenCalledWith('/api/projects/project-1/members/member-1', {
        method: 'DELETE',
      });
    });
    expect(confirmSpy).toHaveBeenCalledWith('Keluarkan PIC Proyek dari proyek ini?');
    expect(notify).toHaveBeenCalledWith(
      'success',
      'Anggota "PIC Proyek" berhasil dikeluarkan dari proyek.',
    );
    expect(routerMock.refresh).toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it('menampilkan notifikasi gagal dan mempertahankan tombol aktif saat hapus anggota gagal', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    apiRequestMock.mockRejectedValue(new apiErrorClass('Akses ditolak.', 403, 'FORBIDDEN'));
    const notify = vi.fn();
    const user = userEvent.setup();
    render(
      <MasterTab
        project={makeProject()}
        users={ASSIGNABLE_USERS}
        globalRole="ADMIN"
        effectiveRole="ADMIN"
        notify={notify}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Keluarkan' }));

    await waitFor(() => {
      expect(notify).toHaveBeenCalledWith('danger', 'Akses ditolak.');
    });
    expect(screen.getByRole('button', { name: 'Keluarkan' })).toBeEnabled();
    expect(routerMock.refresh).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it('non-admin hanya melihat daftar anggota tanpa form identitas atau tombol kelola', () => {
    render(
      <MasterTab
        project={makeProject()}
        users={null}
        globalRole="DIREKSI"
        effectiveRole="DIREKSI"
        notify={vi.fn()}
      />,
    );

    expect(screen.queryByLabelText(/Nama Proyek/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Ringkasan Kontrak')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tambah Anggota' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Keluarkan' })).not.toBeInTheDocument();
    expect(screen.getByText(/Peran efektif Anda pada proyek ini/i)).toBeInTheDocument();
  });

  it('ADMIN melihat tautan ke Master Proyek karena identitas, lead-time, dan kontrak pindah ke sana', () => {
    render(
      <MasterTab
        project={makeProject()}
        users={ASSIGNABLE_USERS}
        globalRole="ADMIN"
        effectiveRole="ADMIN"
        notify={vi.fn()}
      />,
    );

    expect(screen.getByRole('link', { name: 'Buka Master Proyek' })).toHaveAttribute(
      'href',
      '/master/proyek/project-1',
    );
    expect(screen.queryByLabelText(/Nama Proyek/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Ringkasan Kontrak')).not.toBeInTheDocument();
  });

  it('ContractDialog: Batal type button dan Simpan Kontrak melepas loading saat gagal', async () => {
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <ContractDialog
        open
        onClose={onClose}
        projectId="project-1"
        defaultYear={2026}
      />,
    );

    expect(screen.getByRole('button', { name: 'Batal' })).toHaveAttribute('type', 'button');
    fireEvent.change(screen.getByLabelText(/Nama Kontrak/i), {
      target: { value: 'Addendum 1' },
    });
    fireEvent.change(screen.getByLabelText(/Nilai Kontrak/i), {
      target: { value: '250000000' },
    });
    fireEvent.change(screen.getByLabelText(/Tanggal Kontrak/i), {
      target: { value: '2026-01-01' },
    });

    const submit = screen.getByRole('button', { name: 'Simpan Kontrak' });
    await user.click(submit);
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute('aria-busy', 'true');

    pending.reject(new apiErrorClass('Nilai kontrak tidak valid.', 400, 'VALIDATION_ERROR'));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Nilai kontrak tidak valid.');
    });
    expect(screen.getByRole('button', { name: 'Simpan Kontrak' })).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
