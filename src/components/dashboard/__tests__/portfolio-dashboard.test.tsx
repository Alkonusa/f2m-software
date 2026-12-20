// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { makePortfolio } from '@/test/fixtures';
import { PortfolioDashboard } from '../portfolio-dashboard';

describe('PortfolioDashboard', () => {
  it('menampilkan KPI arus kas, matriks, dan kolom Cash Out pada daftar proyek', () => {
    render(<PortfolioDashboard role="DIREKSI" portfolio={makePortfolio()} />);

    expect(screen.getByText('Saldo Kas Akhir')).toBeInTheDocument();
    expect(screen.getByText('Matriks Arus Kas Portofolio')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Cash Out' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader', { name: 'Saldo Proyeksi' })).toHaveLength(2);
  });

  it('tidak lagi menampilkan tombol Tambah Proyek Baru untuk ADMIN', () => {
    render(<PortfolioDashboard role="ADMIN" portfolio={makePortfolio()} />);

    expect(screen.queryByRole('button', { name: 'Tambah Proyek Baru' })).not.toBeInTheDocument();
    expect(screen.getByText('Proyek Uji Coba')).toBeInTheDocument();
  });

  it('empty state ADMIN mengarahkan ke Master Proyek', () => {
    const base = makePortfolio();
    render(
      <PortfolioDashboard
        role="ADMIN"
        portfolio={makePortfolio({
          projects: [],
          months: [],
          totals: { ...base.totals, projectCount: 0 },
        })}
      />,
    );

    expect(screen.getByText('Belum ada proyek')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Buka Master Proyek' });
    expect(link).toHaveAttribute('href', '/master?tab=proyek');
    expect(screen.queryByRole('button', { name: 'Tambah Proyek Baru' })).not.toBeInTheDocument();
  });
});
