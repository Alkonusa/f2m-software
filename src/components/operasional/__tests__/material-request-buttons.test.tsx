// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
}));

const apiRequestMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api')>();
  return { ...original, apiRequest: apiRequestMock };
});

import { ToastProvider } from '@/components/ui/toast';
import type {
  MaterialRequestBudgetSourceDTO,
  MaterialRequestDTO,
  MaterialRequestListDTO,
  MaterialRequestSummaryDTO,
} from '@/lib/dto';
import type { MaterialRequestFilters } from '@/lib/operasional';
import { MaterialRequestPage } from '../material-request-page';

const PROJECT = {
  id: 'prj-1',
  code: 'RSPK',
  name: 'Proyek Rumah Sakit',
  location: 'Surabaya',
};
const PARTY = { id: 'u-1', name: 'Farhan', role: 'ADMIN' };

const SUMMARY: MaterialRequestSummaryDTO = {
  id: 'fpb-1',
  requestNumber: '0001/FPB-P/RSPK/ATI-SBY/12-26',
  formNumber: '3192419',
  type: 'MATERIAL_UTAMA',
  status: 'DIAJUKAN',
  budgetPool: 'KONTRAK',
  project: PROJECT,
  requestedBy: PARTY,
  notes: 'FPB NO. 3192419 — pipa galvanis',
  itemCount: 1,
  totalEstimated: '1500000.00',
  qtyByUom: [{ uom: 'SAK', qty: '10' }],
  overItemCount: 0,
  submittedAt: '2026-12-20T01:00:00.000Z',
  createdAt: '2026-12-20T00:00:00.000Z',
  updatedAt: '2026-12-20T01:00:00.000Z',
};

const DETAIL: MaterialRequestDTO = {
  ...SUMMARY,
  approvedBy: null,
  approvedAt: null,
  rejectedBy: null,
  rejectedAt: null,
  rejectedReason: null,
  approvals: [
    {
      id: 'appr-1',
      step: 1,
      approverRole: 'DIREKSI',
      status: 'MENUNGGU',
      note: null,
      decidedBy: null,
      decidedAt: null,
    },
  ],
  items: [
    {
      id: 'item-1',
      estimationBudgetItemId: 'eb-1',
      materialMasterId: null,
      materialName: 'Semen Portland 50 kg',
      specification: '50 kg',
      deskripsiTarikan: '',
      uom: 'sak',
      qtyRequested: '10',
      estimatedUnitPrice: '150000.00',
      lineEstimate: '1500000.00',
      overQty: '0',
      budgetQtySnapshot: null,
      budgetUsedSnapshot: null,
      remainingQtySnapshot: null,
      kodeBudget: 'I.A',
      namaPekerjaan: 'Pekerjaan Persiapan',
      noEstimasi: 'I.A.1',
    },
  ],
};

const DRAFT: MaterialRequestDTO = {
  ...DETAIL,
  status: 'DRAFT',
  submittedAt: null,
};

const APPROVED: MaterialRequestDTO = {
  ...DETAIL,
  status: 'DISETUJUI',
  approvedBy: PARTY,
  approvedAt: '2026-12-20T02:00:00.000Z',
};

const REJECTED: MaterialRequestDTO = {
  ...DETAIL,
  status: 'DITOLAK',
  rejectedBy: PARTY,
  rejectedAt: '2026-12-20T02:00:00.000Z',
  rejectedReason: 'Harga terlalu tinggi',
};

const CANCELLED: MaterialRequestDTO = { ...DETAIL, status: 'DIBATALKAN' };

const NP_CREATED: MaterialRequestDTO = {
  ...DRAFT,
  id: 'fpb-np-1',
  requestNumber: '0002/FPB-NP/RSPK/FARHAN/ATI-SBY/12-26',
  type: 'NON_PROJECT',
  notes: 'FPB NO. 3192419',
  items: [
    {
      ...DETAIL.items[0],
      id: 'item-np-1',
      estimationBudgetItemId: null,
      materialMasterId: 'mat-1',
      materialName: 'Semen 50 kg',
      specification: null,
      uom: 'sak',
      estimatedUnitPrice: null,
      lineEstimate: null,
      kodeBudget: null,
      namaPekerjaan: null,
      noEstimasi: null,
    },
  ],
};

