// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { makePortfolio } from '@/test/fixtures';
import { PortfolioProjectList } from '../portfolio-project-list';

describe('PortfolioProjectList', () => {
  it('menampilkan kolom daftar proyek dan Buka Workspace', () => {
    const portfolio = makePortfolio();
    render(
      <PortfolioProjectList
        role="DIREKSI"
        projects={portfolio.projects}
        projectCount={portfolio.totals.projectCount}
      />,
    );

    expect(screen.getByText('Proyek Uji Coba')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Cash Out' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader', { name: 'Saldo Proyeksi' })).toHaveLength(1);
    expect(screen.getByRole('link', { name: /Buka Workspace/ })).toHaveAttribute(
      'href',
      `/projects/${portfolio.projects[0].projectId}`,
    );
  });

  it('empty state ADMIN mengarahkan ke Master Proyek; non-ADMIN tidak', () => {
    const { rerender } = render(
      <PortfolioProjectList role="ADMIN" projects={[]} projectCount={0} />,
    );
    expect(screen.getByText('Belum ada proyek')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Buka Master Proyek' })).toHaveAttribute(
      'href',
      '/master?tab=proyek',
    );

    rerender(<PortfolioProjectList role="DIREKSI" projects={[]} projectCount={0} />);
    expect(screen.queryByRole('link', { name: 'Buka Master Proyek' })).not.toBeInTheDocument();
  });
});
