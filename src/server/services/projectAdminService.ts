import { SystemRole, type Prisma } from '@prisma/client';
import Decimal from 'decimal.js';

import { buildKbsCard, type KbsCard } from '../../core/engine/projectAdmin';
import { db, withTransaction } from '../db';
import { ConflictError, ForbiddenError, NotFoundError } from '../errors';
import { assertFieldPermissions, authorizeGlobalAccess, authorizeProjectAccess, logActivity } from '../rbac';
import { decimalToMoneyString } from '../serializers';
import { formatDatabaseDate, toDatabaseDate } from '../validation/dates';
import {
  projectAdminExportQuerySchema,
  projectOpeningBalanceSchema,
  projectRealizationCreateSchema,
  projectRealizationReviewSchema,
  projectSenderCreateSchema,
  projectTransferCreateSchema,
  type ProjectRealizationCreateInput,
  type ProjectRealizationReviewInput,
  type ProjectTransferCreateInput,
} from '../validation';

const MODULE_READ_ROLES: readonly SystemRole[] = ['ADMIN', 'ADMIN_PROYEK', 'KEUANGAN'];
const INPUT_ROLES: readonly SystemRole[] = ['ADMIN', 'ADMIN_PROYEK'];
const REVIEW_ROLES: readonly SystemRole[] = ['ADMIN', 'KEUANGAN'];

export interface ProjectAdminProjectOptionDTO {
  id: string;
  code: string;
  name: string;
  companyName: string | null;
}

export interface ProjectAdminRealizationItemDTO {
  id: string;
  date: string | null;
  effectiveDate: string;
  accountCode: string;
  description: string;
  submittedAmount: string;
  approvedAmount: string | null;
  notes: string | null;
  status: 'DIAJUKAN' | 'DISETUJUI' | 'DITOLAK';
  reviewedAt: string | null;
}

export interface ProjectAdminRealizationDTO {
  id: string;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
  createdByName: string;
  items: ProjectAdminRealizationItemDTO[];
}

export interface ProjectAdminTransferDTO {
  id: string;
  senderId: string;
  senderName: string;
  transferDate: string;
  netAmount: string;
  grossAmount: string | null;
  deduction: string | null;
  status: 'BELUM' | 'DITRANSFER';
  markedAt: string | null;
}

export interface ProjectAdminSenderDTO {
  id: string;
  name: string;
  isActive: boolean;
}

export interface ProjectAdminDashboardDTO {
  project: ProjectAdminProjectOptionDTO & { status: string };
  openingBalance: string | null;
  senders: ProjectAdminSenderDTO[];
  transfers: ProjectAdminTransferDTO[];
  realizations: ProjectAdminRealizationDTO[];
  card: KbsCard;
  canInput: boolean;
  canReview: boolean;
}

function assertRoleAllowed(role: SystemRole, allowed: readonly SystemRole[]): void {
  if (!allowed.includes(role)) {
    throw new ForbiddenError(`Aksi ini hanya untuk: ${allowed.join(', ')}.`);
  }
}

/** Daftar proyek yang boleh diakses di modul Admin Proyek. */
export async function listProjectAdminProjects(
  userId: string,
): Promise<ProjectAdminProjectOptionDTO[]> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });

  if (!user || !user.isActive) {
    throw new ForbiddenError('Sesi tidak valid.');
  }

  assertRoleAllowed(user.role, MODULE_READ_ROLES);

  if (user.role === 'ADMIN') {
    return db.project.findMany({
      select: { id: true, code: true, name: true, companyName: true },
      orderBy: { code: 'asc' },
    });
  }

  const memberships = await db.projectMember.findMany({
    where: { userId },
    select: {
      projectRole: true,
      project: { select: { id: true, code: true, name: true, companyName: true } },
    },
  });

  return memberships
    .filter((membership) =>
      MODULE_READ_ROLES.includes((membership.projectRole ?? user.role) as SystemRole),
    )
    .map((membership) => membership.project)
    .sort((left, right) => left.code.localeCompare(right.code));
}

