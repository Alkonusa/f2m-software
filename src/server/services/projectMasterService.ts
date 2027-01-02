import { Prisma, type ProjectStatus } from '@prisma/client';

import { resolveMasterPage } from '@/lib/master';
import { sumMoney } from '../../core/engine';
import { db } from '../db';
import { authorizeGlobalAccess } from '../rbac';
import { decimalToMoneyString } from '../serializers';
import { formatDatabaseDate } from '../validation/dates';
import {
  projectMasterListQuerySchema,
  type ProjectMasterListQueryInput,
} from '../validation';

/** Baris daftar Master Proyek (identitas + ringkasan kontrak & anggota). */
export interface MasterProjectDTO {
  id: string;
  code: string;
  name: string;
  location: string | null;
  ownerName: string | null;
  companyName: string | null;
  status: ProjectStatus;
  startDate: string | null;
  cashFlow: {
    startYear: number;
    startMonth: number;
    endYear: number;
    endMonth: number;
  };
  contractValue: string;
  contractCount: number;
  memberCount: number;
}

const DEFAULT_PROJECT_PAGE_SIZE = 10;

function contains(value: string): { contains: string; mode: 'insensitive' } {
  return { contains: value, mode: 'insensitive' };
}

/**
 * Daftar proyek untuk tab Master Proyek (ADMIN, paginasi server-side).
 *
 * Sumber datanya sama dengan Daftar Proyek pada Portfolio Dashboard, ditambah
 * ringkasan anggota untuk konteks pengelolaan.
 */
export async function listProjectMasters(
  actorId: string,
  filter: ProjectMasterListQueryInput = {},
): Promise<{
  items: MasterProjectDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}> {
  await authorizeGlobalAccess(actorId, ['ADMIN', 'ESTIMATOR']);
  const query = projectMasterListQuerySchema.parse(filter);
  const where: Prisma.ProjectWhereInput = {};

  if (query.status) {
    where.status = query.status;
  }

  if (query.q) {
    where.OR = [
      { code: contains(query.q) },
      { name: contains(query.q) },
      { location: contains(query.q) },
      { ownerName: contains(query.q) },
      { companyName: contains(query.q) },
    ];
  }

  const pageSize = query.pageSize ?? DEFAULT_PROJECT_PAGE_SIZE;
  const total = await db.project.count({ where });
  const { page, totalPages } = resolveMasterPage(total, query.page ?? 1, pageSize);
  const rows = await db.project.findMany({
    where,
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: {
      contracts: { select: { contractValue: true } },
      _count: { select: { members: true } },
    },
  });

  const items: MasterProjectDTO[] = rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    location: row.location,
    ownerName: row.ownerName,
    companyName: row.companyName,
    status: row.status,
    startDate: formatDatabaseDate(row.startDate),
    cashFlow: {
      startYear: row.cashFlowStartYear,
      startMonth: row.cashFlowStartMonth,
      endYear: row.cashFlowEndYear,
      endMonth: row.cashFlowEndMonth,
    },
    contractValue: decimalToMoneyString(
      sumMoney(row.contracts.map((contract) => contract.contractValue.toString())),
    ),
    contractCount: row.contracts.length,
    memberCount: row._count.members,
  }));

  return { items, total, page, pageSize, totalPages };
}
