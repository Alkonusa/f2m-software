import type { ActivityAction, Prisma, SystemRole } from '@prisma/client';

import { db } from '../db';
import { authorizeGlobalAccess } from '../rbac';
import { activityLogQuerySchema } from '../validation';
import { buildActivityDateRange } from './activityDateRange';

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

export interface AdminActivityLogDTO extends ActivityLogDTO {
  userUsername: string;
  projectId: string | null;
  projectCode: string | null;
  projectName: string | null;
}

export interface AdminActivityLogFilterOptions {
  projects: Array<{ id: string; code: string; name: string }>;
  users: Array<{ id: string; name: string; username: string; role: SystemRole }>;
}

export interface AdminActivityLogPageDTO {
  logs: AdminActivityLogDTO[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  filters: AdminActivityLogFilterOptions;
}

/**
 * Menghimpun seluruh ID entitas turunan milik satu proyek untuk memetakan
 * `ActivityLog` (yang tidak memiliki kolom `projectId`) ke proyek asalnya.
 */
async function collectProjectEntityIds(projectId: string): Promise<string[]> {
  const [divisions, contracts, budgets, members, snapshots, reopens, orders, schedules] =
    await Promise.all([
      db.division.findMany({ where: { projectId }, select: { id: true } }),
      db.contract.findMany({ where: { projectId }, select: { id: true } }),
      db.materialBudgetItem.findMany({ where: { projectId }, select: { id: true } }),
      db.projectMember.findMany({ where: { projectId }, select: { id: true } }),
      db.periodSnapshot.findMany({ where: { projectId }, select: { id: true } }),
      db.periodReopen.findMany({ where: { projectId }, select: { id: true } }),
      db.purchaseOrderItem.findMany({
        where: { budgetItem: { projectId } },
        select: { id: true },
      }),
      db.cashOutSchedule.findMany({
        where: { purchaseOrderItem: { budgetItem: { projectId } } },
        select: { id: true },
      }),
    ]);

  return [
    projectId,
    ...divisions.map((row) => row.id),
    ...contracts.map((row) => row.id),
    ...budgets.map((row) => row.id),
    ...members.map((row) => row.id),
    ...snapshots.map((row) => row.id),
    ...reopens.map((row) => row.id),
    ...orders.map((row) => row.id),
    ...schedules.map((row) => row.id),
  ];
}

/**
 * Riwayat perubahan (`ActivityLog`) untuk satu proyek.
 *
 * Hanya dapat diakses ADMIN. Tabel `activity_logs` tidak menyimpan `projectId`,
 * sehingga cakupan proyek dihitung dari seluruh entitas turunannya.
 */
export async function listProjectActivity(
  userId: string,
  projectId: string,
  limit = 60,
): Promise<ActivityLogDTO[]> {
  await authorizeGlobalAccess(userId, ['ADMIN']);

  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });

  if (!project) {
    return [];
  }

  const entityIds = await collectProjectEntityIds(projectId);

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

function readValueProjectId(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }

  const projectId = (value as { projectId?: unknown }).projectId;

  return typeof projectId === 'string' && projectId.length > 0 ? projectId : null;
}

/**
 * Activity Log terpusat lintas proyek & lintas pengguna (khusus ADMIN),
 * mendukung filter proyek, pengguna/akun, role, jenis aksi, dan paginasi.
 */