const ESTIMATION_SOURCE: MaterialRequestBudgetSourceDTO = {
  project: PROJECT,
  headers: [
    {
      id: 'hdr-1',
      kodeBudget: 'I.A',
      namaPekerjaan: 'Pekerjaan Persiapan',
      budgetKind: 'KONTRAK',
      sourceReference: null,
      items: [
        {
          id: 'eb-source-1',
          no: 'I.A.1',
          materialName: 'Besi Beton D13',
          specification: 'D13',
          deskripsiTarikan: '',
          uom: 'batang',
          qtyBudget: '100',
          qtyUsed: '0',
          qtyRemaining: '100',
          hargaSatuan: '125000.00',
        },
      ],
    },
  ],
  totalItems: 1,
};

const EMPTY_ESTIMATION: MaterialRequestBudgetSourceDTO = {
  project: PROJECT,
  headers: [],
  totalItems: 0,
};

const DATA: MaterialRequestListDTO = {
  page: { items: [SUMMARY], total: 1, page: 1, pageSize: 10, totalPages: 1 },
  counts: { total: 1, draft: 0, diajukan: 1, disetujui: 0, ditolak: 0, dibatalkan: 0 },
};

const PAGED_DATA: MaterialRequestListDTO = {
  page: { items: [SUMMARY], total: 25, page: 1, pageSize: 10, totalPages: 3 },
  counts: DATA.counts,
};

const FILTERS: MaterialRequestFilters = {
  q: '',
  type: 'all',
  status: 'all',
  projectId: 'all',
  page: 1,
};

interface ApiHandlers {
  detail?: MaterialRequestDTO;
  estimation?: MaterialRequestBudgetSourceDTO;
  materials?: { materials: Array<{ id: string; code: string; name: string; unit: string }> };
  action?: MaterialRequestDTO;
  create?: MaterialRequestDTO;
  patch?: MaterialRequestDTO;
}

/** Mock API terpusat: GET sumber, GET detail, POST aksi/create, PATCH, DELETE. */
function mockApi(handlers: ApiHandlers = {}) {
  apiRequestMock.mockImplementation((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';

    if (method === 'GET' && url.startsWith('/api/operasional/fpb/source/estimation')) {
      return Promise.resolve(handlers.estimation ?? EMPTY_ESTIMATION);
    }

    if (method === 'GET' && url.startsWith('/api/operasional/fpb/source/materials')) {
      return Promise.resolve(handlers.materials ?? { materials: [] });
    }

    if (method === 'GET' && url.startsWith('/api/operasional/fpb/')) {
      return Promise.resolve({ materialRequest: handlers.detail });
    }

    if (method === 'POST' && url.endsWith('/action')) {
      return Promise.resolve({ materialRequest: handlers.action });
    }

    if (method === 'POST' && url === '/api/operasional/fpb') {
      return Promise.resolve({ materialRequest: handlers.create });
    }

    if (method === 'PATCH') {
      return Promise.resolve({ materialRequest: handlers.patch });
    }

    if (method === 'DELETE') {
      return Promise.resolve(undefined);
    }

    return Promise.reject(new Error(`URL tak terduga: ${method} ${url}`));
  });
}

function renderPage({
  data = DATA,
  filters = FILTERS,
  viewerRole = 'ADMIN',
  pendingApprovals = { addendum: 0, overbudget: 0 },
}: {
  data?: MaterialRequestListDTO;
  filters?: MaterialRequestFilters;
  viewerRole?: string;
  pendingApprovals?: { addendum: number; overbudget: number };
} = {}) {
  return render(
    <ToastProvider>
      <MaterialRequestPage
        data={data}
        filters={filters}
        projects={[{ id: PROJECT.id, code: PROJECT.code, name: PROJECT.name }]}
        viewerRole={viewerRole}
        viewerId="u-1"
        actorName="Farhan"
        pendingApprovals={pendingApprovals}
      />
    </ToastProvider>,
  );
}

