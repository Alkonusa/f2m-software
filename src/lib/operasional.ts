/**
 * Helper murni modul Operasional Kantor (FPB): label, filter, URL, dan pagination.
 * Dipakai halaman server sekaligus komponen klien.
 */

import { MATERIAL_REQUEST_TYPE_CODES as ENGINE_TYPE_CODES } from '@/core/engine';

export type MaterialRequestTypeValue = 'MATERIAL_UTAMA' | 'MATERIAL_BANTU' | 'NON_PROJECT';
export type MaterialRequestStatusValue =
  | 'DRAFT'
  | 'DIAJUKAN'
  | 'PERLU_KLARIFIKASI'
  | 'DISETUJUI'
  | 'DITOLAK'
  | 'DIBATALKAN';

export interface MaterialRequestFilters {
  q: string;
  type: string;
  status: string;
  projectId: string;
  page: number;
}

export const MATERIAL_REQUEST_FILTER_ALL = 'all';

export const MATERIAL_REQUEST_TYPE_LABELS: Readonly<Record<string, string>> = Object.freeze({
  MATERIAL_UTAMA: 'Material Utama',
  MATERIAL_BANTU: 'Material Bantu',
  NON_PROJECT: 'Non Project',
});

/** Kode jenis FPB dari engine, dilebarkan agar mudah diindeks dengan string. */
export const MATERIAL_REQUEST_TYPE_CODES: Readonly<Record<string, string>> = ENGINE_TYPE_CODES;

export const MATERIAL_REQUEST_TYPE_DESCRIPTIONS: Readonly<Record<string, string>> =
  Object.freeze({
    MATERIAL_UTAMA: 'Material dari Estimation Budget proyek, dengan validasi sisa budgeting.',
    MATERIAL_BANTU: 'Material bantu dari Master Material, tanpa budgeting.',
    NON_PROJECT:
      'Kebutuhan kantor/alat bantu kerja dari seluruh Master Material; proyek dipilih untuk atribusi.',
  });

export const MATERIAL_REQUEST_STATUS_LABELS: Readonly<Record<string, string>> = Object.freeze({
  DRAFT: 'Draft',
  DIAJUKAN: 'Diajukan',
  PERLU_KLARIFIKASI: 'Perlu Klarifikasi',
  DISETUJUI: 'Disetujui',
  DITOLAK: 'Ditolak',
  DIBATALKAN: 'Dibatalkan',
});

export type MaterialRequestBadgeTone =
  | 'neutral'
  | 'info'
  | 'warning'
  | 'success'
  | 'danger'
  | 'violet';

export const MATERIAL_REQUEST_STATUS_TONES: Readonly<
  Record<string, MaterialRequestBadgeTone>
> = Object.freeze({
  DRAFT: 'neutral',
  DIAJUKAN: 'warning',
  PERLU_KLARIFIKASI: 'warning',
  DISETUJUI: 'success',
  DITOLAK: 'danger',
  DIBATALKAN: 'neutral',
});

export const MATERIAL_REQUEST_POOL_LABELS: Readonly<Record<string, string>> = Object.freeze({
  KONTRAK: 'Kontrak',
  ADDENDUM: 'Addendum (KT)',
  OVERBUDGET: 'Overbudget',
});

export const MATERIAL_REQUEST_POOL_TONES: Readonly<
  Record<string, MaterialRequestBadgeTone>
> = Object.freeze({
  KONTRAK: 'info',
  ADDENDUM: 'violet',
  OVERBUDGET: 'warning',
});

export const MATERIAL_REQUEST_TYPE_TONES: Readonly<
  Record<string, MaterialRequestBadgeTone>
> = Object.freeze({
  MATERIAL_UTAMA: 'info',
  MATERIAL_BANTU: 'warning',
  NON_PROJECT: 'neutral',
});

export const MATERIAL_REQUEST_STATUS_OPTIONS: ReadonlyArray<{
  value: MaterialRequestStatusValue;
  label: string;
}> = Object.freeze([
  { value: 'DRAFT', label: 'Draft' },
  { value: 'DIAJUKAN', label: 'Diajukan' },
  { value: 'PERLU_KLARIFIKASI', label: 'Perlu Klarifikasi' },
  { value: 'DISETUJUI', label: 'Disetujui' },
  { value: 'DITOLAK', label: 'Ditolak' },
  { value: 'DIBATALKAN', label: 'Dibatalkan' },
]);

export const MATERIAL_REQUEST_TYPE_OPTIONS: ReadonlyArray<{
  value: MaterialRequestTypeValue;
  label: string;
}> = Object.freeze([
  { value: 'MATERIAL_UTAMA', label: 'Material Utama' },
  { value: 'MATERIAL_BANTU', label: 'Material Bantu' },
  { value: 'NON_PROJECT', label: 'Non Project' },
]);

const TYPE_VALUES = new Set(MATERIAL_REQUEST_TYPE_OPTIONS.map((option) => option.value));
const STATUS_VALUES = new Set(MATERIAL_REQUEST_STATUS_OPTIONS.map((option) => option.value));

/** Nilai tipe yang sah atau `all`. */
export function normalizeMaterialRequestType(value: string | undefined): string {
  return value && TYPE_VALUES.has(value as MaterialRequestTypeValue)
    ? value
    : MATERIAL_REQUEST_FILTER_ALL;
}

/** Nilai status yang sah atau `all`. */
export function normalizeMaterialRequestStatus(value: string | undefined): string {
  return value && STATUS_VALUES.has(value as MaterialRequestStatusValue)
    ? value
    : MATERIAL_REQUEST_FILTER_ALL;
}

export function normalizeMaterialRequestPage(value: string | undefined): number {
  const parsed = Number.parseInt(value ?? '1', 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

/**
 * Menormalkan kata kunci pencarian FPB: trim, buang tanda bintang, dan rapikan
 * spasi. Pola kebiasaan pengguna seperti `*pipa*` atau `FPB *3192419*`
 * diperlakukan sebagai pencarian contains.
 */
export function normalizeMaterialRequestSearch(
  value: string | undefined,
): string | undefined {
  if (!value) {
    return undefined;
  }

  const normalized = value
    .replace(/\*/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();

  return normalized === '' ? undefined : normalized;
}

/** Menyusun URL /operasional/fpb dari filter; nilai kosong tidak ditulis. */
export function buildMaterialRequestUrl(
  filters: Partial<MaterialRequestFilters> = {},
): string {
  const params = new URLSearchParams();
  const query = filters.q?.trim();

  if (query) params.set('q', query);
  if (filters.type && filters.type !== MATERIAL_REQUEST_FILTER_ALL) params.set('type', filters.type);
  if (filters.status && filters.status !== MATERIAL_REQUEST_FILTER_ALL) {
    params.set('status', filters.status);
  }
  if (filters.projectId && filters.projectId !== MATERIAL_REQUEST_FILTER_ALL) {
    params.set('projectId', filters.projectId);
  }
  if (filters.page && filters.page > 1) params.set('page', String(filters.page));

  const search = params.toString();

  return search ? `/operasional/fpb?${search}` : '/operasional/fpb';
}

/** Rentang baris yang sedang ditampilkan: "1–10 dari 25". */
export function materialRequestPageRange(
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

/** Halaman efektif dijepit ke 1..totalPages; total kosong tetap halaman 1. */
export function resolveMaterialRequestPage(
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
