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
  usePathname: () => '/projects/project-1',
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

import type { CashFlowItemPeriodDTO } from '@/lib/dto';

import { CashFlowTab } from '../cash-flow-tab';
import { ClosingTab } from '../closing-tab';
import { ToastProvider } from '@/components/ui/toast';
import { ProjectWorkspace } from '../project-workspace';
import {
  ADMIN_USER,
  makeCashFlow,
  makeProject,
  makeProjectActivityLog,
  makeProcurement,
  makeSnapshot,
  makeSnapshotDetail,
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

describe('CashFlowTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
  });

  it('tombol Tandai Lunas mengirim set-paid true, menonaktifkan tombol saat proses, dan refresh', async () => {
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    const notify = vi.fn();
    const user = userEvent.setup();
    render(
      <CashFlowTab
        project={makeProject()}
        cashFlow={makeCashFlow()}
        effectiveRole="ADMIN"
        notify={notify}
      />,
    );

    const buttons = screen.getAllByRole('button', { name: 'Tandai Lunas' });
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAttribute('type', 'button');
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false');

    await user.click(buttons[0]);
    expect(buttons[0]).toBeDisabled();
    expect(buttons[0]).toHaveAttribute('aria-busy', 'true');

    expect(apiRequestMock).toHaveBeenCalledWith('/api/projects/project-1/cashflow', {
      method: 'POST',
      body: JSON.stringify({
        action: 'set-paid',
        scheduleId: 'schedule-dp',
        payload: { isPaid: true },
      }),
    });

    pending.resolve(undefined);
    await waitFor(() => {
      expect(notify).toHaveBeenCalledWith('success', 'Pembayaran ditandai lunas.');
    });
    expect(routerMock.refresh).toHaveBeenCalled();
    expect(screen.getAllByRole('button', { name: 'Tandai Lunas' })[0]).toBeEnabled();
    expect(screen.getAllByRole('button', { name: 'Tandai Lunas' })[0]).not.toHaveAttribute(
      'aria-busy',
    );
  });

  it('tombol Lunas membatalkan status bayar (isPaid false) dan melepas loading saat gagal', async () => {
    const flow = makeCashFlow();
    flow.items[0].periods[0].isPaid = true;
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    const notify = vi.fn();
    const user = userEvent.setup();
    render(
      <CashFlowTab
        project={makeProject()}
        cashFlow={flow}
        effectiveRole="KEUANGAN"
        notify={notify}
      />,
    );

    const paid = screen.getByRole('button', { name: 'Lunas' });
    expect(paid).toHaveAttribute('aria-pressed', 'true');
    await user.click(paid);
    expect(paid).toBeDisabled();

    expect(apiRequestMock).toHaveBeenCalledWith('/api/projects/project-1/cashflow', {
      method: 'POST',
      body: JSON.stringify({
        action: 'set-paid',
        scheduleId: 'schedule-dp',
        payload: { isPaid: false },
      }),
    });

    pending.reject(new apiErrorClass('Periode terkunci.', 409, 'LOCKED'));
    await waitFor(() => {
      expect(notify).toHaveBeenCalledWith('danger', 'Periode terkunci.');
    });
    expect(screen.getByRole('button', { name: 'Lunas' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Lunas' })).not.toHaveAttribute('aria-busy');
  });

  it('jadwal pada periode terkunci tidak menampilkan tombol bayar', () => {
    const flow = makeCashFlow();
    flow.items[0].periods[0].isLocked = true;
    flow.items[0].periods[1].isLocked = true;

    render(
      <CashFlowTab
        project={makeProject()}
        cashFlow={flow}
        effectiveRole="ADMIN"
        notify={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Tandai Lunas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lunas' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Terkunci (Snapshot)')).toHaveLength(2);
  });

  it('role read-only (DIREKSI) melihat badge status tanpa tombol atau input progres', () => {
    render(
      <CashFlowTab
        project={makeProject()}
        cashFlow={makeCashFlow()}
        effectiveRole="DIREKSI"
        notify={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Tandai Lunas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simpan Progres' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simpan Realisasi' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Belum dibayar').length).toBeGreaterThan(0);
    const progressInputs = screen.getAllByLabelText(/Progres kumulatif Kontrak Utama/i);
    expect(progressInputs.length).toBeGreaterThan(0);
    progressInputs.forEach((input) => expect(input).toBeDisabled());
    const realizationInputs = screen.getAllByLabelText(/Progres realisasi Kontrak Utama/i);
    expect(realizationInputs.length).toBeGreaterThan(0);
    realizationInputs.forEach((input) => expect(input).toBeDisabled());
  });

  it('input progres kumulatif + Simpan Progres mengirim save-progress dan melepas loading', async () => {
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    const notify = vi.fn();
    const user = userEvent.setup();
    render(
      <CashFlowTab
        project={makeProject()}
        cashFlow={makeCashFlow()}
        effectiveRole="ADMIN"
        notify={notify}
      />,
    );

    const inputs = screen.getAllByLabelText(/Progres kumulatif Kontrak Utama/i);
    fireEvent.change(inputs[0], { target: { value: '10' } });

    const save = screen.getByRole('button', { name: 'Simpan Progres' });
    expect(save).toHaveAttribute('type', 'button');
    await user.click(save);
    expect(save).toBeDisabled();
    expect(save).toHaveAttribute('aria-busy', 'true');

    expect(apiRequestMock).toHaveBeenCalledWith('/api/projects/project-1/cashflow', {
      method: 'POST',
      body: JSON.stringify({
        action: 'save-progress',
        payload: {
          contractId: 'contract-1',
          plans: [{ periodYear: 2026, periodMonth: 1, cumulativeProgress: '10' }],
          replaceMissing: true,
        },
      }),
    });

    pending.reject(new apiErrorClass('Progres tidak valid.', 400, 'VALIDATION_ERROR'));
    await waitFor(() => {
      expect(notify).toHaveBeenCalledWith('danger', 'Progres tidak valid.');
    });
    expect(screen.getByRole('button', { name: 'Simpan Progres' })).toBeEnabled();
  });

  it('input realisasi kumulatif + Simpan Realisasi mengirim save-realization-progress dan melepas loading', async () => {
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    const notify = vi.fn();
    const user = userEvent.setup();
    render(
      <CashFlowTab
        project={makeProject()}
        cashFlow={makeCashFlow()}
        effectiveRole="ADMIN"
        notify={notify}
      />,
    );

    const inputs = screen.getAllByLabelText(/Progres realisasi Kontrak Utama/i);
    fireEvent.change(inputs[0], { target: { value: '15' } });

    const save = screen.getByRole('button', { name: 'Simpan Realisasi' });
    expect(save).toHaveAttribute('type', 'button');
    await user.click(save);
    expect(save).toBeDisabled();
    expect(save).toHaveAttribute('aria-busy', 'true');

    expect(apiRequestMock).toHaveBeenCalledWith('/api/projects/project-1/cashflow', {
      method: 'POST',
      body: JSON.stringify({
        action: 'save-realization-progress',
        payload: {
          contractId: 'contract-1',
          plans: [{ periodYear: 2026, periodMonth: 1, cumulativeProgress: '15' }],
          replaceMissing: true,
        },
      }),
    });

    pending.reject(new apiErrorClass('Realisasi tidak valid.', 400, 'VALIDATION_ERROR'));
    await waitFor(() => {
      expect(notify).toHaveBeenCalledWith('danger', 'Realisasi tidak valid.');
    });
    expect(screen.getByRole('button', { name: 'Simpan Realisasi' })).toBeEnabled();
  });

  it('matriks rencana diberi badge mode dan matriks realisasi tampil di bawahnya', () => {
    render(
      <CashFlowTab
        project={makeProject()}
        cashFlow={makeCashFlow()}
        effectiveRole="ADMIN"
        notify={vi.fn()}
      />,
    );

    expect(screen.getByText('Mode: Rencana (Proyeksi)')).toBeInTheDocument();
    expect(
      screen.getByText(/Matriks Cash Flow Bulanan \(Realisasi\)/),
    ).toBeInTheDocument();
  });

  it('tabel Cash In menampilkan kolom rencana, realisasi, deviasi, dan rincian realisasi', () => {
    render(
      <CashFlowTab
        project={makeProject()}
        cashFlow={makeCashFlow()}
        effectiveRole="ADMIN"
        notify={vi.fn()}
      />,
    );

    for (const header of [
      'Rencana %',
      'Realisasi %',
      'Deviasi',
      'Uang Rencana',
      'Uang Realisasi',
      'Pot. DP',
      'Retensi',
      'Netto',
      'Cash In',
    ]) {
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
  });

  it('tidak menampilkan aksi approval realisasi pada tabel Cash In maupun progres', () => {
    render(
      <CashFlowTab
        project={makeProject()}
        cashFlow={makeCashFlow()}
        effectiveRole="ADMIN"
        notify={vi.fn()}
      />,
    );

    expect(screen.queryByText('Status Realisasi')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Approve/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Realisasi Approved')).not.toBeInTheDocument();
  });

  it('Simpan Progres tanpa data menampilkan notifikasi tanpa memanggil API', async () => {
    const flow = makeCashFlow();
    flow.contracts[0].months[0].cumulativeProgress = null;
    const notify = vi.fn();
    const user = userEvent.setup();
    render(
      <CashFlowTab
        project={makeProject()}
        cashFlow={flow}
        effectiveRole="ADMIN"
        notify={notify}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Simpan Progres' }));
    expect(notify).toHaveBeenCalledWith('danger', 'Isi minimal satu bulan progres sebelum menyimpan.');
    expect(apiRequestMock).not.toHaveBeenCalled();
  });

  function makeTermCashFlow(
    status: 'BELUM_BAYAR' | 'GIRO_BEREDAR' | 'LUNAS' = 'BELUM_BAYAR',
    overrides: Partial<CashFlowItemPeriodDTO> = {},
  ) {
    const flow = makeCashFlow();
    flow.items[0].periods = [
      {
        scheduleId: 'term-1',
        paymentType: 'DP',
        termId: 'term-1',
        label: 'DP',
        paymentMethod: status === 'GIRO_BEREDAR' ? 'GIRO' : 'TRANSFER',
        termStatus: status,
        giroNumber: status === 'GIRO_BEREDAR' ? 'BG-001' : null,
        giroDueDate: status === 'GIRO_BEREDAR' ? '2026-03-31' : null,
        dueDate: '2026-01-31',
        periodYear: 2026,
        periodMonth: 1,
        amount: '2000000.00',
        isPaid: status === 'LUNAS',
        paidAt: null,
        isLocked: false,
        isClosedPeriod: false,
        ...overrides,
      },
    ];
    return flow;
  }

  it('ADMIN bisa menandai termin lunas lewat dialog aksi di tab Cash Flow', async () => {
    const user = userEvent.setup();
    apiRequestMock.mockResolvedValue(undefined);
    render(
      <ToastProvider>
        <CashFlowTab
          project={makeProject()}
          cashFlow={makeTermCashFlow()}
          effectiveRole="ADMIN"
          notify={vi.fn()}
        />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Bayar Termin' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Aksi Termin — DP/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Bayar Termin' }));

    await waitFor(() =>
      expect(apiRequestMock).toHaveBeenCalledWith('/api/finance/po/terms/term-1', {
        method: 'PATCH',
        body: JSON.stringify({ action: 'bayar', paymentMethod: 'TRANSFER' }),
      }),
    );
    expect(routerMock.refresh).toHaveBeenCalled();
  });

  it('termin GIRO_BEREDAR menampilkan aksi Cairkan Giro', () => {
    render(
      <CashFlowTab
        project={makeProject()}
        cashFlow={makeTermCashFlow('GIRO_BEREDAR')}
        effectiveRole="ADMIN"
        notify={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Cairkan Giro' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Batalkan Status Pembayaran' })).toBeInTheDocument();
  });

  it('termin terkunci Snapshot tidak menampilkan aksi pembayaran', () => {
    render(
      <CashFlowTab
        project={makeProject()}
        cashFlow={makeTermCashFlow('BELUM_BAYAR', { isLocked: true })}
        effectiveRole="ADMIN"
        notify={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Bayar Termin' })).not.toBeInTheDocument();
    expect(screen.getByText('Terkunci')).toBeInTheDocument();
  });

  it('role di luar ADMIN/KEUANGAN hanya melihat status termin', () => {
    render(
      <CashFlowTab
        project={makeProject()}
        cashFlow={makeTermCashFlow()}
        effectiveRole="PURCHASING"
        notify={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Bayar Termin' })).not.toBeInTheDocument();
    expect(screen.getByText('Hanya lihat')).toBeInTheDocument();
  });
});

describe('ClosingTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
  });

  function baseProps() {
    return {
      project: makeProject(),
      snapshots: [makeSnapshot()],
      activity: [makeProjectActivityLog()],
      closedPeriods: [],
      globalRole: 'ADMIN' as const,
      effectiveRole: 'ADMIN' as const,
      isAdmin: true,
      notify: vi.fn(),
    };
  }

  it('tombol Bekukan Periode membuat snapshot dan melepas loading pada sukses', async () => {
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    const props = baseProps();
    const user = userEvent.setup();
    render(<ClosingTab {...props} />);

    const nameInput = screen.getByPlaceholderText('Tutup Buku Desember 2026');
    fireEvent.change(nameInput, { target: { value: 'Tutup Buku Januari 2026' } });

    const submit = screen.getByRole('button', { name: 'Bekukan Periode' });
    expect(submit).toHaveAttribute('type', 'submit');
    await user.click(submit);
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute('aria-busy', 'true');

    expect(apiRequestMock).toHaveBeenCalledWith('/api/projects/project-1/cashflow', {
      method: 'POST',
      body: JSON.stringify({
        action: 'create-snapshot',
        payload: {
          snapshotName: 'Tutup Buku Januari 2026',
          periodYear: 2026,
          periodMonth: 1,
        },
      }),
    });

    pending.resolve({ snapshot: makeSnapshotDetail() });
    await waitFor(() => {
      expect(props.notify).toHaveBeenCalledWith('success', 'Snapshot periode berhasil dibekukan.');
    });
    expect(screen.getByRole('button', { name: 'Bekukan Periode' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Bekukan Periode' })).not.toHaveAttribute(
      'aria-busy',
    );
    expect(routerMock.refresh).toHaveBeenCalled();
  });

  it('Bekukan Periode melepas loading dan memberi notifikasi gagal saat API error', async () => {
    const pending = deferred<unknown>();
    apiRequestMock.mockReturnValue(pending.promise);
    const props = baseProps();
    const user = userEvent.setup();
    render(<ClosingTab {...props} />);

    fireEvent.change(screen.getByPlaceholderText('Tutup Buku Desember 2026'), {
      target: { value: 'Tutup Buku Januari 2026' },
    });
    const submit = screen.getByRole('button', { name: 'Bekukan Periode' });
    await user.click(submit);
    pending.reject(new apiErrorClass('Snapshot sudah ada.', 409, 'CONFLICT'));

    await waitFor(() => {
      expect(props.notify).toHaveBeenCalledWith('danger', 'Snapshot sudah ada.');
    });
    expect(screen.getByRole('button', { name: 'Bekukan Periode' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Bekukan Periode' })).not.toHaveAttribute(
      'aria-busy',
    );
  });

  it('tombol Lihat memuat snapshot, menampilkan modal, dan Tutup bertipe button', async () => {
    const pending = deferred<{ snapshot: ReturnType<typeof makeSnapshotDetail> }>();
    apiRequestMock.mockReturnValue(pending.promise);
    const props = baseProps();
    const user = userEvent.setup();
    render(<ClosingTab {...props} />);

    const view = screen.getByRole('button', { name: 'Lihat' });
    expect(view).toHaveAttribute('type', 'button');
    await user.click(view);
    expect(view).toBeDisabled();
    expect(view).toHaveAttribute('aria-busy', 'true');
    expect(apiRequestMock).toHaveBeenCalledWith(
      '/api/projects/project-1/cashflow/snapshots/snapshot-1',
    );

    pending.resolve({ snapshot: makeSnapshotDetail() });
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toHaveTextContent('Snapshot: Tutup Buku Januari 2026');
    });
    expect(screen.getByRole('button', { name: 'Lihat' })).toBeEnabled();

    const close = within(screen.getByRole('dialog')).getByRole('button', { name: 'Tutup' });
    expect(close).toHaveAttribute('type', 'button');
    await user.click(close);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('tombol Buka Kembali Periode nonaktif bila tidak ada periode tertutup', async () => {
    const props = baseProps();
    const user = userEvent.setup();
    render(<ClosingTab {...props} />);

    const open = screen.getByRole('button', { name: 'Buka Kembali Periode' });
    expect(open).toHaveAttribute('type', 'button');
    await user.click(open);

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Tidak ada periode yang sedang ditutup/i)).toBeInTheDocument();
    const submit = within(dialog).getByRole('button', { name: 'Buka Kembali Periode' });
    expect(submit).toBeDisabled();
    const cancel = within(dialog).getByRole('button', { name: 'Batal' });
    expect(cancel).toHaveAttribute('type', 'button');
    await user.click(cancel);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('membuka kembali periode tertutup mengirim reopen-period dan menutup modal', async () => {
    apiRequestMock.mockResolvedValue(undefined);
    const props = {
      ...baseProps(),
      closedPeriods: [{ periodYear: 2026, periodMonth: 1 }],
    };
    const user = userEvent.setup();
    render(<ClosingTab {...props} />);

    await user.click(screen.getByRole('button', { name: 'Buka Kembali Periode' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'Koreksi nominal PO yang salah input.' },
    });

    const submit = within(dialog).getByRole('button', { name: 'Buka Kembali Periode' });
    expect(submit).toBeEnabled();
    await user.click(submit);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(apiRequestMock).toHaveBeenCalledWith('/api/projects/project-1/cashflow', {
      method: 'POST',
      body: JSON.stringify({
        action: 'reopen-period',
        payload: {
          periodYear: 2026,
          periodMonth: 1,
          reason: 'Koreksi nominal PO yang salah input.',
        },
      }),
    });
    expect(props.notify).toHaveBeenCalledWith(
      'success',
      expect.stringContaining('berhasil dibuka kembali'),
    );
  });

  it('non-admin tanpa hak snapshot tidak melihat form tutup periode', () => {
    render(
      <ClosingTab
        {...baseProps()}
        globalRole="DIREKSI"
        effectiveRole="DIREKSI"
        isAdmin={false}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Bekukan Periode' })).not.toBeInTheDocument();
    expect(screen.getByText('Akses baca')).toBeInTheDocument();
  });
});

describe('ProjectWorkspace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
  });

  function workspaceProps(overrides: Partial<React.ComponentProps<typeof ProjectWorkspace>> = {}) {
    return {
      user: ADMIN_USER,
      project: makeProject(),
      procurement: makeProcurement(),
      cashFlow: makeCashFlow(),
      billings: [],
      snapshots: [makeSnapshot()],
      activity: [makeProjectActivityLog()],
      users: [],
      effectiveRole: 'ADMIN' as const,
      initialTab: 'master' as const,
      ...overrides,
    };
  }

  it('tombol Export Excel (.xlsx) bertipe button, mengunduh blob, menampilkan toast sukses, dan tidak mengunci tombol lain', async () => {
    const clicks: Array<{ href: string | null; download: boolean }> = [];
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicks.push({
          href: this.getAttribute('href'),
          download: this.hasAttribute('download'),
        });
      });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: async () => new Blob(['xlsx']),
    });
    vi.stubGlobal('fetch', fetchMock);
    const createObjectURL = vi.fn().mockReturnValue('blob:laporan-excel');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ProjectWorkspace {...workspaceProps()} />
      </ToastProvider>,
    );

    const exportButton = screen.getByRole('button', { name: /Export Excel \(\.xlsx\)/i });
    expect(exportButton).toHaveAttribute('type', 'button');
    expect(exportButton).toBeEnabled();

    await user.click(exportButton);

    await waitFor(() =>
      expect(screen.getByText('Laporan Excel berhasil diunduh.')).toBeInTheDocument(),
    );
    expect(fetchMock).toHaveBeenCalledWith('/api/projects/project-1/export');
    expect(clicks).toEqual([{ href: 'blob:laporan-excel', download: true }]);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:laporan-excel');
    expect(apiRequestMock).not.toHaveBeenCalled();
    expect(exportButton).toBeEnabled();
    expect(exportButton).not.toHaveAttribute('aria-busy');
    expect(screen.getByRole('button', { name: 'Simpan Perubahan' })).toBeEnabled();

    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('Export Excel gagal menampilkan toast error berbahasa Indonesia dan melepas loading', async () => {
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ error: { code: 'FORBIDDEN', message: 'Anda tidak berhak mengekspor proyek ini.' } }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ProjectWorkspace {...workspaceProps()} />
      </ToastProvider>,
    );

    const exportButton = screen.getByRole('button', { name: /Export Excel \(\.xlsx\)/i });
    await user.click(exportButton);

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Gagal mengekspor laporan Excel: Anda tidak berhak mengekspor proyek ini.',
      ),
    );
    expect(exportButton).toBeEnabled();
    expect(exportButton).not.toHaveAttribute('aria-busy');
    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('tab workspace bertipe button dan berpindah ke Matriks Cash Flow', async () => {
    const user = userEvent.setup();
    render(<ProjectWorkspace {...workspaceProps()} />);

    const cashflowTab = screen.getByRole('tab', { name: /Matriks Cash Flow & Progres/i });
    expect(cashflowTab).toHaveAttribute('type', 'button');
    expect(cashflowTab).toHaveAttribute('aria-selected', 'false');

    await user.click(cashflowTab);
    expect(cashflowTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'Simpan Progres' })).toBeInTheDocument();
  });

  it('tab Penagihan & Cash In menampilkan matriks penagihan', async () => {
    const user = userEvent.setup();
    render(<ProjectWorkspace {...workspaceProps()} />);

    const billingTab = screen.getByRole('tab', { name: /Penagihan & Cash In/i });
    expect(billingTab).toHaveAttribute('type', 'button');
    expect(billingTab).toHaveAttribute('aria-selected', 'false');

    await user.click(billingTab);

    expect(billingTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Matriks Cash In & Penagihan Bulanan')).toBeInTheDocument();
    expect(screen.getByText('Grafik Perbandingan Penagihan')).toBeInTheDocument();
  });

  it('kartu Activity Log pada tab Tutup Periode hanya tampil untuk ADMIN', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <ProjectWorkspace
        {...workspaceProps({ initialTab: 'closing', user: { ...ADMIN_USER, role: 'KEUANGAN' }, effectiveRole: 'KEUANGAN' })}
      />,
    );

    expect(screen.queryByText('Riwayat Aktivitas (Audit Trail)')).not.toBeInTheDocument();
    unmount();

    render(<ProjectWorkspace {...workspaceProps({ initialTab: 'closing' })} />);
    expect(screen.getByText('Riwayat Aktivitas (Audit Trail)')).toBeInTheDocument();
    void user;
  });
});
