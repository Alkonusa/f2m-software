import { Prisma, SystemRole } from '@prisma/client';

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

const EMPTY_COUNTS: PendingApprovalCountsDTO = Object.freeze({
  total: 0,
  addendum: 0,
  overbudget: 0,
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
 * Jumlah approval FPB Addendum/Overbudget yang menunggu keputusan pengguna.
 * Non-Direksi hanya menghitung proyek tempat ia menjadi anggota dengan role
 * approver yang sama.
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
  let projectIds: string[] | null = null;

  if (role !== SystemRole.DIREKSI) {
    const memberships = await client.projectMember.findMany({
      where: { userId, projectRole: role },
      select: { projectId: true },
    });

    projectIds = memberships.map((membership) => membership.projectId);

    if (projectIds.length === 0) {
      return EMPTY_COUNTS;
    }
  }

  const rows = await client.budgetFpbApproval.findMany({
    where: {
      status: 'MENUNGGU',
      approverRole: role,
      budgetFpb: {
        status: 'DIAJUKAN',
        ...(projectIds ? { projectId: { in: projectIds } } : {}),
      },
    },
    select: { budgetFpb: { select: { kind: true } } },
  });

  let addendum = 0;
  let overbudget = 0;

  for (const row of rows) {
    if (row.budgetFpb.kind === 'ADDENDUM') addendum += 1;
    else overbudget += 1;
  }

  return { total: addendum + overbudget, addendum, overbudget };
}
