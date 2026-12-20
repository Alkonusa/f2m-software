import Decimal from 'decimal.js';

import { summarizeQtyByUom } from '@/core/engine/fpbBudget';
import {
  formatDocumentPeriod,
  normalizeDocumentSegment,
  OPERATIONAL_BRANCH_CODE,
  wibPeriodParts,
} from '@/core/engine/operational';

/**
 * Penyimpanan & kalkulasi murni mockup FPB + budget pool.
 *
 * Mockup ini sengaja belum memakai API/Prisma: seluruh data disimpan di
 * localStorage browser agar alur bisa divalidasi ke PIC/QS/Direksi lebih dulu.
 * Semua nominal dihitung dengan `decimal.js`, bukan float.
 */

export type MockPool = 'ADDENDUM' | 'OVERBUDGET';

export type MockApprovalRole = 'PIC_PROYEK' | 'QS' | 'DIREKSI';

export type MockApprovalStatus =
  | 'MENUNGGU'
  | 'DISETUJUI'
  | 'DITOLAK'
  | 'KLARIFIKASI'
  | 'DIBATALKAN';

export type MockFpbStatus =
  | 'DIAJUKAN'
  | 'PERLU_KLARIFIKASI'
  | 'DISETUJUI'
  | 'DITOLAK';

export type MockApprovalDecision = 'APPROVE' | 'REJECT' | 'CLARIFY';

export interface MockMaterial {
  id: string;
  name: string;
  uom: string;
}

export interface MockBudgetItem {
  id: string;
  materialId: string | null;
  materialName: string;
  specification: string;
  uom: string;
  qty: string;
}

export interface MockBudgetPool {
  code: string;
  sourceReference: string;
  items: MockBudgetItem[];
}

export interface MockFpbItem {
  id: string;
  budgetItemId: string;
  materialName: string;
  specification: string;
  uom: string;
  qty: string;
  remainingQtyAtCreate: string;
  overQty: string;
}

export interface MockApprovalStep {
  id: string;
  role: MockApprovalRole;
  status: MockApprovalStatus;
  note: string;
  decidedAt: string | null;
}

export interface MockFpb {
  id: string;
  sequence: number;
  number: string;
  pool: MockPool;
  status: MockFpbStatus;
  note: string;
  createdAt: string;
  items: MockFpbItem[];
  steps: MockApprovalStep[];
}

export interface MockState {
  version: 1;
  projectCode: string;
  materials: MockMaterial[];
  budgets: Record<MockPool, MockBudgetPool>;
  fpbs: MockFpb[];
  counter: number;
}

export interface MockFpbSelection {
  budgetItemId: string;
  qty: string;
}

export const MOCK_STORAGE_KEY = 'f2m.fpb-budget-mockup.v1';

export const MOCK_POOLS: readonly MockPool[] = ['ADDENDUM', 'OVERBUDGET'];

export const MOCK_POOL_META: Record<
  MockPool,
  {
    label: string;
    shortLabel: string;
    description: string;
    approvalRoles: readonly MockApprovalRole[];
  }
> = {
  ADDENDUM: {
    label: 'Addendum (KT)',
    shortLabel: 'KT',
    description: 'Budget kerja tambah dengan sumber addendum/VO.',
    approvalRoles: ['QS', 'DIREKSI'],
  },
  OVERBUDGET: {
    label: 'Overbudget',
    shortLabel: 'OB',
    description: 'Budget di luar kontrak dengan plafon tersendiri.',
    approvalRoles: ['PIC_PROYEK', 'DIREKSI'],
  },
};

export const MOCK_ROLE_META: Record<
  MockApprovalRole,
  { label: string; description: string }
> = {
  PIC_PROYEK: {
    label: 'PIC Proyek',
    description: 'Verifikasi kebutuhan, qty, dan spesifikasi lapangan.',
  },
  QS: {
    label: 'QS',
    description: 'Verifikasi kuantitas, harga, dan kesesuaian addendum.',
  },
  DIREKSI: {
    label: 'Direksi',
    description: 'Keputusan akhir plafon, risiko, dan komitmen perusahaan.',
  },
};

