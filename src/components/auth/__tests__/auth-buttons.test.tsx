// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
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
  usePathname: () => '/login',
}));

vi.mock('@/app/login/actions', () => ({
  demoLoginAction: vi.fn(async () => ({ error: null })),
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

import { ChangePasswordButton } from '../change-password-dialog';
import { LoginForm } from '../login-form';
import { LogoutButton } from '@/components/layout/logout-button';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('LogoutButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, href: 'http://localhost/' },
    });
  });

  it('memiliki type="button", memanggil POST /api/auth/logout, dan redirect ke /login', async () => {
    apiRequestMock.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<LogoutButton />);

    const button = screen.getByRole('button', { name: 'Keluar' });
    expect(button).toHaveAttribute('type', 'button');

    await user.click(button);

    expect(apiRequestMock).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' });
    await waitFor(() => {
      expect(window.location.href).toBe('/login');
    });
  });

  it('tetap redirect ke /login walau API logout gagal dan mencatat error', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    apiRequestMock.mockRejectedValue(new Error('jaringan gagal'));
    const user = userEvent.setup();
    render(<LogoutButton />);

    await user.click(screen.getByRole('button', { name: 'Keluar' }));

    await waitFor(() => {
      expect(window.location.href).toBe('/login');
    });
    expect(errorSpy).toHaveBeenCalledWith('[logout] Gagal memanggil endpoint logout:', expect.any(Error));
    errorSpy.mockRestore();
  });

  it('tidak ikut loading ketika komponen lain memanggil router.refresh()', async () => {
    let resolveLogout: (value: unknown) => void = () => undefined;
    apiRequestMock.mockReturnValue(
      new Promise((resolve) => {
        resolveLogout = resolve;
      }),
    );
    const user = userEvent.setup();
    function Sibling({ children }: { children: ReactNode }) {
      return (
        <div>
          <button type="button" onClick={() => routerMock.refresh()}>
            Refresh lain
          </button>
          {children}
        </div>
      );
    }

    render(
      <Sibling>
        <LogoutButton />
      </Sibling>,
    );

    const logout = screen.getByRole('button', { name: 'Keluar' });
    await user.click(logout);
    expect(logout).toBeDisabled();
    expect(logout).toHaveAttribute('aria-busy', 'true');

    await user.click(screen.getByRole('button', { name: 'Refresh lain' }));
    expect(routerMock.refresh).toHaveBeenCalledTimes(1);
    expect(logout).toBeDisabled();

    resolveLogout(undefined);
    await waitFor(() => expect(window.location.href).toBe('/login'));
  });
});

