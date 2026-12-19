import type { ContractBilling } from '@prisma/client';
import Decimal from 'decimal.js';
import { addDays, differenceInCalendarDays, format } from 'date-fns';

import { db, withTransaction } from '../db';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import {
  assertFieldPermissions,
  authorizeProjectAccess,
  logActivity,
} from '../rbac';
import { decimalToMoneyString, decimalToPercentString } from '../serializers';
import {
  createContractBillingSchema,
  deleteContractBillingSchema,
  markContractBillingPaidSchema,
  type CreateContractBillingInput,
  type DeleteContractBillingInput,
  type MarkContractBillingPaidInput,
} from '../validation';
import { resolveRealizationDeltaForPeriod } from '../../core/engine';
import { formatDatabaseDate, toDatabaseDate } from '../validation/dates';
import {
  getClosedPeriodKeys,
  isPeriodClosed,
  LOCKED_PERIOD_MESSAGE,
} from './periodLock';

export type ContractBillingStatusValue = 'DRAFT' | 'DIAJUKAN' | 'LUNAS';

export interface ContractBillingDTO {
  id: string;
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
  status: ContractBillingStatusValue;
  notes: string | null;
  isOverdue: boolean;
  createdAt: string;
  updatedAt: string;
}

type BillingWithContract = ContractBilling & { contract: { name: string } };

