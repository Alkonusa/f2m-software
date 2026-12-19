import { Prisma } from '@prisma/client';

import {
  billingDisplayStatus,
  compareFinanceBillingRows,
  daysUntilDue,
  summarizeFinanceBilling,
  summarizeFinanceBillingByProject,
  type FinanceBillingCalcRow,
  type FinanceBillingDisplayStatus,
  type FinanceBillingKpiSummary,
  type FinanceBillingProjectSummary,
} from '../../core/engine';
import { FINANCE_BILLING_ROLES } from '../../lib/roles';
import { db } from '../db';
import { authorizeGlobalAccess } from '../rbac';
import { decimalToMoneyString, decimalToPercentString } from '../serializers';
import { formatDatabaseDate } from '../validation/dates';
import {
  FINANCE_BILLING_FILTER_STATUSES,
  financeBillingQuerySchema,
  type FinanceBillingQueryInput,
} from '../validation';
import type { AuthUser } from '../auth';

export interface FinanceBillingRowDTO {
  id: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  projectStatus: string;
  contractId: string;
  contractName: string;
  invoiceNumber: string;
  periodYear: number;
  periodMonth: number;
  submittedDate: string;
  dueDate: string;
  paidDate: string | null;
  amountNetto: string;
  billedProgressPct: string | null;
  status: string;
  displayStatus: FinanceBillingDisplayStatus;
  daysUntilDue: number | null;
  isOverdue: boolean;
  notes: string | null;
}

export interface FinanceBillingKpiDTO {
  count: number;
  notPaidCount: number;
  paidCount: number;
  totalAmount: string;
  paidAmount: string;
  outstandingAmount: string;
  overdueAmount: string;
  overdueCount: number;
}

export interface FinanceBillingProjectSummaryDTO extends FinanceBillingKpiDTO {
  projectId: string;
  projectCode: string;
  projectName: string;
}

export interface FinanceBillingFilterOptionsDTO {
  projects: Array<{ id: string; code: string; name: string }>;
  statuses: readonly string[];
}

export interface FinanceBillingDatasetDTO {
  rows: FinanceBillingRowDTO[];
  kpis: FinanceBillingKpiDTO;
  projectSummaries: FinanceBillingProjectSummaryDTO[];
  filters: FinanceBillingFilterOptionsDTO;
  today: string;
}

