import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';

const SENSITIVE_KEY_PATTERN = /password|token|secret|authorization|cookie/i;

export function isDecimalValue(value: unknown): value is Decimal {
  if (value === null || value === undefined) {
    return false;
  }

  if (value instanceof Prisma.Decimal || Decimal.isDecimal(value)) {
    return true;
  }

  return Prisma.Decimal.isDecimal(value as never);
}

/** Konversi nominal uang apa pun (Decimal Prisma/engine, string) menjadi string 2 desimal. */
export function decimalToMoneyString(value: unknown): string {
  if (value === null || value === undefined) {
    return '0.00';
  }

  return new Decimal(value as Decimal.Value).toFixed(2);
}

/** Konversi persentase/progres menjadi string 4 desimal. */
export function decimalToPercentString(value: unknown): string {
  if (value === null || value === undefined) {
    return '0.0000';
  }

  return new Decimal(value as Decimal.Value).toFixed(4);
}

export function decimalToString(value: unknown): string {
  if (value === null || value === undefined) {
    return '0';
  }

  return new Decimal(value as Decimal.Value).toFixed();
}

/** Membuang key dengan nilai `undefined` agar tidak lolos ke guard/DB. */
export function pickDefined<T extends Record<string, unknown>>(source: T): Record<string, unknown> {
  return Object.fromEntries(Object.entries(source).filter(([, value]) => value !== undefined));
}

export function omitKeys<T extends Record<string, unknown>>(
  source: T,
  keys: readonly string[],
): Record<string, unknown> {
  const blocked = new Set(keys);

  return Object.fromEntries(Object.entries(source).filter(([key]) => !blocked.has(key)));
}

/** Membuang field sensitif sebelum data ditulis ke ActivityLog. */
export function sanitizeAuditValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (depth > 8) {
    return '[terlalu dalam]';
  }

  if (isDecimalValue(value)) {
    return decimalToString(value);
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeAuditValue(entry, depth + 1));
  }

  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};

    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        continue;
      }

      result[key] = sanitizeAuditValue(entry, depth + 1);
    }

    return result;
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  return value;
}

/**
 * Serialisasi rekursif untuk DTO/JSON:
 * Decimal → string, Date → ISO 8601, objek/array ditelusuri.
 */
export function serializeRecord(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (depth > 10) {
    return null;
  }

  if (isDecimalValue(value)) {
    return decimalToString(value);
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((entry) => serializeRecord(entry, depth + 1));
  }

  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};

    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      result[key] = serializeRecord(entry, depth + 1);
    }

    return result;
  }

  return value;
}

/** Nilai JSON-safe untuk kolom `Json` Prisma. */
export function asJsonValue(value: unknown): Prisma.InputJsonValue {
  const serialized = serializeRecord(value);

  if (serialized === null || serialized === undefined) {
    return {};
  }

  return serialized as Prisma.InputJsonValue;
}
