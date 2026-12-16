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
  usePathname: () => '/admin/users',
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

import { ToastProvider } from '@/components/ui/toast';
import { UserManagement } from '../user-management';
import { TemporaryPasswordDialog } from '../temporary-password-dialog';
import { ActivityLogViewer } from '../activity-log-viewer';
import {
  ADMIN_USER,
  makeAdminActivityPage,
  makeAdminUser,
} from '@/test/fixtures';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

function renderUserManagement() {
  return render(
    <ToastProvider>
      <UserManagement
        currentUserId={ADMIN_USER.id}
        users={[makeAdminUser({ ...ADMIN_USER, isSelf: true }), makeAdminUser()]}
      />
    </ToastProvider>,
  );
}

function rowFor(username: string): HTMLElement {
  const cell = screen.getByText(username);
  const row = cell.closest('tr');
  if (!row) throw new Error(`Baris untuk ${username} tidak ditemukan`);
  return row;
}

describe('UserManagement & UserDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
  });

  it('tombol Tambah Anggota membuka UserDialog, Batal bertipe button, dan validasi error melepas loading', async () => {
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    renderUserManagement();

    const add = screen.getByRole('button', { name: 'Tambah Anggota' });
    expect(add).toHaveAttribute('type', 'button');
    await user.click(add);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Tambah Anggota');
    const cancel = within(dialog).getByRole('button', { name: 'Batal' });
    expect(cancel).toHaveAttribute('type', 'button');
    await user.click(cancel);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(apiRequestMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Tambah Anggota' }));
    const formDialog = screen.getByRole('dialog');
    fireEvent.change(within(formDialog).getByLabelText(/Nama Lengkap/i), {
      target: { value: 'Budi Santoso' },
    });
    fireEvent.change(within(formDialog).getByLabelText(/Username/i), {
      target: { value: 'budi.santoso' },
    });
    fireEvent.change(within(formDialog).getByLabelText(/Password/i), {
      target: { value: 'rahasia123' },
    });

    const submit = within(formDialog).getByRole('button', { name: 'Tambahkan Anggota' });
    expect(submit).toHaveAttribute('type', 'submit');
    await user.click(submit);
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute('aria-busy', 'true');

    pending.reject(
      new apiErrorClass('Username sudah digunakan.', 409, 'CONFLICT', {
        fieldErrors: { username: ['Username sudah digunakan.'] },
      }),
    );

    await waitFor(() => {
      expect(within(formDialog).getByRole('alert')).toHaveTextContent('Username sudah digunakan.');
    });
    // Error modal tetap tampil (Alert di dalam dialog) sekaligus toast error global.
    expect(screen.getAllByText('Username sudah digunakan.').length).toBeGreaterThanOrEqual(2);
    expect(within(formDialog).getByRole('button', { name: 'Tambahkan Anggota' })).toBeEnabled();
    expect(within(formDialog).getByRole('button', { name: 'Tambahkan Anggota' })).not.toHaveAttribute(
      'aria-busy',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('tombol Edit membuka mode ubah dan Simpan Perubahan mengirim PATCH', async () => {
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    renderUserManagement();

    await user.click(within(rowFor('lapangan')).getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Ubah Anggota');

    fireEvent.change(within(dialog).getByLabelText(/Nama Lengkap/i), {
      target: { value: 'Petugas Lapangan Baru' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Simpan Perubahan' }));

    expect(apiRequestMock).toHaveBeenCalledWith('/api/admin/users/user-lapangan', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Petugas Lapangan Baru',
        username: 'lapangan',
        role: 'LAPANGAN',
        isActive: true,
      }),
    });

    pending.reject(new apiErrorClass('Username sudah dipakai.', 409, 'CONFLICT'));
    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toHaveTextContent('Username sudah dipakai.');
    });
    expect(within(dialog).getByRole('button', { name: 'Simpan Perubahan' })).toBeEnabled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('tombol Nonaktifkan mengirim PATCH isActive=false, menahan loading, dan memulihkan state saat gagal', async () => {
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    renderUserManagement();

    const toggle = within(rowFor('lapangan')).getByRole('button', { name: 'Nonaktifkan' });
    expect(toggle).toHaveAttribute('type', 'button');
    await user.click(toggle);

    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute('aria-busy', 'true');
    expect(apiRequestMock).toHaveBeenCalledWith('/api/admin/users/user-lapangan', {
      method: 'PATCH',
      body: JSON.stringify({ isActive: false }),
    });

    pending.reject(new apiErrorClass('Admin terakhir tidak dapat dinonaktifkan.', 409, 'CONFLICT'));
    await waitFor(() => {
      expect(screen.getAllByRole('alert')[0]).toHaveTextContent(
        'Admin terakhir tidak dapat dinonaktifkan.',
      );
    });
    const restored = within(rowFor('lapangan')).getByRole('button', { name: 'Nonaktifkan' });
    expect(restored).toBeEnabled();
    expect(restored).not.toHaveAttribute('aria-busy');
    expect(routerMock.refresh).not.toHaveBeenCalled();
  });

  it('tombol Nonaktifkan sukses menampilkan notifikasi dan memanggil router.refresh', async () => {
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    renderUserManagement();

    await user.click(within(rowFor('lapangan')).getByRole('button', { name: 'Nonaktifkan' }));
    pending.resolve(undefined);

    await waitFor(() => {
      expect(screen.getAllByText('Akun "lapangan" dinonaktifkan.').length).toBeGreaterThan(0);
    });
    expect(routerMock.refresh).toHaveBeenCalled();
    expect(within(rowFor('lapangan')).getByRole('button', { name: 'Nonaktifkan' })).toBeEnabled();
  });

  it('tombol Reset Password meminta konfirmasi, menampilkan password sementara, dan bisa menyalin', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const pending = deferred<{ user: { username: string }; temporaryPassword: string }>();
    apiRequestMock.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderUserManagement();

    const reset = within(rowFor('lapangan')).getByRole('button', { name: 'Reset Password' });
    expect(reset).toHaveAttribute('type', 'button');
    await user.click(reset);
    expect(reset).toBeDisabled();
    expect(reset).toHaveAttribute('aria-busy', 'true');
    expect(confirmSpy).toHaveBeenCalledWith(
      expect.stringContaining('Reset password akun "lapangan"'),
    );
    expect(apiRequestMock).toHaveBeenCalledWith(
      '/api/admin/users/user-lapangan/reset-password',
      { method: 'POST' },
    );

    pending.resolve({
      user: { username: 'lapangan' },
      temporaryPassword: 'TempPass123!',
    });

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toHaveTextContent('Password Sementara');
    });
    expect(screen.getByText('TempPass123!')).toBeInTheDocument();
    expect(within(rowFor('lapangan')).getByRole('button', { name: 'Reset Password' })).toBeEnabled();

    const copy = screen.getByRole('button', { name: 'Salin Password' });
    expect(copy).toHaveAttribute('type', 'button');
    await user.click(copy);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('TempPass123!'));
    expect(screen.getByRole('button', { name: 'Tersalin ✓' })).toBeInTheDocument();

    const dialog = screen.getByRole('dialog');
    const close = within(dialog).getByRole('button', { name: 'Tutup' });
    expect(close).toHaveAttribute('type', 'button');
    await user.click(close);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    confirmSpy.mockRestore();
  });

  it('Reset Password dibatalkan konfirmasi tidak memanggil API, dan error melepas loading', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const user = userEvent.setup();
    renderUserManagement();

    await user.click(within(rowFor('lapangan')).getByRole('button', { name: 'Reset Password' }));
    expect(confirmSpy).toHaveBeenCalled();
    expect(apiRequestMock).not.toHaveBeenCalled();
    confirmSpy.mockRestore();

    const confirmAgain = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    await user.click(within(rowFor('lapangan')).getByRole('button', { name: 'Reset Password' }));
    pending.reject(new apiErrorClass('Akses ditolak.', 403, 'FORBIDDEN'));

    await waitFor(() => {
      expect(screen.getAllByRole('alert')[0]).toHaveTextContent('Akses ditolak.');
    });
    expect(within(rowFor('lapangan')).getByRole('button', { name: 'Reset Password' })).toBeEnabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    confirmAgain.mockRestore();
  });
});

