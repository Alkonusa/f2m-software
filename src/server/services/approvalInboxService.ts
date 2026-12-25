import { Prisma, SystemRole } from '@prisma/client';

import { activeApprovalStep } from '@/core/engine/fpbBudget';
import { roleLabel } from '@/lib/roles';
import { db, type DbClient } from '../db';

/**
 * Inbox approval FPB Addendum/Overbudget.
 *
 * Badge merah dihitung dari tahap approval yang benar-benar menunggu keputusan
 * pengguna, sehingga tetap akurat walau notifikasi sudah dibaca. Notifikasi
 * in-app dibuat saat FPB diajukan dan saat tahap berikutnya aktif, dengan
 * unique `[userId, budgetFpbId, approvalStep]` sebagai penjamin anti-duplikasi.
 */

const APPROVER_ROLES: readonly SystemRole[] = [
  SystemRole.DIREKSI,
  SystemRole.QS,
  SystemRole.PIC_PROYEK,
];

export interface PendingApprovalCountsDTO {
  total: number;
  addendum: number;
  overbudget: number;
}

export interface PendingApprovalsDTO {
  /** Seluruh approval yang menunggu keputusan pengguna ini. */
  total: number;
  /** FPB reguler (MaterialRequest) yang tahap aktifnya milik pengguna. */
  fpb: number;
  addendum: number;
  overbudget: number;
  /** PO Master berstatus DIAJUKAN (hanya Direksi). */
  purchaseOrder: number;
  /** Budget Estimasi berstatus DIAJUKAN (hanya Direksi). */
  estimationBudget: number;
}

const EMPTY_COUNTS: PendingApprovalCountsDTO = Object.freeze({
  total: 0,
  addendum: 0,
  overbudget: 0,
});

const EMPTY_PENDING_APPROVALS: PendingApprovalsDTO = Object.freeze({
  total: 0,
  fpb: 0,
  addendum: 0,
  overbudget: 0,
  purchaseOrder: 0,
  estimationBudget: 0,
});

export function isBudgetFpbApprover(role: SystemRole): boolean {
  return APPROVER_ROLES.includes(role);
}

/**
 * Penerima notifikasi satu tahap approval:
 * - DIREKSI: seluruh user Direksi aktif (approval global).
 * - QS / PIC Proyek: anggota proyek dengan projectRole yang sama.
 */
async function approvalRecipientIds(
  client: DbClient,
  projectId: string,
  approverRole: SystemRole,
): Promise<string[]> {
  if (approverRole === SystemRole.DIREKSI) {
    const users = await client.user.findMany({
      where: { role: SystemRole.DIREKSI, isActive: true },
      select: { id: true },
    });

    return users.map((user) => user.id);
  }

  const members = await client.projectMember.findMany({
    where: {
      projectId,
      projectRole: approverRole,
      user: { isActive: true },
    },
    select: { userId: true },
  });

  return members.map((member) => member.userId);
}

/** Membuat notifikasi in-app untuk approver pada satu tahap FPB. */
export async function createBudgetFpbApprovalNotifications(
  client: DbClient,
  budgetFpbId: string,
  step: { step: number; approverRole: SystemRole },
): Promise<number> {
  const row = await client.budgetFpb.findUnique({
    where: { id: budgetFpbId },
    select: {
      id: true,
      requestNumber: true,
      kind: true,
      projectId: true,
      project: { select: { code: true, name: true } },
    },
  });

  if (!row) {
    return 0;
  }

  const recipientIds = await approvalRecipientIds(client, row.projectId, step.approverRole);

  if (recipientIds.length === 0) {
    return 0;
  }

  const kindLabel = row.kind === 'ADDENDUM' ? 'Addendum' : 'Overbudget';
  const title = `Approval FPB ${kindLabel} menunggu keputusan`;
  const message = `${row.requestNumber} · ${row.project.code} ${row.project.name} · Tahap ${step.step} (${roleLabel(step.approverRole)})`;

  const result = await client.notification.createMany({
    data: recipientIds.map((userId) => ({
      userId,
      projectId: row.projectId,
      budgetFpbId: row.id,
      approvalStep: step.step,
      installmentType: `Tahap ${step.step} · ${step.approverRole}`,
      overdueCycle: 0,
      title,
      message,
      dueDate: new Date(),
      amount: new Prisma.Decimal(0),
    })),
    skipDuplicates: true,
  });

  return result.count;
}

/** Menandai notifikasi approval FPB sebagai dibaca setelah tahap diputuskan. */
export async function markBudgetFpbApprovalNotificationsRead(
  client: DbClient,
  budgetFpbId: string,
): Promise<number> {
  const result = await client.notification.updateMany({
    where: { budgetFpbId, isRead: false },
    data: { isRead: true },
  });

  return result.count;
}

/** Mengaktifkan kembali notifikasi tahap yang sama setelah klarifikasi dijawab. */
export async function reactivateBudgetFpbApprovalNotifications(
  client: DbClient,
  budgetFpbId: string,
  step: number,
): Promise<number> {
  const result = await client.notification.updateMany({
    where: { budgetFpbId, approvalStep: step },
    data: { isRead: false },
  });

  return result.count;
}

/**
 * Proyek yang approval-nya boleh dihitung untuk pengguna.
 * `null` berarti global (Direksi); array kosong berarti tidak ada proyek.
 */
