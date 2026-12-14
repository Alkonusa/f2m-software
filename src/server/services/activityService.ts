import type { ActivityAction, SystemRole } from '@prisma/client';

import { db } from '../db';
import { authorizeProjectAccess } from '../rbac';

export interface ActivityLogDTO {
  id: string;
  action: ActivityAction;
  entityName: string;
  entityId: string;
  userId: string;
  userName: string;
  userRole: SystemRole;
  oldValue: unknown;
  newValue: unknown;
  createdAt: string;
}

/**
 * Riwayat perubahan (`ActivityLog`) untuk satu proyek.
 *
 * Tabel `activity_logs` tidak menyimpan `projectId`, sehingga cakupan proyek
 * dihitung dari seluruh entitas turunannya (divisi, kontrak, item anggaran,
 * PO, jadwal pembayaran, snapshot, dan anggota proyek).
 */
export async function listProjectActivity(
  userId: string,
  projectId: string,
  limit = 60,
): Promise<ActivityLogDTO[]> {
  await authorizeProjectAccess(userId, projectId, undefined, { mode: 'read' });

  const [project, divisions, contracts, budgets, members, snapshots] = await Promise.all([
    db.project.findUnique({ where: { id: projectId }, select: { id: true } }),
    db.division.findMany({ where: { projectId }, select: { id: true } }),
    db.contract.findMany({ where: { projectId }, select: { id: true } }),
    db.materialBudgetItem.findMany({ where: { projectId }, select: { id: true } }),
    db.projectMember.findMany({ where: { projectId }, select: { id: true } }),
    db.periodSnapshot.findMany({ where: { projectId }, select: { id: true } }),
  ]);

  if (!project) {
    return [];
  }

  const [orders, schedules] = await Promise.all([
    db.purchaseOrderItem.findMany({
      where: { budgetItem: { projectId } },
      select: { id: true },
    }),
    db.cashOutSchedule.findMany({
      where: { purchaseOrderItem: { budgetItem: { projectId } } },
      select: { id: true },
    }),
  ]);

  const entityIds = [
    projectId,
    ...divisions.map((row) => row.id),
    ...contracts.map((row) => row.id),
    ...budgets.map((row) => row.id),
    ...orders.map((row) => row.id),
    ...schedules.map((row) => row.id),
    ...members.map((row) => row.id),
    ...snapshots.map((row) => row.id),
  ];

  const logs = await db.activityLog.findMany({
    where: {
      OR: [
        { entityName: 'Project', entityId: projectId },
        { entityId: { in: entityIds } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(limit, 1), 200),
    include: { user: { select: { id: true, name: true, role: true } } },
  });

  return logs.map((log) => ({
    id: log.id,
    action: log.action,
    entityName: log.entityName,
    entityId: log.entityId,
    userId: log.user.id,
    userName: log.user.name,
    userRole: log.user.role,
    oldValue: log.oldValue,
    newValue: log.newValue,
    createdAt: log.createdAt.toISOString(),
  }));
}
