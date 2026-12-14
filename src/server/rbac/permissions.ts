import type { SystemRole } from '@prisma/client';

import { ForbiddenError } from '../errors';
import {
  ENTITY_FIELDS,
  ROLE_ACTION_POLICIES,
  ROLE_FIELD_POLICIES,
  SYSTEM_MANAGED_FIELDS,
  type AuditEntity,
  type PermissionAction,
} from './constants';

export type FieldViolationReason = 'FIELD_SISTEM' | 'FIELD_TIDAK_DIKENAL' | 'FIELD_TIDAK_DIIZINKAN';

export interface FieldViolation {
  entity: AuditEntity;
  field: string;
  reason: FieldViolationReason;
}

export function allowedFieldPolicy(role: SystemRole, entity: AuditEntity): 'all' | readonly string[] {
  return ROLE_FIELD_POLICIES[role]?.[entity] ?? [];
}

export function allowedActions(role: SystemRole, entity: AuditEntity): readonly PermissionAction[] {
  return ROLE_ACTION_POLICIES[role]?.[entity] ?? [];
}

export function canPerformAction(
  role: SystemRole,
  entity: AuditEntity,
  action: PermissionAction,
): boolean {
  return allowedActions(role, entity).includes(action);
}

export function canWriteField(role: SystemRole, entity: AuditEntity, field: string): boolean {
  if (!ENTITY_FIELDS[entity].includes(field)) {
    return false;
  }

  const policy = allowedFieldPolicy(role, entity);

  return policy === 'all' || policy.includes(field);
}

/** Menolak aksi yang tidak diizinkan untuk role (403). */
export function assertActionAllowed(
  role: SystemRole,
  entity: AuditEntity,
  action: PermissionAction,
): void {
  if (!canPerformAction(role, entity, action)) {
    throw new ForbiddenError(
      `Role ${role} tidak diizinkan melakukan ${action} pada data ${entity}.`,
      { role, entity, action },
    );
  }
}

/**
 * Validator field-level: menolak seluruh payload bila ada field di luar wewenang
 * role, field sistem, atau field yang tidak dikenal (403 Forbidden).
 *
 * Catatan: `DIREKSI` tidak memiliki field yang boleh ditulis sehingga seluruh
 * upaya mutasi otomatis ditolak.
 */
export function assertFieldPermissions(
  role: SystemRole,
  entity: AuditEntity,
  payload: Record<string, unknown>,
  action: PermissionAction,
): void {
  assertActionAllowed(role, entity, action);

  const policy = allowedFieldPolicy(role, entity);
  const violations: FieldViolation[] = [];

  for (const [field, value] of Object.entries(payload)) {
    if (value === undefined) {
      continue;
    }

    if (SYSTEM_MANAGED_FIELDS.includes(field)) {
      violations.push({ entity, field, reason: 'FIELD_SISTEM' });
      continue;
    }

    if (!ENTITY_FIELDS[entity].includes(field)) {
      violations.push({ entity, field, reason: 'FIELD_TIDAK_DIKENAL' });
      continue;
    }

    if (policy !== 'all' && !policy.includes(field)) {
      violations.push({ entity, field, reason: 'FIELD_TIDAK_DIIZINKAN' });
    }
  }

  if (violations.length > 0) {
    const fieldList = violations.map((violation) => violation.field).join(', ');

    throw new ForbiddenError(
      `Perubahan field berikut tidak diizinkan untuk role ${role}: ${fieldList}.`,
      { role, entity, action, fields: violations },
    );
  }
}

/** Menyaring payload menjadi hanya field yang boleh ditulis (defensif). */
export function pickAllowedFields(
  role: SystemRole,
  entity: AuditEntity,
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const policy = allowedFieldPolicy(role, entity);

  return Object.fromEntries(
    Object.entries(payload).filter(([field, value]) => {
      if (value === undefined) {
        return false;
      }

      if (policy === 'all') {
        return ENTITY_FIELDS[entity].includes(field);
      }

      return policy.includes(field);
    }),
  );
}
