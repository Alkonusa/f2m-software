// Logika murni modul KBS & Cashflow (Batch/Siklus) — tanpa react/next/@prisma/client.
import Decimal from 'decimal.js';
import { z } from 'zod';

export type KbsBatchStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'IN_REVIEW'
  | 'PENDING_APPROVAL'
  | 'REVISION'
  | 'APPROVED'
  | 'PAID'
  | 'REJECTED'
  | 'CANCELLED';

export type KbsPaymentType = 'TOPUP_KBS' | 'DIRECT_PAY';
export type KbsHrdStatus = 'NOT_REQUIRED' | 'PENDING' | 'APPROVED' | 'REVISED';
export type KbsBatchTransferStatus = 'PENDING' | 'PAID';

export const KBS_BATCH_STATUS_LABELS: Record<KbsBatchStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Diajukan',
  IN_REVIEW: 'Dalam Verifikasi',
  PENDING_APPROVAL: 'Menunggu Persetujuan',
  REVISION: 'Perlu Revisi',
  APPROVED: 'Disetujui',
  PAID: 'Dibayar',
  REJECTED: 'Ditolak',
  CANCELLED: 'Dibatalkan',
};

export const KBS_PAYMENT_TYPE_LABELS: Record<KbsPaymentType, string> = {
  TOPUP_KBS: 'Top Up KBS',
  DIRECT_PAY: 'Bayar Langsung',
};

export const KBS_HRD_STATUS_LABELS: Record<KbsHrdStatus, string> = {
  NOT_REQUIRED: 'Tidak Perlu HRD',
  PENDING: 'Menunggu HRD',
  APPROVED: 'Disetujui HRD',
  REVISED: 'Direvisi HRD',
};

export type Decimalish = string | number | Decimal;

const dec = (v: Decimalish | null | undefined) => new Decimal((v as any) ?? 0);

export function sumDecimal(values: (Decimalish | null | undefined)[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(dec(v)), new Decimal(0));
}

export function formatRupiahKbs(v: Decimalish | null | undefined): string {
  return 'Rp' + new Intl.NumberFormat('id-ID').format(Number(dec(v).toFixed(0)));
}

export function formatAkp(seq: number): string {
  return `AKP-${String(seq).padStart(6, '0')}`;
}

export interface RealisasiInput {
  nominalKlaim: Decimalish;
  nominalFinal?: Decimalish | null;
  statusHrd: KbsHrdStatus;
}

export interface CashflowInput {
  nominalDiajukan: Decimalish;
  nominalAcc?: Decimalish | null;
  tipeBayar: KbsPaymentType;
}

export interface BatchTotalsInput {
  saldoAwalKbs: Decimalish;
  realisasi: RealisasiInput[];
  cashflow: CashflowInput[];
}

export interface BatchTotals {
  totalBkkKlaim: Decimal;
  totalBkkFinal: Decimal;
  sisaSaldoRiil: Decimal;
  totalCfDiajukan: Decimal;
  totalCfAcc: Decimal;
  totalCfAccTopup: Decimal;
  totalCfAccDirect: Decimal;
  nominalTransferBersih: Decimal;
}

/** Nominal final = nominalFinal bila diisi, selain itu nominalKlaim. */
export function effectiveBkkFinal(item: { nominalKlaim: Decimalish; nominalFinal?: Decimalish | null }): Decimal {
  return item.nominalFinal == null || item.nominalFinal === '' ? dec(item.nominalKlaim) : dec(item.nominalFinal);
}

/** Nominal ACC = nominalAcc bila diisi, selain itu nominalDiajukan. */
export function effectiveCfAcc(item: { nominalDiajukan: Decimalish; nominalAcc?: Decimalish | null }): Decimal {
  return item.nominalAcc == null || item.nominalAcc === '' ? dec(item.nominalDiajukan) : dec(item.nominalAcc);
}