/** State awal kosong; belum ada data demo. */
export function createEmptyMockState(): MockState {
  return {
    version: 1,
    projectCode: 'MTM',
    materials: [],
    budgets: {
      ADDENDUM: { code: 'KT-01', sourceReference: '', items: [] },
      OVERBUDGET: { code: 'OB-01', sourceReference: '', items: [] },
    },
    fpbs: [],
    counter: 0,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeMockMaterial(value: unknown): MockMaterial | null {
  if (!isRecord(value)) return null;

  return {
    id: typeof value.id === 'string' && value.id ? value.id : createMockId('material'),
    name: typeof value.name === 'string' ? value.name : '',
    uom: typeof value.uom === 'string' ? value.uom : '',
  };
}

function normalizeBudgetItem(value: unknown): MockBudgetItem | null {
  if (!isRecord(value)) return null;

  return {
    id: typeof value.id === 'string' && value.id ? value.id : createMockId('budget-item'),
    materialId: typeof value.materialId === 'string' && value.materialId ? value.materialId : null,
    materialName: typeof value.materialName === 'string' ? value.materialName : '',
    specification: typeof value.specification === 'string' ? value.specification : '',
    uom: typeof value.uom === 'string' ? value.uom : '',
    qty: typeof value.qty === 'string' ? value.qty : '',
  };
}

function normalizeBudgetPool(value: unknown, fallback: MockBudgetPool): MockBudgetPool {
  if (!isRecord(value)) return fallback;

  const items = Array.isArray(value.items)
    ? value.items
        .map(normalizeBudgetItem)
        .filter((item): item is MockBudgetItem => item !== null)
    : [];

  return {
    code: typeof value.code === 'string' && value.code ? value.code : fallback.code,
    sourceReference: typeof value.sourceReference === 'string' ? value.sourceReference : '',
    items,
  };
}

function isMockFpb(value: unknown): value is MockFpb {
  if (!isRecord(value)) return false;

  return (
    typeof value.id === 'string' &&
    typeof value.number === 'string' &&
    (value.pool === 'ADDENDUM' || value.pool === 'OVERBUDGET') &&
    Array.isArray(value.items) &&
    Array.isArray(value.steps)
  );
}

export function loadMockState(): MockState {
  const empty = createEmptyMockState();

  if (typeof window === 'undefined') return empty;

  try {
    const raw = window.localStorage.getItem(MOCK_STORAGE_KEY);
    if (!raw) return empty;

    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 1) return empty;

    const budgets = isRecord(parsed.budgets) ? parsed.budgets : {};
    const fpbs = Array.isArray(parsed.fpbs) ? parsed.fpbs.filter(isMockFpb) : [];
    const maxSequence = fpbs.reduce(
      (max, fpb) => (Number.isFinite(fpb.sequence) ? Math.max(max, fpb.sequence) : max),
      0,
    );
    const storedCounter =
      typeof parsed.counter === 'number' && Number.isFinite(parsed.counter)
        ? Math.trunc(parsed.counter)
        : 0;

    return {
      version: 1,
      projectCode:
        typeof parsed.projectCode === 'string' && parsed.projectCode.trim()
          ? parsed.projectCode
          : empty.projectCode,
      materials: Array.isArray(parsed.materials)
        ? parsed.materials
            .map(normalizeMockMaterial)
            .filter((material): material is MockMaterial => material !== null)
        : [],
      budgets: {
        ADDENDUM: normalizeBudgetPool(budgets.ADDENDUM, empty.budgets.ADDENDUM),
        OVERBUDGET: normalizeBudgetPool(budgets.OVERBUDGET, empty.budgets.OVERBUDGET),
      },
      fpbs,
      counter: Math.max(storedCounter, maxSequence),
    };
  } catch {
    return empty;
  }
}

export function saveMockState(state: MockState): void {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Mockup tetap berjalan walau localStorage penuh/diblokir.
  }
}

export function createMockId(prefix: string): string {
  const random =
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  return `${prefix}-${random}`;
}

/** Konversi aman ke Decimal; nilai kosong/tidak valid menjadi 0. */
export function toDecimal(value: Decimal.Value | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') return new Decimal(0);

  try {
    const decimal = new Decimal(value);
    return decimal.isNaN() ? new Decimal(0) : decimal;
  } catch {
    return new Decimal(0);
  }
}

export function nonNegativeDecimal(value: Decimal.Value | null | undefined): Decimal {
  const decimal = toDecimal(value);
  return decimal.isNegative() ? new Decimal(0) : decimal;
}

/** Ringkasan volume FPB per UOM; pengganti total Rupiah. */
export function fpbQtyByUom(fpb: MockFpb): Array<{ uom: string; qty: Decimal }> {
  return summarizeQtyByUom(fpb.items.map((item) => ({ uom: item.uom, qty: item.qty })));
}

export function fpbQtyByUomLabel(fpb: MockFpb): string {
  const rows = fpbQtyByUom(fpb);

  return rows.length === 0
    ? '—'
    : rows.map((row) => `${row.qty.toString()} ${row.uom}`).join(' · ');
}

/** Jumlah baris FPB yang qty-nya melebihi sisa. */
export function fpbOverLineCount(fpb: MockFpb): number {
  return fpb.items.filter((item) => nonNegativeDecimal(item.overQty).gt(0)).length;
}

/** Ada baris dengan qty melebihi sisa. */
export function fpbHasOverQty(fpb: MockFpb): boolean {
  return fpbOverLineCount(fpb) > 0;
}