function todayDateString(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

function isOverdue(billing: Pick<ContractBilling, 'status' | 'dueDate' | 'paidDate'>): boolean {
  if (billing.status !== 'DIAJUKAN' || billing.paidDate !== null) {
    return false;
  }

  return differenceInCalendarDays(billing.dueDate, new Date()) < 0;
}

function toBillingDto(billing: BillingWithContract): ContractBillingDTO {
  return {
    id: billing.id,
    contractId: billing.contractId,
    contractName: billing.contract.name,
    invoiceNumber: billing.invoiceNumber,
    periodYear: billing.periodYear,
    periodMonth: billing.periodMonth,
    submittedDate: formatDatabaseDate(billing.submittedDate) ?? '',
    dueDate: formatDatabaseDate(billing.dueDate) ?? '',
    paidDate: formatDatabaseDate(billing.paidDate),
    amountNetto: decimalToMoneyString(billing.amountNetto),
    billedProgressPct:
      billing.billedProgressPct === null
        ? null
        : decimalToPercentString(billing.billedProgressPct),
    status: billing.status,
    notes: billing.notes,
    isOverdue: isOverdue(billing),
    createdAt: billing.createdAt.toISOString(),
    updatedAt: billing.updatedAt.toISOString(),
  };
}

/** Membaca pasangan integer periode dari string `YYYY-MM-DD` tervalidasi. */
function periodFromIsoDate(value: string): { periodYear: number; periodMonth: number } {
  return {
    periodYear: Number(value.slice(0, 4)),
    periodMonth: Number(value.slice(5, 7)),
  };
}

export async function listContractBillings(
  userId: string,
  projectId: string,
): Promise<ContractBillingDTO[]> {
  await authorizeProjectAccess(userId, projectId, undefined, { mode: 'read' });

  const rows = await db.contractBilling.findMany({
    where: { contract: { projectId } },
    include: { contract: { select: { name: true } } },
    orderBy: [{ submittedDate: 'desc' }, { createdAt: 'desc' }],
  });

  return rows.map(toBillingDto);
}

export async function createContractBilling(
  userId: string,
  projectId: string,
  input: CreateContractBillingInput,
): Promise<ContractBillingDTO> {
  const access = await authorizeProjectAccess(
    userId,
    projectId,
    ['ADMIN', 'KEUANGAN'],
    { mode: 'write' },
  );
  const parsed = createContractBillingSchema.parse(input);

  const contract = await db.contract.findFirst({
    where: { id: parsed.contractId, projectId },
  });

  if (!contract) {
    throw new NotFoundError('Kontrak tidak ditemukan pada proyek ini.');
  }

  const submittedDate = toDatabaseDate(parsed.submittedDate);

  if (submittedDate === null) {
    throw new RangeError('Tanggal pengajuan tagihan tidak valid.');
  }

  const dueDate =
    parsed.dueDate === null || parsed.dueDate === undefined
      ? addDays(submittedDate, contract.billingTopDays)
      : toDatabaseDate(parsed.dueDate);

  if (dueDate === null) {
    throw new RangeError('Tanggal jatuh tempo tagihan tidak valid.');
  }

  const period = { periodYear: parsed.periodYear, periodMonth: parsed.periodMonth };
  const closedPeriodKeys = await getClosedPeriodKeys(projectId);

  if (isPeriodClosed(period.periodYear, period.periodMonth, closedPeriodKeys)) {
    throw new ConflictError(LOCKED_PERIOD_MESSAGE, {
      ...period,
      isClosedPeriod: true,
    });
  }

  const [realizationRows, billedAggregate] = await Promise.all([
    db.monthlyProgressRealization.findMany({
      where: { contractId: parsed.contractId },
      select: { periodYear: true, periodMonth: true, cumulativeProgress: true },
      orderBy: [{ periodYear: 'asc' }, { periodMonth: 'asc' }],
    }),
    db.contractBilling.aggregate({
      where: {
        contractId: parsed.contractId,
        periodYear: period.periodYear,
        periodMonth: period.periodMonth,
      },
      _sum: { billedProgressPct: true },
    }),
  ]);

  // Hak tagih memakai DELTA realisasi periode terpilih (bukan kumulatif) agar
  // progres bulan sebelumnya yang sudah ditagih tidak dihitung ulang.
  const realizationPctPeriod = resolveRealizationDeltaForPeriod(realizationRows, period);
  const alreadyBilledPct = billedAggregate._sum.billedProgressPct ?? new Decimal(0);
  const remainingPct = Decimal.max(
    realizationPctPeriod.minus(alreadyBilledPct),
    new Decimal(0),
  );
  const billedProgressPct =
    parsed.billedProgressPct === null || parsed.billedProgressPct === undefined
      ? remainingPct
      : new Decimal(parsed.billedProgressPct);
  const canOverride =
    access.user.role === 'ADMIN' || access.effectiveRole === 'ADMIN';

  if (billedProgressPct.gt(remainingPct) && !canOverride) {
    throw new ValidationError(
      `Persentase yang ditagih (${billedProgressPct.toFixed(2)}%) melebihi sisa delta realisasi periode ini (${remainingPct.toFixed(2)}%).`,
      {
        requestedProgressPct: billedProgressPct.toFixed(2),
        remainingProgressPct: remainingPct.toFixed(2),
      },
    );
  }

  assertFieldPermissions(
    access.effectiveRole,
    'ContractBilling',
    {
      periodYear: period.periodYear,
      periodMonth: period.periodMonth,
      invoiceNumber: parsed.invoiceNumber,
      submittedDate: parsed.submittedDate,
      dueDate: formatDatabaseDate(dueDate),
      amountNetto: parsed.amountNetto,
      billedProgressPct: billedProgressPct.toFixed(4),
      status: 'DIAJUKAN',
      notes: parsed.notes ?? null,
    },
    'CREATE',
  );

  const created = await withTransaction(async (tx) => {
    const billing = await tx.contractBilling.create({
      data: {
        contractId: parsed.contractId,
        periodYear: period.periodYear,
        periodMonth: period.periodMonth,
        invoiceNumber: parsed.invoiceNumber,
        submittedDate,
        dueDate,
        amountNetto: parsed.amountNetto,
        billedProgressPct,
        status: 'DIAJUKAN',
        notes: parsed.notes ?? null,
      },
      include: { contract: { select: { name: true } } },
    });

    await logActivity(
      {
        userId,
        action: 'CREATE',
        entityName: 'ContractBilling',
        entityId: billing.id,
        newValue: {
          projectId,
          contractId: billing.contractId,
          invoiceNumber: billing.invoiceNumber,
          periodYear: billing.periodYear,
          periodMonth: billing.periodMonth,
          submittedDate: formatDatabaseDate(billing.submittedDate),
          dueDate: formatDatabaseDate(billing.dueDate),
          amountNetto: billing.amountNetto.toString(),
          billedProgressPct: billing.billedProgressPct?.toString() ?? null,
          status: billing.status,
        },
      },
      tx,
    );

    return billing;
  });

  return toBillingDto(created);
}

export async function markContractBillingPaid(
  userId: string,
  projectId: string,
  input: MarkContractBillingPaidInput,
): Promise<ContractBillingDTO> {
  const access = await authorizeProjectAccess(
    userId,
    projectId,
    ['ADMIN', 'KEUANGAN'],
    { mode: 'write' },
  );
  const parsed = markContractBillingPaidSchema.parse(input);

  const billing = await db.contractBilling.findFirst({
    where: { id: parsed.billingId, contract: { projectId } },
    include: { contract: { select: { name: true } } },
  });

  if (!billing) {
    throw new NotFoundError('Tagihan tidak ditemukan pada proyek ini.');
  }

  if (billing.status === 'LUNAS' && billing.paidDate !== null) {
    return toBillingDto(billing);
  }

  const paidDate =
    parsed.paidDate === null || parsed.paidDate === undefined
      ? toDatabaseDate(todayDateString())
      : toDatabaseDate(parsed.paidDate);

  if (paidDate === null) {
    throw new RangeError('Tanggal pembayaran tagihan tidak valid.');
  }

  if (differenceInCalendarDays(paidDate, billing.submittedDate) < 0) {
    throw new ValidationError(
      'Tanggal cair tidak boleh sebelum tanggal ajuan tagihan.',
      {
        paidDate: formatDatabaseDate(paidDate),
        submittedDate: formatDatabaseDate(billing.submittedDate),
      },
    );
  }

  const paidPeriod = periodFromIsoDate(
    formatDatabaseDate(paidDate) ?? todayDateString(),
  );
  const closedPeriodKeys = await getClosedPeriodKeys(projectId);

  if (isPeriodClosed(paidPeriod.periodYear, paidPeriod.periodMonth, closedPeriodKeys)) {
    throw new ConflictError(LOCKED_PERIOD_MESSAGE, {
      ...paidPeriod,
      isClosedPeriod: true,
    });
  }

  assertFieldPermissions(
    access.effectiveRole,
    'ContractBilling',
    {
      status: 'LUNAS',
      paidDate: formatDatabaseDate(paidDate),
    },
    'UPDATE',
  );

  const updated = await withTransaction(async (tx) => {
    const result = await tx.contractBilling.update({
      where: { id: billing.id },
      data: { status: 'LUNAS', paidDate },
      include: { contract: { select: { name: true } } },
    });

    await logActivity(
      {
        userId,
        action: 'UPDATE',
        entityName: 'ContractBilling',
        entityId: result.id,
        oldValue: {
          status: billing.status,
          paidDate: formatDatabaseDate(billing.paidDate),
        },
        newValue: {
          status: result.status,
          paidDate: formatDatabaseDate(result.paidDate),
        },
      },
      tx,
    );

    return result;
  });

  return toBillingDto(updated);
}

export async function deleteContractBilling(
  userId: string,
  projectId: string,
  input: DeleteContractBillingInput,
): Promise<void> {
  const access = await authorizeProjectAccess(userId, projectId, ['ADMIN'], {
    mode: 'write',
  });
  const parsed = deleteContractBillingSchema.parse(input);

  const billing = await db.contractBilling.findFirst({
    where: { id: parsed.billingId, contract: { projectId } },
  });

  if (!billing) {
    throw new NotFoundError('Tagihan tidak ditemukan pada proyek ini.');
  }

  const closedPeriodKeys = await getClosedPeriodKeys(projectId);

  if (isPeriodClosed(billing.periodYear, billing.periodMonth, closedPeriodKeys)) {
    throw new ConflictError(LOCKED_PERIOD_MESSAGE, {
      periodYear: billing.periodYear,
      periodMonth: billing.periodMonth,
      isClosedPeriod: true,
    });
  }

  assertFieldPermissions(access.effectiveRole, 'ContractBilling', {}, 'DELETE');

  await withTransaction(async (tx) => {
    await tx.contractBilling.delete({ where: { id: billing.id } });

    await logActivity(
      {
        userId,
        action: 'DELETE',
        entityName: 'ContractBilling',
        entityId: billing.id,
        oldValue: {
          contractId: billing.contractId,
          invoiceNumber: billing.invoiceNumber,
          periodYear: billing.periodYear,
          periodMonth: billing.periodMonth,
          amountNetto: billing.amountNetto.toString(),
          status: billing.status,
        },
      },
      tx,
    );
  });
}
