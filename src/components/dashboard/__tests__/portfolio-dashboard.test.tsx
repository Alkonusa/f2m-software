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
});
