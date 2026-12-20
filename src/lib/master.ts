/**
 * Helper murni untuk navigasi Master Data: tab aktif, filter, dan URL.
 * Dipakai halaman server (/master) sekaligus komponen klien.
 */

export type MasterTabKey = 'proyek' | 'supplier' | 'material' | 'subkon';

export interface MasterFilters {
  q: string;
  status: string;
  category: string;
  page: number;
}

export const MASTER_TAB_LABELS: Record<MasterTabKey, string> = {
  proyek: 'Master Proyek',
  supplier: 'Master Supplier',
  material: 'Master Material',
  subkon: 'Master Subkon',
};

/** Status proyek yang boleh dipakai sebagai filter tab Master Proyek. */
export const PROJECT_MASTER_STATUS_FILTERS = [
  'PERENCANAAN',
  'AKTIF',
  'DITUNDA',
  'SELESAI',
  'ARSIP',
] as const;

/** Menyusun URL /master dari tab + filter. Parameter kosong tidak ditulis. */
export function buildMasterUrl(tab: MasterTabKey, filters: Partial<MasterFilters> = {}): string {
  const params = new URLSearchParams();
  params.set('tab', tab);

  const query = filters.q?.trim();
  if (query) {
    params.set('q', query);
  }

  if (filters.status && filters.status !== 'all') {
    params.set('status', filters.status);
  }

  if (filters.category && filters.category !== 'all') {
    params.set('category', filters.category);
  }

  if (filters.page && filters.page > 1) {
    params.set('page', String(filters.page));
  }

  return `/master?${params.toString()}`;
}

/**
 * Menormalkan filter status sesuai tab.
 *
 * - Tab Proyek memakai `ProjectStatus` (PERENCANAAN..ARSIP).
 * - Tab lain memakai status aktif/nonaktif master.
 * Nilai di luar daftar yang sah dikembalikan menjadi `all`.
 */
export function normalizeMasterStatus(
  tab: MasterTabKey,
  value: string | undefined,
): string {
  if (!value || value === 'all') {
    return 'all';
  }

  if (tab === 'proyek') {
    return (PROJECT_MASTER_STATUS_FILTERS as readonly string[]).includes(value)
      ? value
      : 'all';
  }

  return value === 'active' || value === 'inactive' ? value : 'all';
}

/** Rentang baris yang sedang ditampilkan: "1–10 dari 25". */
export function masterPageRange(
  page: number,
  pageSize: number,
  total: number,
): { from: number; to: number } {
  if (total === 0) {
    return { from: 0, to: 0 };
  }

  return {
    from: (page - 1) * pageSize + 1,
    to: Math.min(page * pageSize, total),
  };
}

/**
 * Halaman efektif: dijepit ke rentang 1..totalPages.
 * Saat total kosong, halaman tetap 1 dengan totalPages 0.
 */
export function resolveMasterPage(
  total: number,
  requestedPage: number,
  pageSize: number,
): { page: number; totalPages: number } {
  const totalPages = Math.ceil(total / pageSize);

  if (totalPages === 0) {
    return { page: 1, totalPages: 0 };
  }

  return { page: Math.min(Math.max(1, requestedPage), totalPages), totalPages };
}