export function computeBatchTotals(input: BatchTotalsInput): BatchTotals {
  const totalBkkKlaim = sumDecimal(input.realisasi.map((r) => r.nominalKlaim));
  const totalBkkFinal = input.realisasi.reduce((a, r) => a.plus(effectiveBkkFinal(r)), new Decimal(0));
  const sisaSaldoRiil = dec(input.saldoAwalKbs).minus(totalBkkFinal);
  const totalCfDiajukan = sumDecimal(input.cashflow.map((c) => c.nominalDiajukan));
  const totalCfAcc = input.cashflow.reduce((a, c) => a.plus(effectiveCfAcc(c)), new Decimal(0));
  const totalCfAccTopup = input.cashflow
    .filter((c) => c.tipeBayar === 'TOPUP_KBS')
    .reduce((a, c) => a.plus(effectiveCfAcc(c)), new Decimal(0));
  const totalCfAccDirect = input.cashflow
    .filter((c) => c.tipeBayar === 'DIRECT_PAY')
    .reduce((a, c) => a.plus(effectiveCfAcc(c)), new Decimal(0));
  // Transfer Bersih KBS = Total CF Disetujui (TOPUP_KBS) - Sisa Saldo Riil (bisa negatif => saldo berlebih).
  const nominalTransferBersih = totalCfAccTopup.minus(sisaSaldoRiil);
  return {
    totalBkkKlaim,
    totalBkkFinal,
    sisaSaldoRiil,
    totalCfDiajukan,
    totalCfAcc,
    totalCfAccTopup,
    totalCfAccDirect,
    nominalTransferBersih,
  };
}

export function hasPendingHrd(items: RealisasiInput[]): boolean {
  return items.some((i) => i.statusHrd === 'PENDING');
}

export function canSubmitBatch(status: KbsBatchStatus, siklusKe: number, realisasiCount: number): { ok: true } | { ok: false; reason: string } {
  if (status !== 'DRAFT' && status !== 'REVISION') return { ok: false, reason: 'Batch hanya bisa diajukan dari status Draft/Revisi.' };
  if (siklusKe > 1 && realisasiCount < 1) return { ok: false, reason: 'Siklus 2+ wajib melampirkan realisasi (BKK/bon) periode sebelumnya.' };
  return { ok: true };
}

export function canMoveToPendingApproval(status: KbsBatchStatus, realisasi: RealisasiInput[]): { ok: true } | { ok: false; reason: string } {
  if (status !== 'IN_REVIEW' && status !== 'SUBMITTED') return { ok: false, reason: 'Status batch tidak valid untuk verifikasi.' };
  if (hasPendingHrd(realisasi)) return { ok: false, reason: 'Masih ada item dengan status HRD Pending. Selesaikan review HRD terlebih dahulu.' };
  return { ok: true };
}

export function canApproveBatch(status: KbsBatchStatus): boolean {
  return status === 'PENDING_APPROVAL';
}

export function canMarkPaid(status: KbsBatchStatus): boolean {
  return status === 'APPROVED';
}

export function isBatchLocked(status: KbsBatchStatus): boolean {
  return status === 'PAID' || status === 'REJECTED' || status === 'CANCELLED';
}

export interface PeriodRange {
  start: string; // yyyy-mm-dd
  end: string;   // yyyy-mm-dd
}

export function periodsOverlap(a: PeriodRange, b: PeriodRange): boolean {
  return !(a.end < b.start || a.start > b.end);
}

export interface ExistingClaim {
  projectId: string;
  coaId: string | null;
  periodeBebanMulai: string;
  periodeBebanSelesai: string;
  batchId: string;
  batchStatus: KbsBatchStatus;
}

export interface NewClaim {
  coaId: string | null;
  periodeBebanMulai: string;
  periodeBebanSelesai: string;
}

