// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

import { ToastProvider } from '@/components/ui/toast';
import type { FinanceBillingPageDTO } from '@/lib/dto';
import { FinanceBillingView } from '../finance-billing-view';

function makePage(overrides: Partial<FinanceBillingPageDTO> = {}): FinanceBillingPageDTO {
  return {
    rows: [
      {
        id: 'billing-1',
        projectId: 'project-1',
        projectCode: 'F2M-001',
        projectName: 'Proyek Gedung X',
        projectStatus: 'AKTIF',
        contractId: 'contract-1',
        contractName: 'Kontrak Utama',
        invoiceNumber: 'INV/001',
        periodYear: 2026,
        periodMonth: 6,
        submittedDate: '2026-06-01',
        dueDate: '2026-06-10',
        paidDate: null,
        amountNetto: '5000000.00',
        billedProgressPct: '10.0000',
        status: 'DIAJUKAN',
        displayStatus: 'OVERDUE',
        daysUntilDue: -5,
        isOverdue: true,
        notes: null,
      },
    ],
    kpis: {
      count: 1,
      notPaidCount: 1,
      paidCount: 0,
      totalAmount: '5000000.00',
      paidAmount: '0.00',
      outstandingAmount: '5000000.00',
      overdueAmount: '5000000.00',
      overdueCount: 1,
    },
    projectSummaries: [],
    filters: {
      projects: [{ id: 'project-1', code: 'F2M-001', name: 'Proyek Gedung X' }],
      statuses: ['SEMUA', 'DRAFT', 'DIAJUKAN', 'OVERDUE', 'LUNAS'],
    },
    today: '2026-06-15',
    pagination: { page: 1, pageSize: 25, total: 1, totalPages: 1 },
    generatedAt: '2026-06-15T01:00:00.000Z',
    ...overrides,
  };
}

function renderView(data: FinanceBillingPageDTO = makePage(), userRole = 'ADMIN') {
  return render(
    <ToastProvider>
      <FinanceBillingView initialData={data} userRole={userRole} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('FinanceBillingView', () => {
  it('menampilkan KPI, kolom tabel, dan data tagihan awal', () => {
    renderView();

    expect(screen.getByText('Total Nilai Tagihan')).toBeInTheDocument();
    expect(screen.getByText('Sudah Dibayar')).toBeInTheDocument();
    expect(screen.getByText('Outstanding')).toBeInTheDocument();
    expect(screen.getAllByText('Overdue').length).toBeGreaterThan(0);

    for (const header of [
      'No. Invoice',
      'Proyek',
      'Kontrak',
      'Jatuh Tempo',
      'Nominal',
      'Status',
      'Aksi',
    ]) {
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument();
    }

    expect(screen.getByText('INV/001')).toBeInTheDocument();
    expect(screen.getByText('Lewat 5 hari')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lihat Tagihan' })).toHaveAttribute(
      'href',
      '/projects/project-1?tab=billing',
    );
  });

  it('memuat ulang data saat filter proyek berubah', async () => {
    const user = userEvent.setup();
    apiRequestMock.mockResolvedValue(makePage());

    renderView();

    await user.selectOptions(screen.getByLabelText('Proyek'), 'project-1');

    await waitFor(() =>
      expect(apiRequestMock).toHaveBeenCalledWith(expect.stringContaining('projectId=project-1')),
    );
  });

  it('mengunduh laporan Excel dengan filter aktif', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['x']),
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock'),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    renderView();
    await user.click(screen.getByRole('button', { name: 'Export Excel' }));

    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/finance/tagihan/export?'));
    expect(
      await screen.findByText('Laporan Excel Semua Tagihan berhasil diunduh.'),
    ).toBeInTheDocument();
  });

  it('menampilkan empty state ketika tidak ada tagihan yang cocok', () => {
    renderView(
      makePage({
        rows: [],
        pagination: { page: 1, pageSize: 25, total: 0, totalPages: 1 },
      }),
    );

    expect(screen.getByText('Belum ada tagihan yang cocok')).toBeInTheDocument();
  });
});