describe('ChangePasswordDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
  });

  async function openAndFill() {
    const user = userEvent.setup();
    render(<ChangePasswordButton />);
    await user.click(screen.getByRole('button', { name: 'Ganti Password' }));

    await user.type(screen.getByLabelText(/Password Saat Ini/i), 'passwordLama123');
    await user.type(screen.getByLabelText(/^Password Baru/i), 'passwordBaru456');
    await user.type(screen.getByLabelText(/Konfirmasi Password Baru/i), 'passwordBaru456');

    return user;
  }

  it('tombol Simpan Password melepas loading setelah 200 OK dan menampilkan sukses', async () => {
    apiRequestMock.mockResolvedValue(undefined);
    const user = await openAndFill();

    const save = screen.getByRole('button', { name: 'Simpan Password' });
    expect(save).toHaveAttribute('type', 'submit');

    await user.click(save);

    await waitFor(() => {
      expect(screen.getByText(/Password berhasil diubah/i)).toBeInTheDocument();
    });
    expect(apiRequestMock).toHaveBeenCalledWith('/api/auth/password', {
      method: 'PATCH',
      body: JSON.stringify({
        currentPassword: 'passwordLama123',
        newPassword: 'passwordBaru456',
      }),
    });
    expect(screen.getByRole('button', { name: 'Simpan Password' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Simpan Password' })).not.toHaveAttribute('aria-busy');
  });

  it.each([
    [400, 'Password saat ini tidak sesuai.'],
    [500, 'Terjadi kesalahan internal pada server.'],
  ])('melepas loading saat API gagal %i', async (status, message) => {
    let rejectRequest: (error: unknown) => void = () => undefined;
    apiRequestMock.mockReturnValue(
      new Promise((_, reject) => {
        rejectRequest = reject;
      }),
    );
    const user = await openAndFill();

    const save = screen.getByRole('button', { name: 'Simpan Password' });
    await user.click(save);

    expect(save).toBeDisabled();
    expect(save).toHaveAttribute('aria-busy', 'true');

    rejectRequest(new apiErrorClass(message, status, 'VALIDATION_ERROR'));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(message);
    });
    expect(screen.getByRole('button', { name: 'Simpan Password' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Simpan Password' })).not.toHaveAttribute('aria-busy');
  });

  it('tombol Tutup bertipe button dan menutup modal tanpa submit', async () => {
    const user = userEvent.setup();
    render(<ChangePasswordButton />);

    await user.click(screen.getByRole('button', { name: 'Ganti Password' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    const close = screen.getByRole('button', { name: 'Tutup' });
    expect(close).toHaveAttribute('type', 'button');
    await user.click(close);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(apiRequestMock).not.toHaveBeenCalled();
  });

  it('menampilkan pesan validasi lokal tanpa memanggil API', async () => {
    const user = userEvent.setup();
    render(<ChangePasswordButton />);
    await user.click(screen.getByRole('button', { name: 'Ganti Password' }));
    await user.type(screen.getByLabelText(/Password Saat Ini/i), 'passwordLama123');
    await user.type(screen.getByLabelText(/^Password Baru/i), 'pendek');
    await user.type(screen.getByLabelText(/Konfirmasi Password Baru/i), 'pendek');

    await user.click(screen.getByRole('button', { name: 'Simpan Password' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Password baru minimal 8 karakter.');
    expect(apiRequestMock).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Simpan Password' })).toBeEnabled();
  });
});

describe('LoginForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
  });

  it('tombol Masuk menampilkan error dan berhenti loading saat kredensial salah', async () => {
    let rejectLogin: (error: unknown) => void = () => undefined;
    apiRequestMock.mockReturnValue(
      new Promise((_, reject) => {
        rejectLogin = reject;
      }),
    );
    const user = userEvent.setup();
    render(
      <LoginForm
        demoAccounts={[]}
        quickFillEnabled={false}
        nextPath="/"
      />,
    );

    await user.type(screen.getByLabelText(/Username/i), 'admin');
    await user.type(screen.getByLabelText(/^Password/i), 'salah');

    const submit = screen.getByRole('button', { name: 'Masuk ke Workspace' });
    expect(submit).toHaveAttribute('type', 'submit');
    await user.click(submit);

    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute('aria-busy', 'true');

    rejectLogin(new apiErrorClass('Username atau password salah.', 401, 'UNAUTHORIZED'));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Username atau password salah.');
    });
    expect(submit).toBeEnabled();
    expect(submit).not.toHaveAttribute('aria-busy');
    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it('tombol Masuk redirect setelah sukses dan tidak memicu loading ganda', async () => {
    apiRequestMock.mockResolvedValue({ user: { id: 'user-admin' } });
    const user = userEvent.setup();
    render(<LoginForm demoAccounts={[]} quickFillEnabled={false} nextPath="/projects/1" />);

    await user.type(screen.getByLabelText(/Username/i), ' admin ');
    await user.type(screen.getByLabelText(/^Password/i), 'benar123');
    await user.click(screen.getByRole('button', { name: 'Masuk ke Workspace' }));

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith('/projects/1'));
    expect(routerMock.refresh).toHaveBeenCalled();
    expect(apiRequestMock).toHaveBeenCalledTimes(1);
    expect(apiRequestMock).toHaveBeenCalledWith('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'benar123' }),
    });
  });

  it('tombol tampilkan password dan Lupa Password bertipe button serta bekerja', async () => {
    const user = userEvent.setup();
    render(<LoginForm demoAccounts={[]} quickFillEnabled={false} nextPath="/" />);

    const password = screen.getByLabelText(/^Password/i);
    expect(password).toHaveAttribute('type', 'password');

    const toggle = screen.getByRole('button', { name: 'Tampilkan password' });
    expect(toggle).toHaveAttribute('type', 'button');
    await user.click(toggle);
    expect(password).toHaveAttribute('type', 'text');

    const forgot = screen.getByRole('button', { name: 'Lupa Password?' });
    expect(forgot).toHaveAttribute('type', 'button');
    await user.click(forgot);
    expect(screen.getByText(/reset password hanya dapat dilakukan oleh Admin/i)).toBeInTheDocument();
    expect(apiRequestMock).not.toHaveBeenCalled();
  });

  it('tombol akun demo bertipe submit dan terhubung ke form action', () => {
    render(
      <LoginForm
        demoAccounts={[{ username: 'admin', role: 'ADMIN', name: 'Administrator Sistem' }]}
        quickFillEnabled
        nextPath="/"
      />,
    );

    const demoButton = screen.getByRole('button', { name: /Administrator/i });
    expect(demoButton).toHaveAttribute('type', 'submit');
    expect(demoButton.closest('form')).not.toBeNull();
  });
});