export async function listActivityLogs(
  userId: string,
  input: unknown,
): Promise<AdminActivityLogPageDTO> {
  await authorizeGlobalAccess(userId, ['ADMIN']);
  const query = activityLogQuerySchema.parse(input ?? {});

  const where: Prisma.ActivityLogWhereInput = {};

  if (query.projectId) {
    const entityIds = await collectProjectEntityIds(query.projectId);
    where.OR = [
      { entityName: 'Project', entityId: query.projectId },
      { entityId: { in: entityIds } },
    ];
  }

  if (query.userId) {
    where.userId = query.userId;
  }

  if (query.role) {
    where.user = { role: query.role };
  }

  if (query.action) {
    where.action = query.action;
  }

  const dateRange = buildActivityDateRange(query.dateFrom, query.dateTo);

  if (dateRange) {
    where.createdAt = dateRange;
  }

  const [total, logs, projects, users] = await Promise.all([
    db.activityLog.count({ where }),
    db.activityLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: {
        user: {
          select: { id: true, name: true, username: true, role: true },
        },
      },
    }),
    db.project.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, code: true, name: true },
    }),
    db.user.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, username: true, role: true },
    }),
  ]);

  // Petakan entityId → projectId untuk halaman log yang sedang ditampilkan.
  const idsByEntity = (entityNames: string[]) => [
    ...new Set(
      logs
        .filter((log) => entityNames.includes(log.entityName))
        .map((log) => log.entityId),
    ),
  ];

  const [
    projectRows,
    divisionRows,
    contractRows,
    budgetRows,
    orderRows,
    scheduleRows,
    snapshotRows,
    memberRows,
    reopenRows,
  ] = await Promise.all([
    Promise.resolve(
      logs
        .filter((log) => log.entityName === 'Project')
        .map((log) => ({ id: log.entityId, projectId: log.entityId })),
    ),
    idsByEntity(['Division']).length === 0
      ? Promise.resolve([])
      : db.division.findMany({
          where: { id: { in: idsByEntity(['Division']) } },
          select: { id: true, projectId: true },
        }),
    idsByEntity(['Contract', 'MonthlyProgressPlan']).length === 0
      ? Promise.resolve([])
      : db.contract.findMany({
          where: { id: { in: idsByEntity(['Contract', 'MonthlyProgressPlan']) } },
          select: { id: true, projectId: true },
        }),
    idsByEntity(['MaterialBudgetItem']).length === 0
      ? Promise.resolve([])
      : db.materialBudgetItem.findMany({
          where: { id: { in: idsByEntity(['MaterialBudgetItem']) } },
          select: { id: true, projectId: true },
        }),
    idsByEntity(['PurchaseOrderItem']).length === 0
      ? Promise.resolve([])
      : db.purchaseOrderItem.findMany({
          where: { id: { in: idsByEntity(['PurchaseOrderItem']) } },
          select: { id: true, budgetItem: { select: { projectId: true } } },
        }),
    idsByEntity(['CashOutSchedule']).length === 0
      ? Promise.resolve([])
      : db.cashOutSchedule.findMany({
          where: { id: { in: idsByEntity(['CashOutSchedule']) } },
          select: {
            id: true,
            purchaseOrderItem: {
              select: { budgetItem: { select: { projectId: true } } },
            },
          },
        }),
    idsByEntity(['PeriodSnapshot']).length === 0
      ? Promise.resolve([])
      : db.periodSnapshot.findMany({
          where: { id: { in: idsByEntity(['PeriodSnapshot']) } },
          select: { id: true, projectId: true },
        }),
    idsByEntity(['ProjectMember']).length === 0
      ? Promise.resolve([])
      : db.projectMember.findMany({
          where: { id: { in: idsByEntity(['ProjectMember']) } },
          select: { id: true, projectId: true },
        }),
    idsByEntity(['PeriodReopen']).length === 0
      ? Promise.resolve([])
      : db.periodReopen.findMany({
          where: { id: { in: idsByEntity(['PeriodReopen']) } },
          select: { id: true, projectId: true },
        }),
  ]);

  const projectIdByEntityKey = new Map<string, string>();

  for (const row of projectRows) {
    projectIdByEntityKey.set(`Project:${row.id}`, row.projectId);
  }
  for (const row of divisionRows) {
    projectIdByEntityKey.set(`Division:${row.id}`, row.projectId);
  }
  for (const row of contractRows) {
    projectIdByEntityKey.set(`Contract:${row.id}`, row.projectId);
    projectIdByEntityKey.set(`MonthlyProgressPlan:${row.id}`, row.projectId);
  }
  for (const row of budgetRows) {
    projectIdByEntityKey.set(`MaterialBudgetItem:${row.id}`, row.projectId);
  }
  for (const row of orderRows) {
    projectIdByEntityKey.set(
      `PurchaseOrderItem:${row.id}`,
      row.budgetItem.projectId,
    );
  }
  for (const row of scheduleRows) {
    projectIdByEntityKey.set(
      `CashOutSchedule:${row.id}`,
      row.purchaseOrderItem.budgetItem.projectId,
    );
  }
  for (const row of snapshotRows) {
    projectIdByEntityKey.set(`PeriodSnapshot:${row.id}`, row.projectId);
  }
  for (const row of memberRows) {
    projectIdByEntityKey.set(`ProjectMember:${row.id}`, row.projectId);
  }
  for (const row of reopenRows) {
    projectIdByEntityKey.set(`PeriodReopen:${row.id}`, row.projectId);
  }

  const projectById = new Map(
    projects.map((project) => [project.id, project] as const),
  );

  const mappedLogs: AdminActivityLogDTO[] = logs.map((log) => {
    const projectId =
      log.entityName === 'Project'
        ? log.entityId
        : projectIdByEntityKey.get(`${log.entityName}:${log.entityId}`) ??
          readValueProjectId(log.newValue) ??
          readValueProjectId(log.oldValue) ??
          null;
    const project = projectId ? projectById.get(projectId) ?? null : null;

    return {
      id: log.id,
      action: log.action,
      entityName: log.entityName,
      entityId: log.entityId,
      userId: log.user.id,
      userName: log.user.name,
      userUsername: log.user.username,
      userRole: log.user.role,
      oldValue: log.oldValue,
      newValue: log.newValue,
      createdAt: log.createdAt.toISOString(),
      projectId: project?.id ?? projectId,
      projectCode: project?.code ?? null,
      projectName: project?.name ?? null,
    };
  });

  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));

  return {
    logs: mappedLogs,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages,
    },
    filters: {
      projects,
      users,
    },
  };
}
