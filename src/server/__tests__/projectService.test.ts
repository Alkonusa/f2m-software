// Regresi: Estimator klik "Simpan Proyek" di Master Data.
// Gejala dilaporkan: UI menampilkan error, tetapi setelah refresh proyek
// ternyata sudah tersimpan. Akar masalah: transaksi createProject sudah
// COMMIT, lalu `return getProjectDetail(...)` memanggil
// authorizeProjectAccess (read) yang hanya memberi akses global ke
// ADMIN/DIREKSI — Estimator non-anggota ditolak 403 SETELAH data masuk DB.

import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeContract {
  id: string;
  type: string;
  name: string;
  contractValue: Prisma.Decimal;
  dpPercentage: number | string | null;
  retentionPercentage: number | string | null;
  dpPaymentYear: number | null;
  dpPaymentMonth: number | null;
  signedDate: Date | string | null;
  sortOrder: number;
  billingMethod: string;
  billingTopDays: number | null;
  retentionPeriodMonths: number | null;
  _count: { progressPlans: number };
}

const state = vi.hoisted(() => ({
  project: null as Record<string, unknown> | null,
  contracts: [] as FakeContract[],
  divisions: [] as Array<Record<string, unknown>>,
}));

const ESTIMATOR = {
  id: 'user-estimator',
  username: 'estimator',
  email: null,
  name: 'Estimator',
  role: 'ESTIMATOR',
  isActive: true,
};

function enrichedProject() {
  if (!state.project) return null;
  return {
    ...state.project,
    contracts: state.contracts,
    divisions: state.divisions,
    members: [],
    _count: { divisions: state.divisions.length, budgetItems: 0 },
  };
}

vi.mock('../db', () => {
  const tx = {
    project: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.project = {
          ...data,
          id: 'project-1',
          createdAt: new Date('2026-01-05T00:00:00.000Z'),
          updatedAt: new Date('2026-01-05T00:00:00.000Z'),
        };
        return state.project;
      }),
    },
    division: {
      findMany: vi.fn(async () =>
        state.divisions.map((division) => ({ ...division, code: division.code })),
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const division = {
          id: `division-${state.divisions.length + 1}`,
          ...data,
          _count: { budgetItems: 0 },
        };
        state.divisions.push(division);
        return division;
      }),
    },
    contract: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const contract: FakeContract = {
          id: 'contract-1',
          type: String(data.type),
          name: String(data.name),
          contractValue: new Prisma.Decimal(String(data.contractValue)),
          dpPercentage: (data.dpPercentage as string | null) ?? null,
          retentionPercentage: (data.retentionPercentage as string | null) ?? null,
          dpPaymentYear: (data.dpPaymentYear as number | null) ?? null,
          dpPaymentMonth: (data.dpPaymentMonth as number | null) ?? null,
          signedDate: (data.signedDate as Date | string | null) ?? null,
          sortOrder: Number(data.sortOrder ?? 0),
          billingMethod: 'PROGRES_BULANAN',
          billingTopDays: null,
          retentionPeriodMonths: null,
          _count: { progressPlans: 0 },
        };
        state.contracts.push(contract);
        return contract;
      }),
    },
    projectMember: { create: vi.fn(async () => ({})) },
    activityLog: { create: vi.fn(async () => ({})) },
  };

  return {
    db: {
      user: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          where.id === ESTIMATOR.id ? ESTIMATOR : null,
        ),
      },
      project: {
        findUnique: vi.fn(
          async ({ where }: { where: { id?: string; code?: string } }) =>
            where.id === 'project-1' ? enrichedProject() : null,
        ),
      },
      // Estimator TIDAK menjadi anggota proyek baru (dialog tidak mengirim members).
      projectMember: { findUnique: vi.fn(async () => null) },
      division: {
        findMany: vi.fn(async () => state.divisions.map((division) => ({ ...division }))),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const division = {
            id: `division-${state.divisions.length + 1}`,
            ...data,
            _count: { budgetItems: 0 },
          };
          state.divisions.push(division);
          return division;
        }),
      },
      purchaseOrderItem: { count: vi.fn(async () => 0) },
      activityLog: { create: vi.fn(async () => ({})) },
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    },
    withTransaction: vi.fn(
      async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
    ),
    TRANSACTION_OPTIONS: { maxWait: 10_000, timeout: 20_000 },
  };
});

import {
  createProject,
  getProjectMasterDetail,
} from '../services/projectService';

const INPUT = {
  code: 'F2M-EST-001',
  name: 'Proyek Estimator',
  location: 'Merauke',
  ownerName: 'PT Owner',
  status: 'PERENCANAAN' as const,
  startDate: '2026-01-05',
  cashFlowStartYear: 2026,
  cashFlowStartMonth: 1,
  cashFlowEndYear: 2026,
  cashFlowEndMonth: 12,
  contracts: [
    {
      type: 'UTAMA' as const,
      name: 'Kontrak Utama',
      contractValue: '1000000000.00',
      dpPercentage: '20',
      retentionPercentage: '5',
      dpPaymentYear: null,
      dpPaymentMonth: null,
      signedDate: '2026-01-01',
      sortOrder: 0,
    },
  ],
};

describe('createProject (Simpan Proyek) — role ESTIMATOR', () => {
  beforeEach(() => {
    state.project = null;
    state.contracts = [];
    state.divisions = [];
  });

  it('berhasil tanpa error untuk Estimator non-anggota, dan proyek tersimpan', async () => {
    const result = await createProject(ESTIMATOR.id, INPUT);

    expect(result).toMatchObject({
      id: 'project-1',
      code: 'F2M-EST-001',
      name: 'Proyek Estimator',
    });
    expect(result.divisions).toHaveLength(5);
    expect(result.contracts).toHaveLength(1);
    expect(result.contracts[0]).toMatchObject({ name: 'Kontrak Utama' });
    // Data memang masuk DB — inilah yang terlihat setelah refresh.
    expect(state.project).not.toBeNull();
  });

  it('role di luar ADMIN/ESTIMATOR tetap ditolak sebelum ada proyek dibuat', async () => {
    await expect(createProject('user-pic-luar', INPUT)).rejects.toMatchObject({
      status: 401,
    });
    expect(state.project).toBeNull();
  });

  it('proyek lama tanpa divisi otomatis dipulihkan dengan 5 divisi standar (self-heal)', async () => {
    // Simulasi proyek lama yang datanya rusak: 0 divisi.
    state.project = {
      id: 'project-1',
      code: 'F2M-OLD-001',
      name: 'Proyek Lama Tanpa Divisi',
      status: 'AKTIF',
      location: null,
      ownerName: null,
      startDate: null,
      cashFlowStartYear: 2026,
      cashFlowStartMonth: 1,
      cashFlowEndYear: 2027,
      cashFlowEndMonth: 12,
      createdAt: new Date('2026-01-05T00:00:00.000Z'),
      updatedAt: new Date('2026-01-05T00:00:00.000Z'),
      contracts: [],
      members: [],
      _count: { divisions: 0, budgetItems: 0 },
    } as unknown as Record<string, unknown>;

    const first = await getProjectMasterDetail(ESTIMATOR.id, 'project-1');

    expect(first.divisions).toHaveLength(5);
    expect(first.divisions.map((division) => division.code)).toEqual([
      'A',
      'B',
      'C',
      'D',
      'E',
    ]);
    expect(state.divisions).toHaveLength(5);

    // Idempoten: panggilan kedua tidak menambah divisi.
    await getProjectMasterDetail(ESTIMATOR.id, 'project-1');
    expect(state.divisions).toHaveLength(5);
  });
});
