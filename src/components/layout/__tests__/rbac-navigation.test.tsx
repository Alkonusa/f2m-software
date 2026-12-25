// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const apiRequestMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api')>();
  return { ...original, apiRequest: apiRequestMock };
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => '/',
}));

import { AppShell } from '../app-shell';
import type { AuthUser } from '@/server/auth';
import type { Role } from '@/lib/roles';

const ROLES: Role[] = [
  'ADMIN',
  'DIREKSI',
  'ESTIMATOR',
  'PIC_PROYEK',
  'PM_PROYEK',
  'PURCHASING',
  'QS',
  'KEUANGAN',
];

function makeUser(role: Role): AuthUser {
  return {
    id: `user-${role.toLowerCase()}`,
    username: role.toLowerCase(),
    email: `${role.toLowerCase()}@f2m.local`,
    name: `Pengguna ${role}`,
    role,
  };
}

describe('Navigasi RBAC Sidebar & AppHeader', () => {
  it.each(ROLES)('role %s: menu dibatasi sesuai hak akses', (role) => {
    render(
      <AppShell user={makeUser(role)}>
        <p>Konten uji</p>
      </AppShell>,
    );

    if (role === 'ADMIN') {
      expect(screen.getAllByRole('link', { name: 'Kelola Anggota' }).length).toBeGreaterThan(0);
      expect(screen.getAllByRole('link', { name: 'Activity Log' }).length).toBeGreaterThan(0);
    } else {
      expect(screen.queryByRole('link', { name: 'Kelola Anggota' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Activity Log' })).not.toBeInTheDocument();
    }

    if (role === 'ADMIN' || role === 'ESTIMATOR') {
      expect(screen.getAllByRole('link', { name: 'Master Data' }).length).toBeGreaterThan(0);
    } else {
      expect(screen.queryByRole('link', { name: 'Master Data' })).not.toBeInTheDocument();
    }

    const canSeeFinance = ['ADMIN', 'DIREKSI', 'KEUANGAN', 'PURCHASING'].includes(role);

    if (canSeeFinance) {
      expect(screen.getAllByRole('link', { name: 'Semua PO' }).length).toBeGreaterThan(0);
    } else {
      expect(screen.queryByRole('link', { name: 'Semua PO' })).not.toBeInTheDocument();
    }

    const canSeePurchasing = ['ADMIN', 'DIREKSI', 'PURCHASING'].includes(role);

    if (canSeePurchasing) {
      expect(screen.getAllByRole('link', { name: 'PO Purchasing' }).length).toBeGreaterThan(0);
    } else {
      expect(screen.queryByRole('link', { name: 'PO Purchasing' })).not.toBeInTheDocument();
    }

    const canSeeBilling = ['ADMIN', 'DIREKSI', 'KEUANGAN', 'PIC_PROYEK'].includes(role);

    if (canSeeBilling) {
      expect(screen.getAllByRole('link', { name: 'Semua Tagihan' }).length).toBeGreaterThan(0);
    } else {
      expect(screen.queryByRole('link', { name: 'Semua Tagihan' })).not.toBeInTheDocument();
    }

    if (role === 'ESTIMATOR') {
      expect(screen.queryByRole('link', { name: /Portfolio Eksekutif/i })).not.toBeInTheDocument();
      expect(screen.getAllByRole('link', { name: 'Budget Proyek' }).length).toBeGreaterThan(0);
    } else {
      expect(screen.getByRole('link', { name: /Portfolio Eksekutif/i })).toHaveAttribute(
        'href',
        '/',
      );
    }
    expect(screen.getByRole('button', { name: 'Ganti Password' })).toHaveAttribute(
      'type',
      'button',
    );
    expect(screen.getByRole('button', { name: 'Keluar' })).toHaveAttribute('type', 'button');
  });
});
