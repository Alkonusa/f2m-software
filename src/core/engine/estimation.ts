import Decimal from 'decimal.js';

import { roundMoney, type NumericInput } from './decimal';

/**
 * Engine murni modul Estimasi Budget Proyek.
 *
 * Aturan proyek: seluruh nominal uang dihitung dengan `decimal.js`
 * (tidak pernah memakai aritmetika float JavaScript).
 */

/** Pilihan UOM utama pada antarmuka. UOM lain dari Master Material tetap diterima. */
export const ESTIMATION_UOMS = ['MTR', 'BTG', 'PCS', 'LS', 'UNIT'] as const;
export type EstimationUom = (typeof ESTIMATION_UOMS)[number];

export interface EstimationAmountLine {
  qty: NumericInput | null | undefined;
  hargaSatuan: NumericInput | null | undefined;
}

export interface EstimationHeaderAmountLine extends EstimationAmountLine {
  headerId: string;
}

const ZERO_DECIMAL = new Decimal(0);

/** Konversi aman: nilai kosong/NaN/negatif dianggap 0. */
export function safeEstimationDecimal(value: NumericInput | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }

  try {
    const parsed = new Decimal(value);

    if (!parsed.isFinite() || parsed.isNegative()) {
      return new Decimal(0);
    }

    return parsed;
  } catch {
    return new Decimal(0);
  }
}

/** Total satu baris: qty × harga satuan, dibulatkan 2 desimal (HALF_UP). */
export function calculateLineTotal(line: EstimationAmountLine): Decimal {
  return roundMoney(
    safeEstimationDecimal(line.qty).mul(safeEstimationDecimal(line.hargaSatuan)),
    'total baris',
  );
}

/** Jumlah total sekumpulan baris (tanpa peduli header). */
export function calculateItemsTotal(items: readonly EstimationAmountLine[]): Decimal {
  return roundMoney(
    items.reduce<Decimal>((total, item) => total.plus(calculateLineTotal(item)), ZERO_DECIMAL),
    'total item',
  );
}

/** Total satu Kode Budget: hanya baris dengan `headerId` yang sama. */
export function calculateHeaderTotal(
  items: readonly EstimationHeaderAmountLine[],
  headerId: string,
): Decimal {
  return calculateItemsTotal(items.filter((item) => item.headerId === headerId));
}

/** Total Estimasi Keseluruhan: seluruh baris dihitung tepat satu kali. */
export function calculateGrandTotal(items: readonly EstimationAmountLine[]): Decimal {
  return calculateItemsTotal(items);
}

/**
 * Format Rupiah Indonesia ("Rp 1.500.000").
 * Nilai diambil dari Decimal, bukan hasil aritmetika float.
 */
export function formatRupiah(value: NumericInput | null | undefined): string {
  const amount = safeEstimationDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const formatted = Number(amount.toFixed(2)).toLocaleString('id-ID', {
    maximumFractionDigits: 2,
  });

  return `Rp ${formatted}`;
}

const ROMAN_VALUES: ReadonlyArray<readonly [number, string]> = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
];

const ROMAN_DIGITS: Readonly<Record<string, number>> = {
  I: 1,
  V: 5,
  X: 10,
  L: 50,
  C: 100,
  D: 500,
  M: 1000,
};

export function toRomanNumeral(value: number): string {
  if (!Number.isInteger(value) || value < 1 || value > 3999) {
    throw new RangeError('Nomor kelompok kode budget di luar rentang yang didukung.');
  }

  let remaining = value;
  let result = '';

  for (const [amount, symbol] of ROMAN_VALUES) {
    while (remaining >= amount) {
      result += symbol;
      remaining -= amount;
    }
  }

  return result;
}

export function fromRomanNumeral(roman: string): number {
  const upper = roman.trim().toUpperCase();
  let total = 0;

  for (let index = 0; index < upper.length; index += 1) {
    const current = ROMAN_DIGITS[upper[index]] ?? 0;
    const next = ROMAN_DIGITS[upper[index + 1]] ?? 0;
    total += current < next ? -current : current;
  }

  return total;
}

/**
 * Urutan numerik sebuah kode budget: "I.A" = 0, "I.B" = 1, "I.Z" = 25, "II.A" = 26.
 * Kode yang tidak dikenali mengembalikan `null`.
 */
export function budgetCodeSequence(code: string): number | null {
  const match = /^([IVXLCDM]+)\.([A-Z])$/.exec(code.trim().toUpperCase());

  if (!match) {
    return null;
  }

  const group = fromRomanNumeral(match[1]);
  const letter = match[2].charCodeAt(0) - 65;

  if (group < 1) {
    return null;
  }

  return (group - 1) * 26 + letter;
}

/** Kode budget berikutnya (auto increment): I.A → I.B → … → I.Z → II.A. */
export function nextBudgetCode(existingCodes: readonly string[]): string {
  const maxSequence = existingCodes.reduce((max, code) => {
    const sequence = budgetCodeSequence(code);
    return sequence !== null && sequence > max ? sequence : max;
  }, -1);

  const next = maxSequence + 1;
  const group = Math.floor(next / 26) + 1;
  const letter = String.fromCharCode(65 + (next % 26));

  return `${toRomanNumeral(group)}.${letter}`;
}

/** Nomor baris berikutnya untuk satu header: "I.A.1" → "I.A.2". */
export function nextItemNo(kodeBudget: string, existingNos: readonly string[]): string {
  const prefix = `${kodeBudget}.`;
  const maxSequence = existingNos.reduce((max, no) => {
    if (!no.startsWith(prefix)) {
      return max;
    }

    const sequence = Number.parseInt(no.slice(prefix.length), 10);

    return Number.isFinite(sequence) && sequence > max ? sequence : max;
  }, 0);

  return `${prefix}${maxSequence + 1}`;
}

const UOM_ALIASES: Readonly<Record<string, string>> = {
  M: 'MTR',
  MTR: 'MTR',
  METER: 'MTR',
  METRE: 'MTR',
  BTG: 'BTG',
  BATANG: 'BTG',
  PCS: 'PCS',
  PC: 'PCS',
  UNIT: 'UNIT',
  UNT: 'UNIT',
  LS: 'LS',
  LOT: 'LS',
};

/** Menormalkan satuan dari Master Material menjadi UOM tampilan yang konsisten. */
export function normalizeUom(value: string | null | undefined): string {
  const raw = (value ?? '').trim().toUpperCase();

  if (raw === '') {
    return 'UNIT';
  }

  const alias = UOM_ALIASES[raw];

  if (alias) {
    return alias;
  }

  return raw.slice(0, 16);
}