describe('TemporaryPasswordDialog', () => {
  it('menampilkan pesan gagal bila clipboard menolak', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('ditolak')) },
    });
    render(
      <TemporaryPasswordDialog
        open
        username="lapangan"
        temporaryPassword="TempPass123!"
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Salin Password' }));
    await waitFor(() => {
      expect(screen.getByText(/Penyalinan otomatis gagal/i)).toBeInTheDocument();
    });
  });
});

describe('ActivityLogViewer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
  });

  function initialPage() {
    return makeAdminActivityPage({
      pagination: { page: 1, pageSize: 25, total: 60, totalPages: 3 },
    });
  }

  it('tombol filter cepat dan Reset Filter memicu fetch serta menonaktifkan paginasi saat memuat', async () => {
    const pending = deferred<ReturnType<typeof makeAdminActivityPage>>();
    apiRequestMock.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    render(<ActivityLogViewer initialData={initialPage()} />);

    expect(apiRequestMock).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Reset Filter' })).toBeDisabled();
    const next = screen.getByRole('button', { name: 'Berikutnya' });
    const prev = screen.getByRole('button', { name: 'Sebelumnya' });
    expect(prev).toBeDisabled();
    expect(next).toBeEnabled();
    expect(next).toHaveAttribute('type', 'button');

    const today = screen.getByRole('button', { name: 'Hari Ini' });
    expect(today).toHaveAttribute('type', 'button');
    await user.click(today);

    expect(screen.getByText('Memuat…')).toBeInTheDocument();
    expect(next).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reset Filter' })).toBeEnabled();

    const [url] = apiRequestMock.mock.calls[0];
    expect(url).toMatch(/^\/api\/admin\/activity-logs\?/);
    const params = new URLSearchParams(url.split('?')[1]);
    expect(params.get('page')).toBe('1');
    expect(params.get('pageSize')).toBe('25');
    expect(params.get('dateFrom')).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    pending.resolve(initialPage());
    await waitFor(() => expect(screen.queryByText('Memuat…')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Berikutnya' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Reset Filter' }));
    await waitFor(() => expect(apiRequestMock).toHaveBeenCalledTimes(2));
    const resetParams = new URLSearchParams(apiRequestMock.mock.calls[1][0].split('?')[1]);
    expect(resetParams.get('dateFrom')).toBeNull();
    expect(resetParams.get('page')).toBe('1');
  });

  it('tombol Berikutnya memuat halaman berikutnya dan menampilkan data baru', async () => {
    const pending = deferred<ReturnType<typeof makeAdminActivityPage>>();
    apiRequestMock.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    render(<ActivityLogViewer initialData={initialPage()} />);

    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    const [url] = apiRequestMock.mock.calls[0];
    const params = new URLSearchParams(url.split('?')[1]);
    expect(params.get('page')).toBe('2');

    pending.resolve(
      makeAdminActivityPage({
        pagination: { page: 2, pageSize: 25, total: 60, totalPages: 3 },
        logs: [
          {
            ...makeAdminActivityPage().logs[0],
            id: 'log-2',
            entityId: 'project-2',
          },
        ],
      }),
    );

    await waitFor(() => {
      expect(screen.getAllByText(/Halaman 2 dari 3/).length).toBeGreaterThan(0);
    });
    expect(screen.getByRole('button', { name: 'Sebelumnya' })).toBeEnabled();
  });

  it('menampilkan Alert error dan melepas status memuat saat fetch gagal', async () => {
    const pending = deferred<ReturnType<typeof makeAdminActivityPage>>();
    apiRequestMock.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    render(<ActivityLogViewer initialData={initialPage()} />);

    await user.click(screen.getByRole('button', { name: 'Kemarin' }));
    expect(screen.getByText('Memuat…')).toBeInTheDocument();

    pending.reject(new apiErrorClass('Gagal terhubung ke server.', 500, 'INTERNAL_ERROR'));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Gagal terhubung ke server.');
    });
    expect(screen.queryByText('Memuat…')).not.toBeInTheDocument();
  });
});
