import Decimal from 'decimal.js';
import { expect } from 'vitest';

/** Bandingkan nominal hingga 2 desimal tanpa toleransi floating point. */
export function expectMoney(actual: Decimal | null, expected: string | number): void {
  expect(actual).not.toBeNull();
  expect((actual as Decimal).toFixed(2)).toBe(new Decimal(expected).toFixed(2));
}

/** Bandingkan persentase hingga 4 desimal. */
export function expectPercent(actual: Decimal | null, expected: string | number): void {
  expect(actual).not.toBeNull();
  expect((actual as Decimal).toFixed(4)).toBe(new Decimal(expected).toFixed(4));
}
