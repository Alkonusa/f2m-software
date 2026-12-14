import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';

import {
  asJsonValue,
  decimalToMoneyString,
  decimalToPercentString,
  decimalToString,
  isDecimalValue,
  omitKeys,
  pickDefined,
  sanitizeAuditValue,
  serializeRecord,
} from '../serializers';

describe('serializers', () => {
  it('mengenali Decimal dari decimal.js maupun Prisma', () => {
    expect(isDecimalValue(new Decimal('1.23'))).toBe(true);
    expect(isDecimalValue(new Prisma.Decimal('4.56'))).toBe(true);
    expect(isDecimalValue('1.23')).toBe(false);
    expect(isDecimalValue(1.23)).toBe(false);
  });

  it('memformat nominal uang dan persentase', () => {
    expect(decimalToMoneyString(new Prisma.Decimal('1234567890.5'))).toBe('1234567890.50');
    expect(decimalToPercentString(new Decimal('42.5'))).toBe('42.5000');
    expect(decimalToString(new Prisma.Decimal('1000000.00'))).toBe('1000000');
  });

  it('menyensor password/token dan mengubah Decimal/Date', () => {
    const sanitized = sanitizeAuditValue({
      email: 'admin@f2m.co.id',
      passwordHash: 'rahasia',
      nested: { token: 'abc', amount: new Prisma.Decimal('10.00') },
      paidAt: new Date('2026-12-14T00:00:00.000Z'),
      items: [{ secret: 'x', value: 1 }],
    }) as Record<string, unknown>;

    expect(sanitized.passwordHash).toBeUndefined();
    expect(sanitized).toMatchObject({
      email: 'admin@f2m.co.id',
      paidAt: '2026-12-14T00:00:00.000Z',
      nested: { amount: '10' },
      items: [{ value: 1 }],
    });
    expect((sanitized.nested as Record<string, unknown>).token).toBeUndefined();
    expect((sanitized.items as Array<Record<string, unknown>>)[0].secret).toBeUndefined();
  });

  it('serializeRecord mengubah Decimal dan Date secara rekursif', () => {
    const serialized = serializeRecord({
      poValue: new Prisma.Decimal('750000000.00'),
      dueDate: new Date('2026-07-01T00:00:00.000Z'),
      rows: [{ amount: new Decimal('1.5') }],
    }) as Record<string, unknown>;

    expect(serialized).toEqual({
      poValue: '750000000',
      dueDate: '2026-07-01T00:00:00.000Z',
      rows: [{ amount: '1.5' }],
    });
  });

  it('asJsonValue menghasilkan objek JSON-safe', () => {
    const json = asJsonValue({ amount: new Prisma.Decimal('10.50') });

    expect(json).toEqual({ amount: '10.5' });
    expect(asJsonValue(null)).toEqual({});
  });

  it('pickDefined dan omitKeys bekerja sesuai kontrak', () => {
    expect(pickDefined({ a: 1, b: undefined, c: null })).toEqual({ a: 1, c: null });
    expect(omitKeys({ id: 'x', budgetItemId: 'y', poValue: '1' }, ['id', 'budgetItemId'])).toEqual({
      poValue: '1',
    });
  });
});
