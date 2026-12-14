import Decimal from 'decimal.js';

/**
 * Helper agregasi nominal untuk tampilan.
 *
 * AGENTS.md mewajibkan `decimal.js` untuk seluruh penjumlahan uang, termasuk
 * agregasi baris pada matriks yang dirender di sisi klien.
 */
export function toDecimal(value: string | number | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }

  return new Decimal(value);
}

export function moneySum(values: Array<string | number | null | undefined>): string {
  return values.reduce<Decimal>((total, value) => total.plus(toDecimal(value)), new Decimal(0)).toFixed(2);
}

export function moneySub(left: string | number, right: string | number): string {
  return toDecimal(left).minus(toDecimal(right)).toFixed(2);
}

export function isNegativeMoney(value: string | number): boolean {
  return toDecimal(value).isNegative();
}