export interface FinanceBillingPaginationDTO {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface FinanceBillingPageDTO extends FinanceBillingDatasetDTO {
  pagination: FinanceBillingPaginationDTO;
  generatedAt: string;
}

interface FinanceBillingSourceRow extends FinanceBillingCalcRow {
  projectStatus: string;
  contractId: string;
  contractName: string;
  invoiceNumber: string;
  periodYear: number;
  periodMonth: number;
  submittedDate: string;
  /** `ContractBilling.dueDate` wajib di database, jadi selalu terisi. */
  dueDate: string;
  billedProgressPct: string | null;
  notes: string | null;
}

const WIB_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Tanggal hari ini menurut kalender WIB dalam format `YYYY-MM-DD`. */
function todayWibDateOnly(now: Date = new Date()): string {
  return WIB_DATE_FORMATTER.format(now);
}

function contains(value: string): { contains: string; mode: 'insensitive' } {
  return { contains: value, mode: 'insensitive' };
}

/** ADMIN/DIREKSI seluruh proyek; role lain hanya proyek tempat ia anggota. */
async function accessibleProjectWhere(user: AuthUser): Promise<Prisma.ProjectWhereInput> {
  if (user.role === 'ADMIN' || user.role === 'DIREKSI') {
    return {};
  }

  const memberships = await db.projectMember.findMany({
    where: { userId: user.id },
    select: { projectId: true },
  });

  return { id: { in: memberships.map((member) => member.projectId) } };
}

function toKpiDto(summary: FinanceBillingKpiSummary): FinanceBillingKpiDTO {
  return {
    count: summary.count,
    notPaidCount: summary.notPaidCount,
    paidCount: summary.paidCount,
    totalAmount: decimalToMoneyString(summary.totalAmount),
    paidAmount: decimalToMoneyString(summary.paidAmount),
    outstandingAmount: decimalToMoneyString(summary.outstandingAmount),
    overdueAmount: decimalToMoneyString(summary.overdueAmount),
    overdueCount: summary.overdueCount,
  };
}

function toProjectSummaryDto(
  summary: FinanceBillingProjectSummary,
): FinanceBillingProjectSummaryDTO {
  return {
    projectId: summary.projectId,
    projectCode: summary.projectCode,
    projectName: summary.projectName,
    ...toKpiDto(summary),
  };
}

function matchesQuery(row: FinanceBillingSourceRow, query: string): boolean {
  const needle = query.toLowerCase();

  return [
    row.invoiceNumber,
    row.contractName,
    row.projectCode,
    row.projectName,
  ].some((value) => value.toLowerCase().includes(needle));
}

async function collectFinanceBillingDataset(
  user: AuthUser,
  query: FinanceBillingQueryInput,
): Promise<FinanceBillingDatasetDTO> {
  const today = todayWibDateOnly();
  const projectWhere = await accessibleProjectWhere(user);

  if (query.projectId) {
    projectWhere.id = query.projectId;
  }

  const [billings, projects] = await Promise.all([
    db.contractBilling.findMany({
      where: { contract: { project: projectWhere } },
      include: {
        contract: {
          select: {
            id: true,
            name: true,
            project: { select: { id: true, code: true, name: true, status: true } },
          },
        },
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
    }),
    db.project.findMany({
      where: projectWhere,
      select: { id: true, code: true, name: true },
      orderBy: { code: 'asc' },
    }),
  ]);

  const sourceRows: FinanceBillingSourceRow[] = billings.map((billing) => ({
    id: billing.id,
    projectId: billing.contract.project.id,
    projectCode: billing.contract.project.code,
    projectName: billing.contract.project.name,
    projectStatus: billing.contract.project.status,
    contractId: billing.contract.id,
    contractName: billing.contract.name,
    invoiceNumber: billing.invoiceNumber,
    periodYear: billing.periodYear,
    periodMonth: billing.periodMonth,
    submittedDate: formatDatabaseDate(billing.submittedDate) ?? '',
    dueDate: formatDatabaseDate(billing.dueDate) ?? '',
    paidDate: formatDatabaseDate(billing.paidDate),
    amountNetto: billing.amountNetto.toString(),
    billedProgressPct:
      billing.billedProgressPct === null
        ? null
        : decimalToPercentString(billing.billedProgressPct),
    status: billing.status,
    notes: billing.notes,
  }));

  const filtered = sourceRows
    .filter((row) => {
      if (query.status !== 'SEMUA' && billingDisplayStatus(row, today) !== query.status) {
        return false;
      }

      if (query.dateFrom && row.dueDate < query.dateFrom) {
        return false;
      }

      if (query.dateTo && row.dueDate > query.dateTo) {
        return false;
      }

      if (query.q && !matchesQuery(row, query.q)) {
        return false;
      }

      return true;
    })
    .sort(compareFinanceBillingRows);

  const rows: FinanceBillingRowDTO[] = filtered.map((row) => {
    const displayStatus = billingDisplayStatus(row, today);

    return {
      id: row.id,
      projectId: row.projectId,
      projectCode: row.projectCode,
      projectName: row.projectName,
      projectStatus: row.projectStatus,
      contractId: row.contractId,
      contractName: row.contractName,
      invoiceNumber: row.invoiceNumber,
      periodYear: row.periodYear,
      periodMonth: row.periodMonth,
      submittedDate: row.submittedDate,
      dueDate: row.dueDate,
      paidDate: row.paidDate,
      amountNetto: decimalToMoneyString(row.amountNetto),
      billedProgressPct: row.billedProgressPct,
      status: row.status,
      displayStatus,
      daysUntilDue: daysUntilDue(row.dueDate, today),
      isOverdue: displayStatus === 'OVERDUE',
      notes: row.notes,
    };
  });

  return {
    rows,
    kpis: toKpiDto(summarizeFinanceBilling(filtered, today)),
    projectSummaries: summarizeFinanceBillingByProject(filtered, today).map(
      toProjectSummaryDto,
    ),
    filters: {
      projects,
      statuses: FINANCE_BILLING_FILTER_STATUSES,
    },
    today,
  };
}

async function resolveQuery(userId: string, input: unknown) {
  const user = await authorizeGlobalAccess(userId, FINANCE_BILLING_ROLES);
  const query = financeBillingQuerySchema.parse(input ?? {});

  return { user, query };
}

/** Daftar tagihan lintas proyek + KPI, filter, dan paginasi. */
export async function listFinanceBillings(
  userId: string,
  input: unknown,
): Promise<FinanceBillingPageDTO> {
  const { user, query } = await resolveQuery(userId, input);
  const dataset = await collectFinanceBillingDataset(user, query);
  const total = dataset.rows.length;
  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
  const page = Math.min(query.page, totalPages);
  const start = (page - 1) * query.pageSize;

  return {
    ...dataset,
    rows: dataset.rows.slice(start, start + query.pageSize),
    pagination: { page, pageSize: query.pageSize, total, totalPages },
    generatedAt: new Date().toISOString(),
  };
}

/** Seluruh baris terfilter (tanpa paginasi) untuk laporan Excel. */
export async function collectFinanceBillings(
  userId: string,
  input: unknown,
): Promise<FinanceBillingDatasetDTO> {
  const { user, query } = await resolveQuery(userId, input);

  return collectFinanceBillingDataset(user, query);
}