async function openDetail(
  user: ReturnType<typeof userEvent.setup>,
  detail: MaterialRequestDTO,
): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: 'Lihat' }));

  const dialog = await screen.findByRole('dialog');
  await within(dialog).findByRole('heading', {
    name: new RegExp(`Detail FPB ${detail.formNumber ?? detail.requestNumber}`),
  });

  return dialog;
}

function requestBody(url: string, method: string): Record<string, unknown> {
  const call = apiRequestMock.mock.calls.find(
    ([calledUrl, init]) => calledUrl === url && (init?.method ?? 'GET') === method,
  );

  expect(call).toBeDefined();

  return JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>;
}

describe('Operasional FPB: tombol & umpan balik', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequestMock.mockReset();
    routerMock.refresh.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('menampilkan KPI, kolom catatan, dan dialog Buat FPB dapat dibatalkan', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.getByText('Total FPB')).toBeInTheDocument();
    expect(screen.getAllByText('Diajukan').length).toBeGreaterThan(0);
    expect(screen.getByText(/FPB NO\. 3192419/)).toBeInTheDocument();

    const add = screen.getByRole('button', { name: 'Buat FPB' });
    expect(add).toHaveAttribute('type', 'button');
    await user.click(add);

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Buat Form Permintaan Barang')).toBeInTheDocument();
    expect(within(dialog).getAllByRole('radio')).toHaveLength(3);

    const cancel = within(dialog).getByRole('button', { name: 'Batal' });
    expect(cancel).toHaveAttribute('type', 'button');
    await user.click(cancel);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(apiRequestMock).not.toHaveBeenCalled();
  });

  it('menampilkan badge approval pada tombol FPB Addendum dan Overbudget', () => {
    renderPage({ pendingApprovals: { addendum: 3, overbudget: 1 } });

    expect(
      screen.getByRole('button', { name: 'FPB Addendum, 3 approval menunggu' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'FPB Overbudget, 1 approval menunggu' }),
    ).toBeInTheDocument();
  });

  it('FPB Non Project memakai pemilih Master Material semua kategori, bukan baris manual', async () => {
    mockApi({
      materials: {
        materials: [{ id: 'mat-1', code: 'MAT-0001', name: 'Semen 50 kg', unit: 'sak' }],
      },
    });

    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Buat FPB' }));
    const dialog = screen.getByRole('dialog');

    await user.click(within(dialog).getByRole('radio', { name: /FPB-NP/i }));

    expect(within(dialog).queryByLabelText('Cari item Estimation Budget')).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: 'Tambah Baris Manual' }),
    ).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Proyek/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Cari material')).toBeInTheDocument();

    expect(await within(dialog).findByText('Semen 50 kg')).toBeInTheDocument();
    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.stringContaining('scope=ALL'),
      expect.anything(),
    );

    await user.click(within(dialog).getByRole('button', { name: 'Tambah' }));

    expect(within(dialog).getByLabelText('QTY Semen 50 kg')).toBeInTheDocument();
  });

  it('regresi: menyimpan FPB-NP mengirim projectId, Master Material, dan catatan', async () => {
    mockApi({
      materials: {
        materials: [{ id: 'mat-1', code: 'MAT-0001', name: 'Semen 50 kg', unit: 'sak' }],
      },
      create: NP_CREATED,
    });

    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Buat FPB' }));
    const dialog = screen.getByRole('dialog');

    await user.type(
      within(dialog).getByLabelText(/Nomor FPB Manual/i),
      '001/FPB-NP/ATI-SBY/12-2026',
    );
    await user.selectOptions(within(dialog).getByLabelText(/Proyek/i), PROJECT.id);
    await user.click(within(dialog).getByRole('radio', { name: /FPB-NP/i }));
    expect(await within(dialog).findByText('Semen 50 kg')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Tambah' }));
    await user.type(within(dialog).getByLabelText(/Catatan/i), 'FPB NO. 3192419');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan Draft FPB' }));

    await waitFor(() => {
      expect(apiRequestMock).toHaveBeenCalledWith(
        '/api/operasional/fpb',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    const body = requestBody('/api/operasional/fpb', 'POST');
    expect(body.type).toBe('NON_PROJECT');
    expect(body.projectId).toBe(PROJECT.id);
    expect(body.formNumber).toBe('001/FPB-NP/ATI-SBY/12-2026');
    expect(body.notes).toBe('FPB NO. 3192419');
    expect(body.items).toEqual([
      expect.objectContaining({ materialMasterId: 'mat-1', qtyRequested: '1' }),
    ]);
  });

  it('menyimpan FPB-P mengirim item Estimation Budget dan qty', async () => {
    mockApi({ estimation: ESTIMATION_SOURCE, create: DETAIL });

    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Buat FPB' }));
    const dialog = screen.getByRole('dialog');

    await user.type(
      within(dialog).getByLabelText(/Nomor FPB Manual/i),
      '001/FPB-P/ATI-SBY/12-2026',
    );
    await user.selectOptions(within(dialog).getByLabelText(/Proyek/i), PROJECT.id);
    expect(await within(dialog).findByText(/Besi Beton D13/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Tambah' }));

    const qty = within(dialog).getByLabelText('QTY Besi Beton D13');
    await user.clear(qty);
    await user.type(qty, '2');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan Draft FPB' }));

    await waitFor(() => {
      expect(apiRequestMock).toHaveBeenCalledWith(
        '/api/operasional/fpb',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    const body = requestBody('/api/operasional/fpb', 'POST');
    expect(body.items).toEqual([
      expect.objectContaining({ estimationBudgetItemId: 'eb-source-1', qtyRequested: '2' }),
    ]);
  });

  it('detail DIAJUKAN: Setujui mengirim aksi approve', async () => {
    mockApi({ detail: DETAIL, action: APPROVED });
    const user = userEvent.setup();
    renderPage({ viewerRole: 'DIREKSI' });

    const dialog = await openDetail(user, DETAIL);
    await user.click(within(dialog).getByRole('button', { name: 'Setujui' }));

    await waitFor(() => {
      expect(apiRequestMock).toHaveBeenCalledWith(
        '/api/operasional/fpb/fpb-1/action',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    expect(requestBody('/api/operasional/fpb/fpb-1/action', 'POST')).toEqual({
      action: 'approve',
    });
  });

  it('detail DRAFT: Ajukan FPB mengirim aksi submit', async () => {
    mockApi({ detail: DRAFT, action: DETAIL });
    const user = userEvent.setup();
    renderPage();

    const dialog = await openDetail(user, DRAFT);
    await user.click(within(dialog).getByRole('button', { name: 'Ajukan FPB' }));

    await waitFor(() => {
      expect(apiRequestMock).toHaveBeenCalledWith(
        '/api/operasional/fpb/fpb-1/action',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    expect(requestBody('/api/operasional/fpb/fpb-1/action', 'POST')).toEqual({
      action: 'submit',
    });
  });

  it('detail DIAJUKAN: Tolak mewajibkan alasan lalu mengirim aksi reject', async () => {
    mockApi({ detail: DETAIL, action: REJECTED });
    const user = userEvent.setup();
    renderPage({ viewerRole: 'DIREKSI' });

    const dialog = await openDetail(user, DETAIL);
    await user.click(within(dialog).getByRole('button', { name: 'Tolak' }));

    const send = within(dialog).getByRole('button', { name: 'Kirim Penolakan' });
    expect(send).toBeDisabled();

    await user.type(within(dialog).getByLabelText(/Alasan penolakan/i), 'Harga terlalu tinggi');
    await user.click(send);

    await waitFor(() => {
      expect(apiRequestMock).toHaveBeenCalledWith(
        '/api/operasional/fpb/fpb-1/action',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    expect(requestBody('/api/operasional/fpb/fpb-1/action', 'POST')).toEqual({
      action: 'reject',
      reason: 'Harga terlalu tinggi',
    });
  });

  it('detail DRAFT: Batalkan mengirim aksi cancel', async () => {
    mockApi({ detail: DRAFT, action: CANCELLED });
    const user = userEvent.setup();
    renderPage();

    const dialog = await openDetail(user, DRAFT);
    await user.click(within(dialog).getByRole('button', { name: 'Batalkan' }));

    await waitFor(() => {
      expect(apiRequestMock).toHaveBeenCalledWith(
        '/api/operasional/fpb/fpb-1/action',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    expect(requestBody('/api/operasional/fpb/fpb-1/action', 'POST')).toEqual({
      action: 'cancel',
    });
  });

  it('detail DRAFT: Ubah membuka editor lalu menyimpan PATCH', async () => {
    mockApi({ detail: DRAFT, estimation: EMPTY_ESTIMATION, patch: DRAFT });
    const user = userEvent.setup();
    renderPage();

    const dialog = await openDetail(user, DRAFT);
    await user.click(within(dialog).getByRole('button', { name: 'Ubah' }));

    expect(await screen.findByText(/Ubah FPB 3192419/)).toBeInTheDocument();

    const editDialog = screen.getByRole('dialog');
    const qty = within(editDialog).getByLabelText('QTY Semen Portland 50 kg');
    await user.clear(qty);
    await user.type(qty, '3');
    await user.click(within(editDialog).getByRole('button', { name: 'Simpan Perubahan' }));

    await waitFor(() => {
      expect(apiRequestMock).toHaveBeenCalledWith(
        '/api/operasional/fpb/fpb-1',
        expect.objectContaining({ method: 'PATCH' }),
      );
    });

    const body = requestBody('/api/operasional/fpb/fpb-1', 'PATCH');
    expect(body.items).toEqual([
      expect.objectContaining({ estimationBudgetItemId: 'eb-1', qtyRequested: '3' }),
    ]);
  });

  it('detail DRAFT: Hapus meminta konfirmasi lalu mengirim DELETE', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    mockApi({ detail: DRAFT });

    const user = userEvent.setup();
    renderPage();

    const dialog = await openDetail(user, DRAFT);
    await user.click(within(dialog).getByRole('button', { name: 'Hapus' }));

    expect(window.confirm).toHaveBeenCalled();

    await waitFor(() => {
      expect(apiRequestMock).toHaveBeenCalledWith('/api/operasional/fpb/fpb-1', {
        method: 'DELETE',
      });
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('pagination: tombol Berikutnya membentuk URL halaman', async () => {
    const user = userEvent.setup();
    renderPage({ data: PAGED_DATA });

    expect(screen.getByText(/Menampilkan/i)).toHaveTextContent('Menampilkan 1–10 dari 25 data');

    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));

    await waitFor(() => {
      expect(routerMock.push).toHaveBeenCalledWith('/operasional/fpb?page=2');
    });
  });

  it('filter status mereset halaman dan dikirim ke URL', async () => {
    const user = userEvent.setup();
    renderPage({ data: PAGED_DATA });

    await user.selectOptions(screen.getByLabelText('Filter status FPB'), 'DIAJUKAN');

    await waitFor(() => {
      expect(routerMock.replace).toHaveBeenCalledWith(
        '/operasional/fpb?status=DIAJUKAN',
      );
    });
  });

  it('DIREKSI tidak melihat tombol kelola, tetapi tetap dapat memutuskan FPB', async () => {
    mockApi({ detail: DETAIL, action: APPROVED });
    const user = userEvent.setup();
    renderPage({ viewerRole: 'DIREKSI' });

    expect(screen.queryByRole('button', { name: 'Buat FPB' })).not.toBeInTheDocument();

    const dialog = await openDetail(user, DETAIL);

    expect(within(dialog).getByRole('button', { name: 'Setujui' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Tolak' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Batalkan' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Hapus' })).not.toBeInTheDocument();
  });
});