/** FPB yang masih mengunci qty budget: diajukan, klarifikasi, atau disetujui. */
export function isFpbActive(fpb: MockFpb): boolean {
  return fpb.status !== 'DITOLAK';
}

export function itemActiveRequestedQty(
  state: MockState,
  budgetItemId: string,
  excludeFpbId?: string,
): Decimal {
  return state.fpbs.reduce((total, fpb) => {
    if (!isFpbActive(fpb)) return total;
    if (excludeFpbId && fpb.id === excludeFpbId) return total;

    const requested = fpb.items
      .filter((item) => item.budgetItemId === budgetItemId)
      .reduce((sum, item) => sum.plus(nonNegativeDecimal(item.qty)), new Decimal(0));

    return total.plus(requested);
  }, new Decimal(0));
}

/** Sisa qty mentah (boleh negatif) untuk ditampilkan sebagai minus. */
export function itemRemainingQtyRaw(
  state: MockState,
  pool: MockPool,
  budgetItemId: string,
  excludeFpbId?: string,
): Decimal {
  const item = state.budgets[pool].items.find((row) => row.id === budgetItemId);
  if (!item) return new Decimal(0);

  return nonNegativeDecimal(item.qty).minus(
    itemActiveRequestedQty(state, budgetItemId, excludeFpbId),
  );
}

/** Sisa qty yang masih boleh diminta; tidak pernah negatif. */
export function itemRemainingQty(
  state: MockState,
  pool: MockPool,
  budgetItemId: string,
  excludeFpbId?: string,
): Decimal {
  const remaining = itemRemainingQtyRaw(state, pool, budgetItemId, excludeFpbId);
  return remaining.isNegative() ? new Decimal(0) : remaining;
}

export function poolFpbTotals(
  state: MockState,
  pool: MockPool,
): {
  approvedCount: number;
  pendingCount: number;
  overLineCount: number;
} {
  let approvedCount = 0;
  let pendingCount = 0;
  let overLineCount = 0;

  for (const fpb of state.fpbs) {
    if (fpb.pool !== pool) continue;

    if (fpb.status === 'DISETUJUI') {
      approvedCount += 1;
      overLineCount += fpbOverLineCount(fpb);
    } else if (fpb.status === 'DIAJUKAN' || fpb.status === 'PERLU_KLARIFIKASI') {
      pendingCount += 1;
      overLineCount += fpbOverLineCount(fpb);
    }
  }

  return { approvedCount, pendingCount, overLineCount };
}

export function poolPosition(
  state: MockState,
  pool: MockPool,
): ReturnType<typeof poolFpbTotals> & {
  materialCount: number;
  negativeItemCount: number;
} {
  const totals = poolFpbTotals(state, pool);
  const items = state.budgets[pool].items;

  return {
    ...totals,
    materialCount: items.length,
    negativeItemCount: items.filter((item) =>
      itemRemainingQtyRaw(state, pool, item.id).isNegative(),
    ).length,
  };
}

export function buildMockFpbNumber(input: {
  sequence: number;
  pool: MockPool;
  projectCode: string;
  date?: Date;
}): string {
  const date = input.date ?? new Date();
  const { periodYear, periodMonth } = wibPeriodParts(date);
  const segments = [
    String(Math.max(1, Math.trunc(input.sequence))).padStart(4, '0'),
    'FPB-P',
  ];

  if (input.pool === 'ADDENDUM') {
    segments.push('KT');
  }

  segments.push(
    normalizeDocumentSegment(input.projectCode),
    OPERATIONAL_BRANCH_CODE,
    formatDocumentPeriod(periodYear, periodMonth),
  );

  return segments.join('/');
}

export function approvalChainFor(pool: MockPool): readonly MockApprovalRole[] {
  return MOCK_POOL_META[pool].approvalRoles;
}

export function createApprovalSteps(pool: MockPool): MockApprovalStep[] {
  return approvalChainFor(pool).map((role) => ({
    id: createMockId('step'),
    role,
    status: 'MENUNGGU',
    note: '',
    decidedAt: null,
  }));
}

/**
 * Membuat FPB dari pilihan budget saat ini. Nilai material, harga, sisa, dan
 * kelebihan qty di-snapshot agar riwayat tidak berubah saat budget diedit.
 */
