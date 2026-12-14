import type { ActivityAction } from '@prisma/client';

import { db, type DbClient } from '../db';
import { asJsonValue, sanitizeAuditValue } from '../serializers';
import type { AuditEntity } from './constants';

export interface LogActivityInput {
  userId: string;
  action: ActivityAction;
  entityName: AuditEntity;
  entityId: string;
  oldValue?: unknown;
  newValue?: unknown;
  ipAddress?: string | null;
}

/**
 * Mencatat mutasi ke tabel `ActivityLog`.
 * Sebaiknya dipanggil dengan klien transaksi (`tx`) agar audit trail atomic
 * dengan perubahan datanya.
 */
export async function logActivity(input: LogActivityInput, client: DbClient = db): Promise<void> {
  await client.activityLog.create({
    data: {
      userId: input.userId,
      action: input.action,
      entityName: input.entityName,
      entityId: input.entityId,
      oldValue: input.oldValue === undefined ? undefined : asJsonValue(sanitizeAuditValue(input.oldValue)),
      newValue: input.newValue === undefined ? undefined : asJsonValue(sanitizeAuditValue(input.newValue)),
      ipAddress: input.ipAddress ?? null,
    },
  });
}

export interface AuditDiff {
  oldValue: Record<string, unknown>;
  newValue: Record<string, unknown>;
  changedFields: string[];
}

/**
 * Membandingkan dua snapshot dan hanya menyimpan field yang berubah.
 * `undefined` dianggap tidak ada perubahan; nilai Decimal/Date disanitasi.
 */
export function buildAuditDiff(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
  fields?: readonly string[],
): AuditDiff | null {
  if (!before || !after) {
    return null;
  }

  const keys = fields ?? [
    ...new Set([...Object.keys(before), ...Object.keys(after)]),
  ];

  const oldValue: Record<string, unknown> = {};
  const newValue: Record<string, unknown> = {};
  const changedFields: string[] = [];

  for (const key of keys) {
    const previous = sanitizeAuditValue(before[key]);
    const next = sanitizeAuditValue(after[key]);

    if (JSON.stringify(previous) === JSON.stringify(next)) {
      continue;
    }

    oldValue[key] = previous;
    newValue[key] = next;
    changedFields.push(key);
  }

  if (changedFields.length === 0) {
    return null;
  }

  return { oldValue, newValue, changedFields };
}
