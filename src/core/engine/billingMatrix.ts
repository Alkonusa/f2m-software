import Decimal from 'decimal.js';

import { ZERO, type NumericInput } from './decimal';
import { isValidPeriod, type Period } from './period';

/**
 * Matriks Penagihan & Cash In per periode bulanan.
 *
 * Baris yang dihasilkan:
 * 1. `rencanaTagihan`    : Rencana Tagihan (MonthlyProgressPlan → totalCashIn).
 * 2. `siapTagih`         : Realisasi Siap Tagih (MonthlyProgressRealization → realizedCashIn).
 * 3. `diajukan`          : Pengajuan Tagihan (masa depan `ContractBilling.submittedDate`).
 * 4. `cair`              : Pembayaran/Cash In Aktual (masa depan `ContractBilling.paidDate`).
 * 5. `unbilledWork`      : Kumulatif `siapTagih − diajukan`.
 * 6. `outstandingTagihan`: Kumulatif `diajukan − cair`.
 *
 * Modul ini murni: tanpa React/Next/Prisma/I/O.
 */

/**
 * Kontrak data untuk masa depan `ContractBilling`.
 * Belum ada di `prisma/schema.prisma`; diisi dari service setelah model disetujui.
 */
export interface BillingMatrixEntryInput extends Period {
  /** Nominal invoice yang diajukan pada periode ini. */
  submittedAmount?: NumericInput | null;
  /** Nominal yang sudah dibayar/cair pada periode ini. */
  paidAmount?: NumericInput | null;
  /** Periode pengajuan bila berbeda dari periode dasar entri. */
  submittedPeriod?: Period | null;
  /** Periode pembayaran/cair bila berbeda dari periode pengajuan. */
  paidPeriod?: Period | null;
}

export interface BillingMatrixContractMonthInput extends Period {
  /** Rencana tagihan bulan ini (termasuk DP awal, sama dengan cashInRencana). */
  totalCashIn?: string | number | null;
  /** Realisasi siap tagih bulan ini. */
  realizedCashIn?: string | number | null;
}

export interface BillingMatrixContractInput {
  months?: readonly BillingMatrixContractMonthInput[] | null;
}

export interface BillingMatrixMonthInput extends Period {
  totalCashIn?: string | number | null;
}

export interface BillingMatrixInput {
  /** Kolom periode matriks (dari `cashFlow.months`). */
  months?: readonly BillingMatrixMonthInput[] | null;
  contracts?: readonly BillingMatrixContractInput[] | null;
  /** Placeholder kosong sampai `ContractBilling` dimigrasi. */
  billingEntries?: readonly BillingMatrixEntryInput[] | null;
}

export interface BillingMatrixPoint extends Period {
  rencanaTagihan: number;
  siapTagih: number;
  diajukan: number;
  cair: number;
  unbilledWork: number;
  outstandingTagihan: number;
}

export interface BillingMatrixPeriodValue extends Period {
  amount: Decimal;
}

function keyOf(period: Period): string {
  return `${period.periodYear}-${String(period.periodMonth).padStart(2, '0')}`;
}

function readPeriod(value: BillingMatrixMonthInput): Period | null {
  if (!isValidPeriod(value)) {
    return null;
  }

  return { periodYear: value.periodYear, periodMonth: value.periodMonth };
}

/** Parse nominal aman: kosong, bukan angka, atau non-finite menjadi 0. */
function safeMoney(value: NumericInput | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') {
    return ZERO;
  }

  try {
    const parsed = new Decimal(value);
    return parsed.isFinite() ? parsed : ZERO;
  } catch {
    return ZERO;
  }
}

function addAmount(map: Map<string, Decimal>, period: Period, amount: Decimal): void {
  const key = keyOf(period);
  map.set(key, (map.get(key) ?? ZERO).plus(amount));
}

/** Konversi ke number chart yang selalu finite (tidak pernah NaN/Infinity). */
function chartNumber(value: Decimal | undefined): number {
  if (value === undefined) {
    return 0;
  }

  const numeric = value.toNumber();
  return Number.isFinite(numeric) ? numeric : 0;
}

/**
 * Membangun matriks penagihan per periode. Urutan baris mengikuti `months`.
 * Nilai kosong/tidak valid menjadi 0; kumulatif dihitung berurutan.
 */
export function buildBillingMatrix(input: BillingMatrixInput): BillingMatrixPoint[] {
  const months = input.months ?? [];
  const contracts = input.contracts;
  const billingEntries = input.billingEntries ?? [];

  const rencanaTagihan = new Map<string, Decimal>();
  const siapTagih = new Map<string, Decimal>();

  if (contracts !== undefined && contracts !== null) {
    for (const contract of contracts) {
      for (const month of contract.months ?? []) {
        const period = readPeriod(month);

        if (period === null) {
          continue;
        }

        addAmount(rencanaTagihan, period, safeMoney(month.totalCashIn));
        addAmount(siapTagih, period, safeMoney(month.realizedCashIn));
      }
    }
  } else {
    // Fallback snapshot/DTO lama tanpa kontrak: pakai total bulanan.
    for (const month of months) {
      const period = readPeriod(month);

      if (period === null) {
        continue;
      }

      addAmount(rencanaTagihan, period, safeMoney(month.totalCashIn));
    }
  }

  const diajukan = new Map<string, Decimal>();
  const cair = new Map<string, Decimal>();

  for (const entry of billingEntries) {
    if (!isValidPeriod(entry)) {
      continue;
    }

    const basePeriod = { periodYear: entry.periodYear, periodMonth: entry.periodMonth };
    const submittedPeriod = isValidPeriod(entry.submittedPeriod)
      ? entry.submittedPeriod
      : basePeriod;
    const paidPeriod = isValidPeriod(entry.paidPeriod)
      ? entry.paidPeriod
      : submittedPeriod;

    addAmount(diajukan, submittedPeriod, safeMoney(entry.submittedAmount));
    addAmount(cair, paidPeriod, safeMoney(entry.paidAmount));
  }

  let unbilledRunning = ZERO;
  let outstandingRunning = ZERO;

  return months.flatMap((month) => {
    const period = readPeriod(month);

    if (period === null) {
      return [];
    }

    const key = keyOf(period);
    const siapTagihValue = siapTagih.get(key) ?? ZERO;
    const diajukanValue = diajukan.get(key) ?? ZERO;
    const cairValue = cair.get(key) ?? ZERO;

    unbilledRunning = unbilledRunning.plus(siapTagihValue).minus(diajukanValue);
    outstandingRunning = outstandingRunning.plus(diajukanValue).minus(cairValue);

    return [
      {
        periodYear: period.periodYear,
        periodMonth: period.periodMonth,
        rencanaTagihan: chartNumber(rencanaTagihan.get(key)),
        siapTagih: chartNumber(siapTagihValue),
        diajukan: chartNumber(diajukanValue),
        cair: chartNumber(cairValue),
        unbilledWork: chartNumber(unbilledRunning),
        outstandingTagihan: chartNumber(outstandingRunning),
      },
    ];
  });
}