async function approverProjectIds(
  client: DbClient,
  userId: string,
  role: SystemRole,
): Promise<string[] | null> {
  if (role === SystemRole.DIREKSI) return null;

  const memberships = await client.projectMember.findMany({
    where: { userId, projectRole: role },
    select: { projectId: true },
  });

  return memberships.map((membership) => membership.projectId);
}

/**
 * Hitung dokumen yang tahap aktifnya milik `role`.
 * Semua tahap diambil terurut agar tahap aktif (pertama MENUNGGU/KLARIFIKASI)
 * yang dipakai — tahap berikutnya yang masih MENUNGGU tidak dihitung.
 */
async function countActiveBudgetFpb(
  client: DbClient,
  role: SystemRole,
  projectIds: string[] | null,
): Promise<PendingApprovalCountsDTO> {
  const rows = await client.budgetFpbApproval.findMany({
    where: {
      budgetFpb: {
        status: 'DIAJUKAN',
        ...(projectIds ? { projectId: { in: projectIds } } : {}),
      },
    },
    orderBy: [{ budgetFpbId: 'asc' }, { step: 'asc' }],
    select: {
      budgetFpbId: true,
      approverRole: true,
      status: true,
      budgetFpb: { select: { kind: true } },
    },
  });

  const byDocument = new Map<string, typeof rows>();
  for (const row of rows) {
    const steps = byDocument.get(row.budgetFpbId) ?? [];
    steps.push(row);
    byDocument.set(row.budgetFpbId, steps);
  }

  let addendum = 0;
  let overbudget = 0;

  for (const steps of byDocument.values()) {
    const active = activeApprovalStep(steps);
    // Tahap KLARIFIKASI menunggu jawaban pengaju, bukan keputusan approver.
    if (!active || active.status !== 'MENUNGGU' || active.approverRole !== role) continue;
    if (steps[0]?.budgetFpb.kind === 'ADDENDUM') addendum += 1;
    else overbudget += 1;
  }

  return { total: addendum + overbudget, addendum, overbudget };
}

async function countActiveMaterialRequests(
  client: DbClient,
  role: SystemRole,
  projectIds: string[] | null,
): Promise<number> {
  const rows = await client.materialRequestApproval.findMany({
    where: {
      materialRequest: {
        status: 'DIAJUKAN',
        ...(projectIds ? { projectId: { in: projectIds } } : {}),
      },
    },
    orderBy: [{ materialRequestId: 'asc' }, { step: 'asc' }],
    select: { materialRequestId: true, approverRole: true, status: true },
  });

  const byDocument = new Map<string, typeof rows>();
  for (const row of rows) {
    const steps = byDocument.get(row.materialRequestId) ?? [];
    steps.push(row);
    byDocument.set(row.materialRequestId, steps);
  }

  let count = 0;
  for (const steps of byDocument.values()) {
    const active = activeApprovalStep(steps);
    if (active?.status === 'MENUNGGU' && active.approverRole === role) count += 1;
  }

  return count;
}

/**
 * Jumlah approval FPB Addendum/Overbudget yang menunggu keputusan pengguna.
 * Non-Direksi hanya menghitung proyek tempat ia menjadi anggota dengan role
 * approver yang sama. Hanya tahap aktif per dokumen yang dihitung, sehingga
 * Direksi tidak mendapat badge sebelum QS/PIC Proyek memutuskan tahapnya.
 */
export async function countPendingBudgetFpbApprovals(
  userId: string,
  role: SystemRole,
  options: { client?: DbClient } = {},
): Promise<PendingApprovalCountsDTO> {
  if (!isBudgetFpbApprover(role)) {
    return EMPTY_COUNTS;
  }

  const client = options.client ?? db;
  const projectIds = await approverProjectIds(client, userId, role);
  if (projectIds?.length === 0) return EMPTY_COUNTS;

  return countActiveBudgetFpb(client, role, projectIds);
}

/**
 * Seluruh approval yang menunggu keputusan pengguna: FPB reguler, FPB
 * Addendum/Overbudget, dan PO Master (khusus Direksi). Dipakai badge merah
 * sidebar; badge hilang otomatis saat tahap aktif diputuskan.
 */
export async function countPendingApprovals(
  userId: string,
  role: SystemRole,
  options: { client?: DbClient } = {},
): Promise<PendingApprovalsDTO> {
  if (!isBudgetFpbApprover(role)) {
    return EMPTY_PENDING_APPROVALS;
  }

  const client = options.client ?? db;
  const projectIds = await approverProjectIds(client, userId, role);
  if (projectIds?.length === 0) return EMPTY_PENDING_APPROVALS;

  const [budget, fpb, purchaseOrder, estimationBudget] = await Promise.all([
    countActiveBudgetFpb(client, role, projectIds),
    countActiveMaterialRequests(client, role, projectIds),
    role === SystemRole.DIREKSI
      ? client.purchaseOrder.count({ where: { status: 'DIAJUKAN' } })
      : Promise.resolve(0),
    role === SystemRole.DIREKSI
      ? client.estimationBudgetApproval.count({ where: { status: 'DIAJUKAN' } })
      : Promise.resolve(0),
  ]);

  return {
    total: budget.total + fpb + purchaseOrder + estimationBudget,
    fpb,
    addendum: budget.addendum,
    overbudget: budget.overbudget,
    purchaseOrder,
    estimationBudget,
  };
}