export function createMockFpb(
  state: MockState,
  pool: MockPool,
  selections: readonly MockFpbSelection[],
  note: string,
  date: Date = new Date(),
): MockFpb | null {
  const budget = state.budgets[pool];
  const items: MockFpbItem[] = [];

  for (const selection of selections) {
    const budgetItem = budget.items.find((item) => item.id === selection.budgetItemId);
    if (!budgetItem) continue;

    const qty = nonNegativeDecimal(selection.qty);
    if (qty.lte(0)) continue;

    const remaining = itemRemainingQty(state, pool, budgetItem.id);
    const over = qty.minus(remaining);

    items.push({
      id: createMockId('fpb-item'),
      budgetItemId: budgetItem.id,
      materialName: budgetItem.materialName,
      specification: budgetItem.specification,
      uom: budgetItem.uom,
      qty: qty.toString(),
      remainingQtyAtCreate: remaining.toString(),
      overQty: over.isNegative() ? '0' : over.toString(),
    });
  }

  if (items.length === 0) return null;

  const sequence = state.counter + 1;

  return {
    id: createMockId('fpb'),
    sequence,
    number: buildMockFpbNumber({
      sequence,
      pool,
      projectCode: state.projectCode,
      date,
    }),
    pool,
    status: 'DIAJUKAN',
    note: note.trim(),
    createdAt: date.toISOString(),
    items,
    steps: createApprovalSteps(pool),
  };
}

export function currentApprovalStep(fpb: MockFpb): MockApprovalStep | null {
  return (
    fpb.steps.find((step) => step.status === 'MENUNGGU' || step.status === 'KLARIFIKASI') ??
    null
  );
}

export function decideMockStep(
  state: MockState,
  fpbId: string,
  stepId: string,
  decision: MockApprovalDecision,
  note: string,
): MockState {
  const now = new Date().toISOString();

  return {
    ...state,
    fpbs: state.fpbs.map((fpb) => {
      if (fpb.id !== fpbId) return fpb;

      const current = currentApprovalStep(fpb);
      if (!current || current.id !== stepId) return fpb;

      if (decision === 'CLARIFY') {
        return {
          ...fpb,
          status: 'PERLU_KLARIFIKASI' as const,
          steps: fpb.steps.map((step) =>
            step.id === stepId
              ? { ...step, status: 'KLARIFIKASI' as const, note: note.trim() }
              : step,
          ),
        };
      }

      const targetIndex = fpb.steps.findIndex((step) => step.id === stepId);
      const steps = fpb.steps.map((step, index) => {
        if (index === targetIndex) {
          return {
            ...step,
            status: (decision === 'APPROVE' ? 'DISETUJUI' : 'DITOLAK') as MockApprovalStatus,
            note: note.trim(),
            decidedAt: now,
          };
        }

        if (decision === 'REJECT' && index > targetIndex && step.status === 'MENUNGGU') {
          return { ...step, status: 'DIBATALKAN' as const };
        }

        return step;
      });

      const allApproved = steps.every((step) => step.status === 'DISETUJUI');

      return {
        ...fpb,
        status:
          decision === 'REJECT'
            ? ('DITOLAK' as const)
            : allApproved
              ? ('DISETUJUI' as const)
              : ('DIAJUKAN' as const),
        steps,
      };
    }),
  };
}

export function answerMockClarification(
  state: MockState,
  fpbId: string,
  answer: string,
): MockState {
  const trimmed = answer.trim();

  return {
    ...state,
    fpbs: state.fpbs.map((fpb) => {
      if (fpb.id !== fpbId) return fpb;

      return {
        ...fpb,
        status: 'DIAJUKAN' as const,
        steps: fpb.steps.map((step) => {
          if (step.status !== 'KLARIFIKASI') return step;

          return {
            ...step,
            status: 'MENUNGGU' as const,
            note: trimmed ? `${step.note}\nJawaban pengaju: ${trimmed}`.trim() : step.note,
          };
        }),
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// External store localStorage (dibaca komponen via useSyncExternalStore)
// ---------------------------------------------------------------------------

type MockStateListener = () => void;

const mockStateListeners = new Set<MockStateListener>();
const mockServerSnapshot = createEmptyMockState();
let mockClientSnapshot: MockState | null = null;

function emitMockStateChange(): void {
  for (const listener of mockStateListeners) listener();
}

export function subscribeMockState(listener: MockStateListener): () => void {
  mockStateListeners.add(listener);

  return () => {
    mockStateListeners.delete(listener);
  };
}

/** Snapshot klien: dibaca sekali dari localStorage, lalu di-cache. */
export function getMockStateSnapshot(): MockState {
  if (mockClientSnapshot === null) {
    mockClientSnapshot = loadMockState();
  }

  return mockClientSnapshot;
}

/** Snapshot stabil untuk SSR dan hidrasi. */
export function getMockServerSnapshot(): MockState {
  return mockServerSnapshot;
}

/** Menyimpan state baru ke localStorage dan memberi tahu seluruh subscriber. */
export function setMockState(next: MockState | ((prev: MockState) => MockState)): void {
  const resolved = typeof next === 'function' ? next(getMockStateSnapshot()) : next;

  mockClientSnapshot = resolved;
  saveMockState(resolved);
  emitMockStateChange();
}