interface DashboardRowSet {
  project: { id: string; code: string; name: string; companyName: string | null; status: string };
  openingBalance: { amount: Prisma.Decimal } | null;
  senders: Array<{ id: string; name: string; isActive: boolean }>;
  transfers: Array<{
    id: string;
    senderId: string;
    transferDate: Date;
    netAmount: Prisma.Decimal;
    grossAmount: Prisma.Decimal | null;
    deduction: Prisma.Decimal | null;
    status: 'BELUM' | 'DITRANSFER';
    markedAt: Date | null;
    sender: { name: string };
  }>;
  realizations: Array<{
    id: string;
    periodStart: Date;
    periodEnd: Date;
    createdAt: Date;
    createdBy: { name: string };
    items: Array<{
      id: string;
      date: Date | null;
      accountCode: string;
      description: string;
      submittedAmount: Prisma.Decimal;
      approvedAmount: Prisma.Decimal | null;
      notes: string | null;
      status: 'DIAJUKAN' | 'DISETUJUI' | 'DITOLAK';
      reviewedAt: Date | null;
      createdAt: Date;
    }>;
  }>;
}

async function loadProjectAdminRows(projectId: string): Promise<DashboardRowSet> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      code: true,
      name: true,
      companyName: true,
      status: true,
      openingBalance: { select: { amount: true } },
      cashTransfers: {
        include: { sender: { select: { name: true } } },
        orderBy: [{ transferDate: 'asc' }, { createdAt: 'asc' }],
      },
      cashRealizations: {
        include: {
          createdBy: { select: { name: true } },
          items: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        },
        orderBy: [{ periodStart: 'desc' }, { createdAt: 'desc' }],
      },
    },
  });

  if (!project) {
    throw new NotFoundError('Proyek tidak ditemukan.');
  }

  const senders = await db.projectSender.findMany({
    where: { isActive: true },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, isActive: true },
  });

  return {
    project: {
      id: project.id,
      code: project.code,
      name: project.name,
      companyName: project.companyName,
      status: project.status,
    },
    openingBalance: project.openingBalance,
    senders,
    transfers: project.cashTransfers,
    realizations: project.cashRealizations,
  };
}

function toDashboardDto(
  rows: DashboardRowSet,
  period: { from?: string; to?: string },
  canInput: boolean,
  canReview: boolean,
): ProjectAdminDashboardDTO {
  const transfers: ProjectAdminTransferDTO[] = rows.transfers.map((transfer) => ({
    id: transfer.id,
    senderId: transfer.senderId,
    senderName: transfer.sender.name,
    transferDate: formatDatabaseDate(transfer.transferDate) ?? '',
    netAmount: decimalToMoneyString(transfer.netAmount),
    grossAmount:
      transfer.grossAmount === null ? null : decimalToMoneyString(transfer.grossAmount),
    deduction: transfer.deduction === null ? null : decimalToMoneyString(transfer.deduction),
    status: transfer.status,
    markedAt: transfer.markedAt ? transfer.markedAt.toISOString() : null,
  }));

  const realizations: ProjectAdminRealizationDTO[] = rows.realizations.map((realization) => ({
    id: realization.id,
    periodStart: formatDatabaseDate(realization.periodStart) ?? '',
    periodEnd: formatDatabaseDate(realization.periodEnd) ?? '',
    createdAt: realization.createdAt.toISOString(),
    createdByName: realization.createdBy.name,
    items: realization.items.map((item) => ({
      id: item.id,
      date: formatDatabaseDate(item.date),
      effectiveDate: formatDatabaseDate(item.date) ?? formatDatabaseDate(item.createdAt) ?? '',
      accountCode: item.accountCode,
      description: item.description,
      submittedAmount: decimalToMoneyString(item.submittedAmount),
      approvedAmount:
        item.approvedAmount === null ? null : decimalToMoneyString(item.approvedAmount),
      notes: item.notes,
      status: item.status,
      reviewedAt: item.reviewedAt ? item.reviewedAt.toISOString() : null,
    })),
  }));

  const allItems = realizations.flatMap((realization) => realization.items);
  const card = buildKbsCard({
    openingBalance: rows.openingBalance ? decimalToMoneyString(rows.openingBalance.amount) : null,
    transfers: transfers.map((transfer) => ({
      id: transfer.id,
      senderName: transfer.senderName,
      transferDate: transfer.transferDate,
      netAmount: transfer.netAmount,
      transferred: transfer.status === 'DITRANSFER',
    })),
    realizations: allItems.map((item) => ({
      id: item.id,
      effectiveDate: item.effectiveDate,
      description: item.description,
      approvedAmount: item.approvedAmount,
      approved: item.status === 'DISETUJUI',
    })),
    from: period.from ?? null,
    to: period.to ?? null,
  });

  return {
    project: rows.project,
    openingBalance: rows.openingBalance ? decimalToMoneyString(rows.openingBalance.amount) : null,
    senders: rows.senders,
    transfers,
    realizations,
    card,
    canInput,
    canReview,
  };
}