/** Deteksi tumpang tindih periode beban untuk proyek+COA yang sama pada batch aktif/terbayar. */
export function findOverlappingClaims(
  projectId: string,
  claims: NewClaim[],
  existing: ExistingClaim[],
  activeStatuses: KbsBatchStatus[] = ['DRAFT', 'SUBMITTED', 'IN_REVIEW', 'PENDING_APPROVAL', 'REVISION', 'APPROVED', 'PAID'],
): { index: number; coaId: string | null; conflictBatchId: string }[] {
  const conflicts: { index: number; coaId: string | null; conflictBatchId: string }[] = [];
  claims.forEach((claim, index) => {
    if (!claim.coaId) return;
    for (const ex of existing) {
      if (ex.projectId !== projectId) continue;
      if (ex.coaId !== claim.coaId) continue;
      if (!activeStatuses.includes(ex.batchStatus)) continue;
      if (periodsOverlap(
        { start: claim.periodeBebanMulai, end: claim.periodeBebanSelesai },
        { start: ex.periodeBebanMulai, end: ex.periodeBebanSelesai },
      )) {
        conflicts.push({ index, coaId: claim.coaId, conflictBatchId: ex.batchId });
        break;
      }
    }
  });
  return conflicts;
}

export interface LedgerRow {
  tanggal: string;
  projectId: string;
  batchId: string;
  tipeTransaksi: 'CF' | 'LK';
  keterangan: string;
  debet: Decimal;
  kredit: Decimal;
}

/**
 * Bentuk baris ledger dari batch PAID.
 * Hanya TOPUP_KBS yang masuk debet (CF). Realisasi (BKK) masuk kredit (LK).
 * DIRECT_PAY tidak masuk ledger.
 */
export function buildLedgerRowsForPaidBatch(input: {
  batchId: string;
  projectId: string;
  paidDate: string; // yyyy-mm-dd
  cashflow: Array<{ uraian: string; tipeBayar: KbsPaymentType; nominalAcc?: Decimalish | null; nominalDiajukan: Decimalish }>;
  realisasi: Array<{ uraian: string; nominalFinal?: Decimalish | null; nominalKlaim: Decimalish }>;
}): LedgerRow[] {
  const rows: LedgerRow[] = [];
  for (const cf of input.cashflow) {
    if (cf.tipeBayar !== 'TOPUP_KBS') continue;
    const amount = effectiveCfAcc(cf);
    if (amount.lte(0)) continue;
    rows.push({
      tanggal: input.paidDate,
      projectId: input.projectId,
      batchId: input.batchId,
      tipeTransaksi: 'CF',
      keterangan: cf.uraian,
      debet: amount,
      kredit: new Decimal(0),
    });
  }
  for (const lk of input.realisasi) {
    const amount = effectiveBkkFinal(lk);
    if (amount.lte(0)) continue;
    rows.push({
      tanggal: input.paidDate,
      projectId: input.projectId,
      batchId: input.batchId,
      tipeTransaksi: 'LK',
      keterangan: lk.uraian,
      debet: new Decimal(0),
      kredit: amount,
    });
  }
  return rows;
}

export function applyRunningBalance(startingBalance: Decimalish, rows: LedgerRow[]): Array<LedgerRow & { runningBalance: Decimal }> {
  let running = dec(startingBalance);
  return rows.map((row) => {
    running = running.plus(row.debet).minus(row.kredit);
    return { ...row, runningBalance: running };
  });
}

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD.');
const decimalStr = z.string().refine((v) => {
  if (v === '' || v == null) return false;
  const d = new Decimal(v);
  return d.isFinite() && d.gte(0);
}, 'Nominal harus angka >= 0.');
const decimalStrPos = z.string().refine((v) => {
  const d = new Decimal(v || '0');
  return d.isFinite() && d.gt(0);
}, 'Nominal harus lebih dari 0.');

export const kbsBatchItemRealisasiSchema = z.object({
  coaId: z.string().min(1).optional().nullable(),
  uraian: z.string().trim().min(1, 'Uraian realisasi wajib diisi.'),
  nominalKlaim: decimalStrPos,
  nominalFinal: z.string().optional().nullable(),
  alasanKoreksi: z.string().trim().optional().nullable(),
  statusHrd: z.enum(['NOT_REQUIRED', 'PENDING', 'APPROVED', 'REVISED']).default('NOT_REQUIRED'),
  fileBon: z.string().trim().optional().nullable(),
  refCfItemLaluId: z.string().optional().nullable(),
});

