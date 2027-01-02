// Akses KBS berbasis auth utama + ProjectMember + KbsProjectAssignment (khusus KBS).
// SystemRole.ADMIN -> superadmin KBS untuk semua proyek.
import { db } from '@/server/db';
import { ForbiddenError } from '@/server/errors';
import type { AuthUser } from '@/server/auth';
import type { SystemRole } from '@prisma/client';

export type KbsRole = 'SUPERADMIN' | 'ADMIN_PROYEK' | 'KEUANGAN' | 'QS' | 'DIREKSI' | 'HRD' | 'PM' | 'AKUNTANSI';

export interface KbsAccess {
  superadmin: boolean;
  role: KbsRole | null;
  /** projectId -> peran KBS yang diizinkan pada proyek itu (bisa lebih dari satu; disimpan per peran utama). */
  projects: Map<string, KbsRole>;
  /** Semua peran per proyek (mendukung multi-role, termasuk role khusus KBS). */
  projectRoles: Map<string, Set<KbsRole>>;
}

const SYS_TO_KBS: Record<SystemRole, KbsRole | null> = {
  ADMIN: 'SUPERADMIN',
  DIREKSI: 'DIREKSI',
  ESTIMATOR: null,
  PIC_PROYEK: 'ADMIN_PROYEK',
  QS: 'QS',
  PM_PROYEK: 'ADMIN_PROYEK',
  PURCHASING: null,
  KEUANGAN: 'KEUANGAN',
  ACCOUNTING: 'AKUNTANSI',
  ADMIN_PROYEK: 'ADMIN_PROYEK',
};

/** Peran KBS dari SystemRole dan/atau projectRole. */
export function kbsRoleFromSystemRole(
  systemRole: SystemRole | null,
  projectRole: SystemRole | null,
): KbsRole | null {
  if (projectRole) return SYS_TO_KBS[projectRole];
  if (!systemRole) return null;
  return SYS_TO_KBS[systemRole];
}

function addRole(map: Map<string, Set<KbsRole>>, projectId: string, role: KbsRole) {
  const set = map.get(projectId) ?? new Set<KbsRole>();
  set.add(role);
  map.set(projectId, set);
}

/** Menjawab akses KBS untuk satu user (tanpa projectId). */
export async function resolveKbsAccess(user: AuthUser): Promise<KbsAccess> {
  if (user.role === 'ADMIN') {
    return { superadmin: true, role: 'SUPERADMIN', projects: new Map(), projectRoles: new Map() };
  }
  const [rows, assignments] = await Promise.all([
    db.projectMember.findMany({ where: { userId: user.id } }),
    db.kbsProjectAssignment.findMany({ where: { userId: user.id } }),
  ]);
  const projectRoles = new Map<string, Set<KbsRole>>();
  for (const row of rows) {
    const role = kbsRoleFromSystemRole(user.role, row.projectRole);
    if (role) addRole(projectRoles, row.projectId, role);
  }
  for (const a of assignments) {
    addRole(projectRoles, a.projectId, a.role as KbsRole);
  }
  const projects = new Map<string, KbsRole>();
  for (const [projectId, roles] of projectRoles.entries()) {
    // pilih peran utama deterministik
    const pick = (['ADMIN_PROYEK', 'KEUANGAN', 'HRD', 'QS', 'DIREKSI', 'PM', 'AKUNTANSI'] as KbsRole[]).find((r) => roles.has(r));
    if (pick) projects.set(projectId, pick);
  }
  return {
    superadmin: false,
    role: projects.size > 0 ? (projects.values().next().value as KbsRole) : null,
    projects,
    projectRoles,
  };
}

/** Peran KBS efektif pada satu proyek (null bila tidak punya akses peran di proyek itu). */
export function kbsRoleForProject(access: KbsAccess, projectId: string): KbsRole | null {
  if (access.superadmin) return 'SUPERADMIN';
  return access.projects.get(projectId) ?? null;
}

export function kbsRolesForProject(access: KbsAccess, projectId: string): Set<KbsRole> {
  if (access.superadmin) return new Set<KbsRole>(['SUPERADMIN', 'ADMIN_PROYEK', 'KEUANGAN', 'QS', 'DIREKSI', 'HRD', 'PM', 'AKUNTANSI']);
  return access.projectRoles.get(projectId) ?? new Set<KbsRole>();
}

/** Wajib user punya akses ke projectId; melempar ForbiddenError (403) kalau tidak. */
export async function requireKbsProjectAccess(user: AuthUser, projectId: string): Promise<KbsAccess> {
  const access = await resolveKbsAccess(user);
  if (access.superadmin) return access;
  if (!access.projects.has(projectId) && !access.projectRoles.has(projectId)) {
    throw new ForbiddenError('Anda tidak memiliki akses ke proyek ini.');
  }
  return access;
}

/**
 * Cek akses role pada proyek tertentu (bila projectId diberikan) atau pada
 * minimal satu proyek (untuk query lintas proyek seperti rekap).
 * ADMIN (superadmin) selalu lolos.
 */
export function requireKbsRole(access: KbsAccess, allowed: KbsRole[], projectId?: string): void {
  if (access.superadmin) return;
  if (projectId) {
    const roles = kbsRolesForProject(access, projectId);
    if (allowed.some((r) => roles.has(r))) return;
    throw new ForbiddenError(`Aksi ini hanya untuk: ${allowed.join(', ')}.`);
  }
  for (const roles of access.projectRoles.values()) {
    if (allowed.some((r) => roles.has(r))) return;
  }
  throw new ForbiddenError(`Aksi ini hanya untuk: ${allowed.join(', ')}.`);
}