function permissionsFor(
  userRole: SystemRole,
  effectiveRole: SystemRole,
): { canInput: boolean; canReview: boolean } {
  return {
    canInput: userRole === 'ADMIN' || INPUT_ROLES.includes(effectiveRole),
    canReview: userRole === 'ADMIN' || REVIEW_ROLES.includes(effectiveRole),
  };
}

/** Data modul Admin Proyek untuk satu proyek + kartu KBS (opsional difilter periode). */
export async function getProjectAdminDashboard(
  userId: string,
  projectId: string,
  period: { from?: string; to?: string } = {},
): Promise<ProjectAdminDashboardDTO> {
  const access = await authorizeProjectAccess(userId, projectId, MODULE_READ_ROLES, {
    mode: 'read',
  });
  const parsedPeriod = projectAdminExportQuerySchema.parse({
    from: period.from,
    to: period.to,
  });
  const rows = await loadProjectAdminRows(projectId);
  const { canInput, canReview } = permissionsFor(access.user.role, access.effectiveRole);

  return toDashboardDto(
    rows,
    { from: parsedPeriod.from, to: parsedPeriod.to },
    canInput,
    canReview,
  );
}

/** Admin Proyek membuat input realisasi kas (header periode + baris-baris). */
export async function createProjectRealization(
  userId: string,
  input: ProjectRealizationCreateInput,
): Promise<{ id: string }> {
  const parsed = projectRealizationCreateSchema.parse(input);
  const access = await authorizeProjectAccess(userId, parsed.projectId, INPUT_ROLES, {
    mode: 'write',
  });

  assertFieldPermissions(
    access.user.role === 'ADMIN' ? SystemRole.ADMIN : access.effectiveRole,
    'ProjectCashRealization',
    { periodStart: parsed.periodStart, periodEnd: parsed.periodEnd },
    'CREATE',
  );

  parsed.items.forEach((item) => {
    assertFieldPermissions(
      access.user.role === 'ADMIN' ? SystemRole.ADMIN : access.effectiveRole,
      'ProjectCashRealizationItem',
      {
        date: item.date,
        accountCode: item.accountCode,
        description: item.description,
        submittedAmount: item.submittedAmount,
      },
      'CREATE',
    );
  });

  const id = await withTransaction(async (tx) => {
    const realization = await tx.projectCashRealization.create({
      data: {
        projectId: parsed.projectId,
        periodStart: toDatabaseDate(parsed.periodStart) as Date,
        periodEnd: toDatabaseDate(parsed.periodEnd) as Date,
        createdById: userId,
        items: {
          create: parsed.items.map((item, index) => ({
            date: toDatabaseDate(item.date) ,
            accountCode: item.accountCode,
            description: item.description,
            submittedAmount: item.submittedAmount,
            sortOrder: index,
          })),
        },
      },
      select: { id: true },
    });

    await logActivity(
      {
        userId,
        action: 'CREATE',
        entityName: 'ProjectCashRealization',
        entityId: realization.id,
        newValue: {
          projectId: parsed.projectId,
          periodStart: parsed.periodStart,
          periodEnd: parsed.periodEnd,
          itemCount: parsed.items.length,
          submittedTotal: parsed.items
            .reduce((total, item) => total.plus(item.submittedAmount), new Decimal(0))
            .toFixed(2),
        },
      },
      tx,
    );

    return realization.id;
  });

  return { id };
}

