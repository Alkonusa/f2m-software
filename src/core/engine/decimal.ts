import Decimal from 'decimal.js';

// Konfigurasi global presisi tinggi: cukup untuk agregasi portofolio multi-proyek
// tanpa kehilangan presisi pada nilai miliaran/triliunan Rupiah.
Decimal.set({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -40,
  toExpPos: 40,
});

/** Nilai yang dapat dikonversi secara aman menjadi Decimal. */
export type NumericInput = Decimal | string | number;

export const ZERO = new Decimal(0);
export const HUNDRED = new Decimal(100);
export const MONEY_DECIMAL_PLACES = 2;
export const PERCENT_DECIMAL_PLACES = 4;

/**
 * Konversi nilai menjadi Decimal dengan validasi finite.
 * DILARANG melakukan aritmetika uang langsung dengan tipe `number`.
 */
export function toDecimal(value: NumericInput | null | undefined, field = 'nilai'): Decimal {
  if (value === null || value === undefined) {
    throw new TypeError(`Nilai ${field} wajib diisi.`);
  }

  const result = value instanceof Decimal ? value : new Decimal(value);

  if (!result.isFinite()) {
    throw new TypeError(`Nilai ${field} tidak valid (harus angka finite).`);
  }

  return result;
}

/** Pembulatan nominal Rupiah ke 2 desimal (ROUND_HALF_UP). */
export function roundMoney(value: NumericInput | Decimal, field = 'nominal'): Decimal {
  return toDecimal(value, field).toDecimalPlaces(MONEY_DECIMAL_PLACES, Decimal.ROUND_HALF_UP);
}

/** Pembulatan persentase/progres ke 4 desimal. */
export function roundPercent(value: NumericInput | Decimal, field = 'persentase'): Decimal {
  return toDecimal(value, field).toDecimalPlaces(PERCENT_DECIMAL_PLACES, Decimal.ROUND_HALF_UP);
}

/** Nominal persentase dari suatu basis, dibulatkan ke 2 desimal. */
export function percentOf(base: NumericInput, percentage: NumericInput, field = 'nominal'): Decimal {
  return roundMoney(toDecimal(base, field).mul(toDecimal(percentage, 'persentase')).div(HUNDRED), field);
}

/** Penjumlahan nominal dengan hasil dibulatkan 2 desimal. */
export function sumMoney(values: readonly NumericInput[]): Decimal {
  return roundMoney(
    values.reduce<Decimal>((total, value) => total.plus(toDecimal(value)), ZERO),
    'total',
  );
}

/** Validasi persentase berada pada rentang 0..100. */
export function assertPercentageRange(
  value: NumericInput,
  field = 'persentase',
  min = 0,
  max = 100,
): Decimal {
  const parsed = toDecimal(value, field);

  if (parsed.lt(min) || parsed.gt(max)) {
    throw new RangeError(`Nilai ${field} harus berada di antara ${min} dan ${max}.`);
  }

  return parsed;
}

/** Format nominal Rupiah baku dengan 2 desimal, tanpa pemisah ribuan. */
export function toMoneyString(value: NumericInput, field = 'nominal'): string {
  return roundMoney(value, field).toFixed(MONEY_DECIMAL_PLACES);
}

/** Nilai numerik mentah (untuk serialisasi JSON) tanpa notasi eksponensial. */
export function toPlainString(value: NumericInput, field = 'nilai'): string {
  return toDecimal(value, field).toFixed();
}
