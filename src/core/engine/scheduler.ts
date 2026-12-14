import { addDays, format, isValid, parseISO, startOfDay, subDays } from 'date-fns';

/**
 * Konfigurasi lead-time tingkat proyek (hari kalender).
 * Nilai default mengikuti spesifikasi: MAX APPROVAL 20, MAX PO 18, JT DP 15, GIRO 2.
 */
export interface LeadTimeSettings {
  approvalLeadDays: number;
  poLeadDays: number;
  dpLeadDays: number;
  giroLeadDays: number;
}

export const DEFAULT_LEAD_TIME_SETTINGS: Readonly<LeadTimeSettings> = Object.freeze({
  approvalLeadDays: 20,
  poLeadDays: 18,
  dpLeadDays: 15,
  giroLeadDays: 2,
});

export type DateInput = Date | string;

export interface MilestoneInput {
  /** Tanggal target material tiba di lokasi. `null` menghasilkan seluruh milestone `null`. */
  mosTargetDate?: DateInput | null;
  /** Durasi produksi + pengiriman (hari) pada item PO. Default 0. */
  productionLeadDays?: number | null;
  /** Tempo pembayaran pelunasan setelah giro (TOP, hari). Default 0. */
  settlementTermDays?: number | null;
  /** Override konfigurasi lead-time proyek. */
  leadTimes?: Partial<LeadTimeSettings> | null;
}

export interface MilestoneResult {
  mosTargetDate: Date | null;
  productionStartDate: Date | null;
  maxApprovalDate: Date | null;
  maxPoDate: Date | null;
  dpDueDate: Date | null;
  giroDate: Date | null;
  settlementDueDate: Date | null;
}

export interface FormattedMilestoneResult {
  mosTargetDate: string | null;
  productionStartDate: string | null;
  maxApprovalDate: string | null;
  maxPoDate: string | null;
  dpDueDate: string | null;
  giroDate: string | null;
  settlementDueDate: string | null;
}

/** Normalisasi tanggal ke awal hari (kalender) agar bebas dari pergeseran zona waktu. */
export function parseCalendarDate(value: DateInput, field = 'tanggal'): Date {
  const parsed = typeof value === 'string' ? parseISO(value) : new Date(value.getTime());

  if (!isValid(parsed)) {
    throw new RangeError(`Nilai ${field} bukan tanggal yang valid.`);
  }

  return startOfDay(parsed);
}

/** Format tanggal baku `yyyy-MM-dd` (aman untuk serialisasi & perbandingan). */
export function formatIsoDate(value: Date | null): string | null {
  return value === null ? null : format(value, 'yyyy-MM-dd');
}

function resolveDayCount(value: number | null | undefined, fallback: number, field: string): number {
  if (value === null || value === undefined) {
    return fallback;
  }

  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${field} harus berupa bilangan bulat >= 0.`);
  }

  return value;
}

function resolveLeadTimes(overrides?: Partial<LeadTimeSettings> | null): LeadTimeSettings {
  return {
    approvalLeadDays: resolveDayCount(
      overrides?.approvalLeadDays,
      DEFAULT_LEAD_TIME_SETTINGS.approvalLeadDays,
      'approvalLeadDays',
    ),
    poLeadDays: resolveDayCount(overrides?.poLeadDays, DEFAULT_LEAD_TIME_SETTINGS.poLeadDays, 'poLeadDays'),
    dpLeadDays: resolveDayCount(overrides?.dpLeadDays, DEFAULT_LEAD_TIME_SETTINGS.dpLeadDays, 'dpLeadDays'),
    giroLeadDays: resolveDayCount(overrides?.giroLeadDays, DEFAULT_LEAD_TIME_SETTINGS.giroLeadDays, 'giroLeadDays'),
  };
}

const EMPTY_MILESTONES: MilestoneResult = Object.freeze({
  mosTargetDate: null,
  productionStartDate: null,
  maxApprovalDate: null,
  maxPoDate: null,
  dpDueDate: null,
  giroDate: null,
  settlementDueDate: null,
});

/**
 * Kalkulasi mundur 5 milestone dari tanggal MOS:
 * - maxApprovalDate   = MOS - (produksi + approvalLeadDays)
 * - maxPoDate         = MOS - (produksi + poLeadDays)
 * - dpDueDate         = MOS - (produksi + dpLeadDays)
 * - giroDate          = MOS - giroLeadDays
 * - settlementDueDate = giroDate + settlementTermDays
 *
 * Jika `mosTargetDate` null/undefined, seluruh milestone dikembalikan `null`
 * tanpa melempar error runtime.
 */
export function calculateMilestones(input: MilestoneInput): MilestoneResult {
  if (input.mosTargetDate === null || input.mosTargetDate === undefined) {
    return { ...EMPTY_MILESTONES };
  }

  const mosTargetDate = parseCalendarDate(input.mosTargetDate, 'mosTargetDate');
  const productionLeadDays = resolveDayCount(input.productionLeadDays, 0, 'productionLeadDays');
  const settlementTermDays = resolveDayCount(input.settlementTermDays, 0, 'settlementTermDays');
  const leadTimes = resolveLeadTimes(input.leadTimes);

  const productionStartDate = subDays(mosTargetDate, productionLeadDays);
  const giroDate = subDays(mosTargetDate, leadTimes.giroLeadDays);

  return {
    mosTargetDate,
    productionStartDate,
    maxApprovalDate: subDays(productionStartDate, leadTimes.approvalLeadDays),
    maxPoDate: subDays(productionStartDate, leadTimes.poLeadDays),
    dpDueDate: subDays(productionStartDate, leadTimes.dpLeadDays),
    giroDate,
    settlementDueDate: addDays(giroDate, settlementTermDays),
  };
}

/** Versi string `yyyy-MM-dd` dari hasil milestone (untuk API/Excel). */
export function formatMilestones(result: MilestoneResult): FormattedMilestoneResult {
  return {
    mosTargetDate: formatIsoDate(result.mosTargetDate),
    productionStartDate: formatIsoDate(result.productionStartDate),
    maxApprovalDate: formatIsoDate(result.maxApprovalDate),
    maxPoDate: formatIsoDate(result.maxPoDate),
    dpDueDate: formatIsoDate(result.dpDueDate),
    giroDate: formatIsoDate(result.giroDate),
    settlementDueDate: formatIsoDate(result.settlementDueDate),
  };
}