/** Admin Proyek menghapus input realisasi yang belum dikoreksi Keuangan. */
export async function deleteProjectRealization(userId: string, realizationId: string): Promise<void> {
  const realization = await db.projectCashRealization.findUnique({
    where: { id: realizationId },
    include: { items: { select: { status: true } } },
  });

  if (!realization) {
    throw new NotFoundError('Realisasi tidak ditemukan.');
  }

  const access = await authorizeProjectAccess(userId, realization.projectId, INPUT_ROLES, {
    mode: 'write',
  });

  if (realization.items.some((item) => item.status !== 'DIAJUKAN')) {
    throw new ConflictError('Realisasi yang sudah dikoreksi Keuangan tidak dapat dihapus.');
  }

  assertFieldPermissions(
    access.user.role === 'ADMIN' ? SystemRole.ADMIN : access.effectiveRole,
    'ProjectCashRealization',
    {},
    'DELETE',
  );

  await withTransaction(async (tx) => {
    await tx.projectCashRealization.delete({ where: { id: realizationId } });
    await logActivity(
      {
        userId,
        action: 'DELETE',
        entityName: 'ProjectCashRealization',
        entityId: realizationId,
        oldValue: {
          projectId: realization.projectId,
          periodStart: formatDatabaseDate(realization.periodStart),
          periodEnd: formatDatabaseDate(realization.periodEnd),
        },
      },
      tx,
    );
  });
}

/** Keuangan mengoreksi satu baris realisasi: nominal disetujui, catatan, status. */
export async function reviewProjectRealizationItem(
  userId: string,
  input: ProjectRealizationReviewInput,
): Promise<void> {
  const parsed = projectRealizationReviewSchema.parse(input);
  const access = await authorizeProjectAccess(userId, parsed.projectId, REVIEW_ROLES, {
    mode: 'write',
  });
  const item = await db.projectCashRealizationItem.findUnique({
    where: { id: parsed.itemId },
    include: { realization: { select: { projectId: true } } },
  });

  if (!item || item.realization.projectId !== parsed.projectId) {
    throw new NotFoundError('Baris realisasi tidak ditemukan pada proyek ini.');
  }

  assertFieldPermissions(
    access.user.role === 'ADMIN' ? SystemRole.ADMIN : access.effectiveRole,
    'ProjectCashRealizationItem',
    {
      approvedAmount: parsed.approvedAmount,
      notes: parsed.notes,
      status: parsed.status,
      reviewedById: userId,
      reviewedAt: new Date().toISOString(),
    },
    'UPDATE',
  );

  await withTransaction(async (tx) => {
    await tx.projectCashRealizationItem.update({
      where: { id: parsed.itemId },
      data: {
        approvedAmount: parsed.approvedAmount,
        notes: parsed.notes,
        status: parsed.status,
        reviewedById: userId,
        reviewedAt: new Date(),
      },
    });

    await logActivity(
      {
        userId,
        action: 'UPDATE',
        entityName: 'ProjectCashRealizationItem',
        entityId: parsed.itemId,
        oldValue: {
          submittedAmount: decimalToMoneyString(item.submittedAmount),
          approvedAmount: item.approvedAmount === null ? null : decimalToMoneyString(item.approvedAmount),
          notes: item.notes,
          status: item.status,
        },
        newValue: {
          submittedAmount: decimalToMoneyString(item.submittedAmount),
          approvedAmount: parsed.approvedAmount,
          notes: parsed.notes,
          status: parsed.status,
        },
      },
      tx,
    );
  });
}

/** Keuangan mengisi / mengubah saldo awal proyek (diisi manual). */
export async function setProjectOpeningBalance(
  userId: string,
  input: { projectId: string; amount: string },
): Promise<void> {
  const parsed = projectOpeningBalanceSchema.parse(input);
  const access = await authorizeProjectAccess(userId, parsed.projectId, REVIEW_ROLES, {
    mode: 'write',
  });
  const existing = await db.projectOpeningBalance.findUnique({
    where: { projectId: parsed.projectId },
  });

  assertFieldPermissions(
    access.user.role === 'ADMIN' ? SystemRole.ADMIN : access.effectiveRole,
    'ProjectOpeningBalance',
    { amount: parsed.amount },
    existing ? 'UPDATE' : 'CREATE',
  );

  await withTransaction(async (tx) => {
    await tx.projectOpeningBalance.upsert({
      where: { projectId: parsed.projectId },
      create: { projectId: parsed.projectId, amount: parsed.amount, setById: userId },
      update: { amount: parsed.amount, setById: userId },
    });

    await logActivity(
      {
        userId,
        action: existing ? 'UPDATE' : 'CREATE',
        entityName: 'ProjectOpeningBalance',
        entityId: parsed.projectId,
        oldValue: existing ? { amount: decimalToMoneyString(existing.amount) } : undefined,
        newValue: { amount: parsed.amount },
      },
      tx,
    );
  });
}

