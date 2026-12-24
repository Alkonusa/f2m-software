// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { makePortfolio } from '@/test/fixtures';
import { PortfolioDashboard } from '../portfolio-dashboard';

describe('PortfolioDashboard', () => {
  it('menampilkan KPI arus kas dan matriks, tanpa tabel daftar proyek', () => {
    render(<PortfolioDashboard role="DIREKSI" portfolio={makePortfolio()} />);

    expect(screen.getByText('Saldo Kas Akhir')).toBeInTheDocument();
    expect(screen.getByText('Matriks Arus Kas Portofolio')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Cash Out' })).not.toBeInTheDocument();
    expect(screen.queryByText('Proyek Uji Coba')).not.toBeInTheDocument();
  });

  it('menautkan ke /daftar_proyek dan tidak ada tombol Tambah Proyek Baru', () => {
    render(<PortfolioDashboard role="ADMIN" portfolio={makePortfolio()} />);

    expect(screen.getByRole('link', { name: /Buka Daftar Proyek/ })).toHaveAttribute(
      'href',
      '/daftar_proyek',
    );
    expect(screen.queryByRole('button', { name: 'Tambah Proyek Baru' })).not.toBeInTheDocument();
  });
});