export const kbsBatchItemCfSchema = z.object({
  coaId: z.string().min(1).optional().nullable(),
  uraian: z.string().trim().min(1, 'Uraian CF wajib diisi.'),
  periodeBebanMulai: dateStr,
  periodeBebanSelesai: dateStr,
  nominalDiajukan: decimalStrPos,
  nominalAcc: z.string().optional().nullable(),
  catatanKoreksi: z.string().trim().optional().nullable(),
  tipeBayar: z.enum(['TOPUP_KBS', 'DIRECT_PAY']).default('TOPUP_KBS'),
  kanalBayar: z.enum(['SMEP', 'BU_LULUK', 'BU_REGINA', 'KANTOR']).optional().nullable(),
  penerimaNama: z.string().trim().optional().nullable(),
  penerimaRekening: z.string().trim().optional().nullable(),
}).refine((v) => v.periodeBebanMulai <= v.periodeBebanSelesai, {
  message: 'Periode beban mulai tidak boleh melebihi periode selesai.',
  path: ['periodeBebanSelesai'],
});

export const createKbsBatchSchema = z.object({
  projectId: z.string().min(1, 'Proyek wajib dipilih.'),
  entitasId: z.string().optional().nullable(),
  siklusKe: z.coerce.number().int().min(1).default(1),
  periodeMulai: dateStr,
  periodeSelesai: dateStr,
  note: z.string().trim().max(1000).optional().default(''),
  realisasi: z.array(kbsBatchItemRealisasiSchema).default([]),
  cashflow: z.array(kbsBatchItemCfSchema).min(1, 'Minimal satu item rencana CF.'),
  clientRequestId: z.string().optional().nullable(),
}).refine((v) => v.periodeMulai <= v.periodeSelesai, {
  message: 'Periode mulai tidak boleh melebihi periode selesai.',
  path: ['periodeSelesai'],
}).superRefine((v, ctx) => {
  if (v.siklusKe > 1 && v.realisasi.length < 1) {
    ctx.addIssue({ code: 'custom', message: 'Siklus 2+ wajib melampirkan realisasi (BKK/bon) periode sebelumnya.' });
  }
  v.realisasi.forEach((r, i) => {
    const finalVal = r.nominalFinal != null && r.nominalFinal !== '' ? new Decimal(r.nominalFinal) : null;
    const klaim = new Decimal(r.nominalKlaim);
    if (finalVal && !finalVal.eq(klaim) && !(r.alasanKoreksi && r.alasanKoreksi.trim())) {
      ctx.addIssue({ code: 'custom', message: `Alasan koreksi wajib diisi untuk realisasi baris ${i + 1}.`, path: ['realisasi', i, 'alasanKoreksi'] });
    }
  });
  v.cashflow.forEach((c, i) => {
    const acc = c.nominalAcc != null && c.nominalAcc !== '' ? new Decimal(c.nominalAcc) : null;
    const diajukan = new Decimal(c.nominalDiajukan);
    if (acc && !acc.eq(diajukan) && !(c.catatanKoreksi && c.catatanKoreksi.trim())) {
      ctx.addIssue({ code: 'custom', message: `Catatan koreksi wajib diisi untuk CF baris ${i + 1}.`, path: ['cashflow', i, 'catatanKoreksi'] });
    }
  });
});

export type CreateKbsBatchInput = z.infer<typeof createKbsBatchSchema>;

export const reviewKbsBatchSchema = z.object({
  batchId: z.string().min(1),
  version: z.coerce.number().int().min(0),
  realisasi: z.array(z.object({
    id: z.string().min(1),
    nominalFinal: z.string().optional().nullable(),
    alasanKoreksi: z.string().trim().optional().nullable(),
    statusHrd: z.enum(['NOT_REQUIRED', 'PENDING', 'APPROVED', 'REVISED']),
  })),
  cashflow: z.array(z.object({
    id: z.string().min(1),
    nominalAcc: z.string().optional().nullable(),
    catatanKoreksi: z.string().trim().optional().nullable(),
    tipeBayar: z.enum(['TOPUP_KBS', 'DIRECT_PAY']),
    kanalBayar: z.enum(['SMEP', 'BU_LULUK', 'BU_REGINA', 'KANTOR']).optional().nullable(),
  })),
});
export type ReviewKbsBatchInput = z.infer<typeof reviewKbsBatchSchema>;