/** Keuangan menambah master pengirim transfer. */
export async function createProjectSender(userId: string, input: { name: string }): Promise<{ id: string }> {
  const user = await authorizeGlobalAccess(userId, ['ADMIN', 'KEUANGAN']);
  const parsed = projectSenderCreateSchema.parse(input);

  assertFieldPermissions(user.role, 'ProjectSender', { name: parsed.name }, 'CREATE');

  const existing = await db.projectSender.findUnique({ where: { name: parsed.name } });
  if (existing) {
    throw new ConflictError(`Pengirim "${parsed.name}" sudah terdaftar.`);
  }

  return withTransaction(async (tx) => {
    const sender = await tx.projectSender.create({
      data: { name: parsed.name },
      select: { id: true },
    });

    await logActivity(
      {
        userId,
        action: 'CREATE',
        entityName: 'ProjectSender',
        entityId: sender.id,
        newValue: { name: parsed.name },
      },
      tx,
    );

    return sender;
  });
}

/** Keuangan menandai transfer per pengirim: tanggal dan nominal setelah potongan. */
export async function saveProjectTransfer(
  userId: string,
  input: ProjectTransferCreateInput,
): Promise<{ id: string }> {
  const parsed = projectTransferCreateSchema.parse(input);
  const access = await authorizeProjectAccess(userId, parsed.projectId, REVIEW_ROLES, {
    mode: 'write',
  });
  const sender = await db.projectSender.findUnique({ where: { id: parsed.senderId } });

  if (!sender || !sender.isActive) {
    throw new NotFoundError('Pengirim transfer tidak ditemukan atau nonaktif.');
  }

  const markedAt = new Date();
  assertFieldPermissions(
    access.user.role === 'ADMIN' ? SystemRole.ADMIN : access.effectiveRole,
    'ProjectCashTransfer',
    {
      senderId: parsed.senderId,
      transferDate: parsed.transferDate,
      netAmount: parsed.netAmount,
      grossAmount: parsed.grossAmount,
      deduction: parsed.deduction,
      status: 'DITRANSFER',
      markedById: userId,
      markedAt: markedAt.toISOString(),
    },
    'CREATE',
  );

  return withTransaction(async (tx) => {
    const transfer = await tx.projectCashTransfer.create({
      data: {
        projectId: parsed.projectId,
        senderId: parsed.senderId,
        transferDate: toDatabaseDate(parsed.transferDate) as Date,
        netAmount: parsed.netAmount,
        grossAmount: parsed.grossAmount ?? null,
        deduction: parsed.deduction ?? null,
        status: 'DITRANSFER',
        markedById: userId,
        markedAt,
      },
      select: { id: true },
    });

    await logActivity(
      {
        userId,
        action: 'CREATE',
        entityName: 'ProjectCashTransfer',
        entityId: transfer.id,
        newValue: {
          projectId: parsed.projectId,
          sender: sender.name,
          transferDate: parsed.transferDate,
          netAmount: parsed.netAmount,
          status: 'DITRANSFER',
        },
      },
      tx,
    );

    return transfer;
  });
}

/** Ringkasan kartu + saldo untuk keperluan exporter (sudah terotorisasi). */
export async function buildProjectAdminReportData(
  userId: string,
  query: { projectId?: string; from?: string; to?: string },
): Promise<
  Array<{
    project: ProjectAdminProjectOptionDTO;
    card: KbsCard;
  }>
> {
  const parsed = projectAdminExportQuerySchema.parse(query);
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });

  if (!user || !user.isActive) {
    throw new ForbiddenError('Sesi tidak valid.');
  }

  assertRoleAllowed(user.role, MODULE_READ_ROLES);

  const projects = await listProjectAdminProjects(userId);
  const selected = parsed.projectId
    ? projects.filter((project) => project.id === parsed.projectId)
    : projects;

  const out: Array<{ project: ProjectAdminProjectOptionDTO; card: KbsCard }> = [];
  for (const project of selected) {
    const dashboard = await getProjectAdminDashboard(userId, project.id, {
      from: parsed.from,
      to: parsed.to,
    });
    out.push({ project, card: dashboard.card });
  }

  return out;
}
