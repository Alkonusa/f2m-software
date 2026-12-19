import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";

import { db, withTransaction, type DbClient } from "../db";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../errors";
import {
  assertFieldPermissions,
  authorizeProjectAccess,
  logActivity,
} from "../rbac";
import {
  decimalToMoneyString,
  decimalToString,
  omitKeys,
  pickDefined,
} from "../serializers";
import {
  formatDatabaseDate,
  milestoneToDatabaseDate,
  toDatabaseDate,
} from "../validation/dates";
import {
  budgetItemCreateSchema,
  budgetItemUpdateSchema,
  deleteBudgetItemSchema,
  purchaseOrderUpsertSchema,
  splitPurchaseOrderSchema,
  type BudgetItemCreateInput,
  type BudgetItemUpdateInput,
  type PurchaseOrderUpsertInput,
  type SplitPurchaseOrderInput,
} from "../validation";
import {
  aggregateBudgetVsPo,
  distributeCashOut,
  reconcileCashOut,
  rebalanceCashOutRows,
  resolvePoCashOutView,
  splitPurchaseOrder,
  type LeadTimeSettings,
  type MilestoneResult,
} from "../../core/engine";
import {
  getClosedPeriodKeys,
  isScheduleLocked,
  LOCKED_PERIOD_MESSAGE,
} from "./periodLock";
import { mapPaymentTermDto, type PaymentTermDTO } from "./paymentTermService";

export interface HeldSchedulesInfo {
  held: boolean;
  reason: string | null;
  unassignedAmount: string;
}

export interface PurchaseOrderScheduleDTO {
  id: string;
  paymentType: string;
  dueDate: string | null;
  periodYear: number;
  periodMonth: number;
  amount: string;
  isPaid: boolean;
  paidAt: string | null;
}

export interface PurchaseOrderDTO {
  id: string;
  budgetItemId: string;
  poNumber: string | null;
  isForecast: boolean;
  brand: string | null;
  supplierName: string | null;
  poValue: string;
  dpPercentage: string;
  dpAmount: string;
  settlementAmount: string;
  settlementTermDays: number;
  productionLeadDays: number;
  mosTargetDate: string | null;
  milestones: {
    maxApprovalDate: string | null;
    maxPoDate: string | null;
    dpDueDate: string | null;
    giroDate: string | null;
    settlementDueDate: string | null;
  };
  schedules: PurchaseOrderScheduleDTO[];
  /** Termin fleksibel PO (1..n). Kosong untuk PO lama yang memakai jadwal MOS. */
  paymentTerms: PaymentTermDTO[];
  hasPaymentTerms: boolean;
  heldSchedules: HeldSchedulesInfo;
  budget: {
    id: string;
    itemCode: string;
    description: string;
    pbBudgetValue: string;
    totalPoValue: string;
    variance: string;
    variancePercentage: string | null;
    isOverBudget: boolean;
    isFullyAllocated: boolean;
  };
  reconciliation: {
    poValue: string;
    distributedTotal: string;
    variance: string;
    isBalanced: boolean;
    scheduleCount: number;
  };
}

export interface ProcurementBudgetItemDTO {
  id: string;
  divisionId: string;
  divisionCode: string;
  divisionName: string;
  itemCode: string;
  description: string;
  specification: string | null;
  pbBudgetValue: string;
  pnValue: string | null;
  sortOrder: number;
  purchaseOrders: PurchaseOrderDTO[];
  aggregate: {
    totalPoValue: string;
    actualPoValue: string;
    forecastPoValue: string;
    variance: string;
    variancePercentage: string | null;
    isOverBudget: boolean;
    isFullyAllocated: boolean;
    poCount: number;
    actualPoCount: number;
    forecastPoCount: number;
  };
}

export interface ProcurementMatrixDTO {
  projectId: string;
  items: ProcurementBudgetItemDTO[];
  totals: {
    budgetItemCount: number;
    poCount: number;
    totalPbBudgetValue: string;
    totalPoValue: string;
    totalActualPoValue: string;
    totalForecastPoValue: string;
    totalVariance: string;
    overBudgetItemCount: number;
  };
  warnings: string[];
}

interface ProjectLeadTimesSource {
  approvalLeadDays: number;
  poLeadDays: number;
  dpLeadDays: number;
  giroLeadDays: number;
}

function resolveLeadTimes(project: ProjectLeadTimesSource): LeadTimeSettings {
  return {
    approvalLeadDays: project.approvalLeadDays,
    poLeadDays: project.poLeadDays,
    dpLeadDays: project.dpLeadDays,
    giroLeadDays: project.giroLeadDays,
  };
}

interface DistributionPlan {
  milestones: MilestoneResult;
  rows: ReturnType<typeof rebalanceCashOutRows>["rows"];
  held: boolean;
  reason: string | null;
  unassignedAmount: Decimal;
  dpAmount: Decimal;
  settlementAmount: Decimal;
  poValue: Decimal;
}

/**
 * Menghitung milestone + distribusi DP/Pelunasan murni dari engine,
 * lalu menyerap selisih pembulatan ke termin pelunasan (CQ = 0).
 */
function buildDistributionPlan(input: {
  poValue: string;
  dpPercentage: string;
  productionLeadDays: number;
  settlementTermDays: number;
  mosTargetDate: Date | null;
  leadTimes: LeadTimeSettings;
}): DistributionPlan {
  const mosIsoDate = formatDatabaseDate(input.mosTargetDate);

  const distribution = distributeCashOut({
    poValue: input.poValue,
    dpPercentage: input.dpPercentage,
    mosTargetDate: mosIsoDate,
    productionLeadDays: input.productionLeadDays,
    settlementTermDays: input.settlementTermDays,
    leadTimes: input.leadTimes,
  });

  const rebalanced = rebalanceCashOutRows(
    distribution.rows,
    distribution.split.poValue,
  );

  const reconciliation = reconcileCashOut({
    poValue: distribution.split.poValue,
    schedules: rebalanced.rows,
  });

  if (!reconciliation.isBalanced) {
    throw new Error(
      `Rekonsiliasi cash out gagal: variance ${reconciliation.variance.toFixed(2)} (CQ harus 0).`,
    );
  }

  const pendingRows = rebalanced.rows.filter(
    (row) => row.periodYear === null || row.periodMonth === null,
  );
  const unassignedAmount = pendingRows.reduce(
    (total, row) => total.plus(row.amount),
    new Decimal(0),
  );

  return {
    milestones: distribution.milestones,
    rows: rebalanced.rows,
    held: pendingRows.length > 0,
    reason:
      pendingRows.length > 0
        ? "mosTargetDate belum diisi sehingga jadwal pembayaran belum dapat ditempatkan pada periode."
        : null,
    unassignedAmount,
    dpAmount: distribution.split.dpAmount,
    settlementAmount: distribution.split.settlementAmount,
    poValue: distribution.split.poValue,
  };
}

interface ExistingSchedule {
  id: string;
  paymentType: string;
  periodYear: number;
  periodMonth: number;
  amount: Prisma.Decimal;
  isPaid: boolean;
  paidAt: Date | null;
}

/**
 * Menjaga termin yang sudah lunas. Termin yang berada di periode tertutup
 * (Snapshot) terkunci mutlak: nominal maupun periodenya tidak boleh bergeser.
 */
function assertPaidSchedulesPreserved(
  plan: DistributionPlan,
  existingSchedules: readonly ExistingSchedule[],
  closedPeriodKeys: ReadonlySet<string>,
): void {
  const paidSchedules = existingSchedules.filter((schedule) => schedule.isPaid);

  if (paidSchedules.length === 0) {
    return;
  }

  for (const paid of paidSchedules) {
    const nextRow = plan.rows.find(
      (row) => row.paymentType === paid.paymentType,
    );
    const locked = isScheduleLocked(paid, closedPeriodKeys);

    if (!nextRow) {
      throw new ConflictError(
        locked
          ? LOCKED_PERIOD_MESSAGE
          : `Termin ${paid.paymentType} sudah diverifikasi pembayarannya sehingga PO tidak dapat diubah. Batalkan verifikasi pembayaran terlebih dahulu.`,
        { paymentType: paid.paymentType, locked },
      );
    }

    if (decimalToString(paid.amount) !== nextRow.amount.toFixed(2)) {
      throw new ConflictError(
        locked
          ? LOCKED_PERIOD_MESSAGE
          : `Nominal termin ${paid.paymentType} sudah dibayar dan tidak boleh berubah. Batalkan verifikasi pembayaran terlebih dahulu.`,
        {
          paymentType: paid.paymentType,
          locked,
          paidAmount: decimalToString(paid.amount),
          nextAmount: nextRow.amount.toFixed(2),
        },
      );
    }

    if (
      locked &&
      (paid.periodYear !== nextRow.periodYear ||
        paid.periodMonth !== nextRow.periodMonth)
    ) {
      throw new ConflictError(LOCKED_PERIOD_MESSAGE, {
        paymentType: paid.paymentType,
        locked: true,
        oldPeriod: { year: paid.periodYear, month: paid.periodMonth },
        newPeriod: { year: nextRow.periodYear, month: nextRow.periodMonth },
      });
    }
  }
}

async function replaceSchedules(
  tx: Prisma.TransactionClient,
  purchaseOrderItemId: string,
  plan: DistributionPlan,
  existingSchedules: readonly ExistingSchedule[],
): Promise<void> {
  const paidByType = new Map(
    existingSchedules
      .filter((schedule) => schedule.isPaid)
      .map((schedule) => [schedule.paymentType, schedule]),
  );

  await tx.cashOutSchedule.deleteMany({ where: { purchaseOrderItemId } });

  if (plan.held || plan.rows.length === 0) {
    return;
  }

  await tx.cashOutSchedule.createMany({
    data: plan.rows.map((row) => {
      const previousPaid = paidByType.get(row.paymentType);
      const isPaid = previousPaid !== undefined;

      return {
        purchaseOrderItemId,
        paymentType: row.paymentType,
        dueDate: row.dueDate,
        periodYear: row.periodYear as number,
        periodMonth: row.periodMonth as number,
        amount: row.amount.toFixed(2),
        isPaid,
        paidAt: isPaid ? previousPaid.paidAt : null,
      };
    }),
  });
}

type PurchaseOrderWithSchedules = Prisma.PurchaseOrderItemGetPayload<{
  include: { cashOutSchedules: true; paymentTerms: true };
}>;

type BudgetItemWithOrders = Prisma.MaterialBudgetItemGetPayload<{
  include: {
    division: true;
    purchaseOrders: { include: { cashOutSchedules: true; paymentTerms: true } };
  };
}>;

function buildPurchaseOrderDto(
  po: PurchaseOrderWithSchedules,
  budget: BudgetItemWithOrders,
  plan?: DistributionPlan,
): PurchaseOrderDTO {
  const split =
    plan === undefined
      ? splitPurchaseOrder({
          poValue: po.poValue.toString(),
          dpPercentage: po.dpPercentage.toString(),
        })
      : {
          dpAmount: plan.dpAmount,
          settlementAmount: plan.settlementAmount,
        };

  const aggregate = aggregateBudgetVsPo({
    pbBudgetValue: budget.pbBudgetValue.toString(),
    purchaseOrders: budget.purchaseOrders.map((order) => ({
      poValue: order.poValue.toString(),
      isForecast: order.isForecast,
      dpPercentage: order.dpPercentage.toString(),
    })),
  });

  const schedules = [...po.cashOutSchedules].sort((a, b) =>
    a.paymentType === b.paymentType ? 0 : a.paymentType === "DP" ? -1 : 1,
  );

  const paymentTerms = [...po.paymentTerms]
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map(mapPaymentTermDto);
  const hasPaymentTerms = paymentTerms.length > 0;

  const effectiveRows = resolvePoCashOutView({
    poValue: po.poValue.toString(),
    paymentTerms: po.paymentTerms.map((term) => ({
      ...term,
      plannedDate: formatDatabaseDate(term.plannedDate),
      giroDueDate: formatDatabaseDate(term.giroDueDate),
      paidDate: formatDatabaseDate(term.paidDate),
    })),
    cashOutSchedules: po.cashOutSchedules,
    dpDueDate: formatDatabaseDate(po.dpDueDate),
    settlementDueDate: formatDatabaseDate(po.settlementDueDate),
    fallbackDate: formatDatabaseDate(po.mosTargetDate),
  }).rows;

  const reconciliation = reconcileCashOut({
    poValue: po.poValue.toString(),
    schedules: effectiveRows.map((row) => ({
      amount: row.amount.toString(),
    })),
  });

  const unassignedAmount = effectiveRows
    .filter((row) => row.periodYear === null || row.periodMonth === null)
    .reduce((total, row) => total.plus(row.amount), new Decimal(0));

  const heldLegacy = !hasPaymentTerms && po.mosTargetDate === null;
  const heldTerm =
    hasPaymentTerms &&
    effectiveRows.some((row) => row.periodYear === null || row.periodMonth === null);

  return {
    id: po.id,
    budgetItemId: po.budgetItemId,
    poNumber: po.poNumber,
    isForecast: po.isForecast,
    brand: po.brand,
    supplierName: po.supplierName,
    poValue: decimalToMoneyString(po.poValue),
    dpPercentage: decimalToMoneyString(po.dpPercentage),
    dpAmount: decimalToMoneyString(split.dpAmount),
    settlementAmount: decimalToMoneyString(split.settlementAmount),
    settlementTermDays: po.settlementTermDays,
    productionLeadDays: po.productionLeadDays,
    mosTargetDate: formatDatabaseDate(po.mosTargetDate),
    milestones: {
      maxApprovalDate: formatDatabaseDate(po.maxApprovalDate),
      maxPoDate: formatDatabaseDate(po.maxPoDate),
      dpDueDate: formatDatabaseDate(po.dpDueDate),
      giroDate: formatDatabaseDate(po.giroDate),
      settlementDueDate: formatDatabaseDate(po.settlementDueDate),
    },
    paymentTerms,
    hasPaymentTerms,
    schedules: schedules.map((schedule) => ({
      id: schedule.id,
      paymentType: schedule.paymentType,
      dueDate: formatDatabaseDate(schedule.dueDate),
      periodYear: schedule.periodYear,
      periodMonth: schedule.periodMonth,
      amount: decimalToMoneyString(schedule.amount),
      isPaid: schedule.isPaid,
      paidAt: schedule.paidAt === null ? null : schedule.paidAt.toISOString(),
    })),
    heldSchedules: {
      held: heldLegacy || heldTerm,
      reason: heldTerm
        ? "Sebagian termin belum memiliki tanggal efektif/jatuh tempo sehingga belum masuk matriks arus kas."
        : heldLegacy
          ? "mosTargetDate belum diisi sehingga jadwal pembayaran belum ditempatkan."
          : null,
      unassignedAmount: decimalToMoneyString(unassignedAmount),
    },
    budget: {
      id: budget.id,
      itemCode: budget.itemCode,
      description: budget.description,
      pbBudgetValue: decimalToMoneyString(budget.pbBudgetValue),
      totalPoValue: decimalToMoneyString(aggregate.totalPoValue),
      variance: decimalToMoneyString(aggregate.variance),
      variancePercentage:
        aggregate.variancePercentage === null
          ? null
          : aggregate.variancePercentage.toFixed(4),
      isOverBudget: aggregate.isOverBudget,
      isFullyAllocated: aggregate.isFullyAllocated,
    },
    reconciliation: {
      poValue: decimalToMoneyString(reconciliation.poValue),
      distributedTotal: decimalToMoneyString(reconciliation.distributedTotal),
      variance: decimalToMoneyString(reconciliation.variance),
      isBalanced: reconciliation.isBalanced,
      scheduleCount: reconciliation.scheduleCount,
    },
  };
}

async function loadPurchaseOrder(
  client: DbClient,
  purchaseOrderItemId: string,
  projectId: string,
): Promise<{ po: PurchaseOrderWithSchedules; budget: BudgetItemWithOrders }> {
  const po = await client.purchaseOrderItem.findFirst({
    where: { id: purchaseOrderItemId, budgetItem: { projectId } },
    include: {
      cashOutSchedules: true,
      paymentTerms: true,
    },
  });

  if (!po) {
    throw new NotFoundError("Item PO tidak ditemukan pada proyek ini.");
  }

  const budget = await client.materialBudgetItem.findUnique({
    where: { id: po.budgetItemId },
    include: {
      division: true,
      purchaseOrders: { include: { cashOutSchedules: true, paymentTerms: true } },
    },
  });

  if (!budget) {
    throw new NotFoundError("Item anggaran dari PO tersebut tidak ditemukan.");
  }

  return { po, budget };
}

interface MutatePoOptions {
  allowCreate: boolean;
}

async function upsertPurchaseOrderInTransaction(
  tx: Prisma.TransactionClient,
  params: {
    userId: string;
    project: ProjectLeadTimesSource & { id: string };
    input: PurchaseOrderUpsertInput;
    options: MutatePoOptions;
  },
): Promise<{ purchaseOrderItemId: string; created: boolean }> {
  const { userId, project, input, options } = params;

  if (input.budgetItemId === undefined && input.id === undefined) {
    throw new ValidationError(
      "Item anggaran wajib diisi untuk pembuatan PO baru.",
    );
  }

  const budgetWhere: Prisma.MaterialBudgetItemWhereInput =
    input.budgetItemId !== undefined
      ? { id: input.budgetItemId, projectId: project.id }
      : { projectId: project.id, purchaseOrders: { some: { id: input.id } } };

  const budget = await tx.materialBudgetItem.findFirst({
    where: budgetWhere,
    include: {
      division: true,
      purchaseOrders: {
        include: { cashOutSchedules: true, paymentTerms: true },
      },
    },
  });

  if (!budget) {
    throw new NotFoundError("Item anggaran tidak ditemukan pada proyek ini.");
  }

  const existing = input.id
    ? budget.purchaseOrders.find((order) => order.id === input.id)
    : undefined;

  if (input.id && !existing) {
    throw new NotFoundError(
      "Item PO tidak ditemukan pada item anggaran tersebut.",
    );
  }

  if (!existing && !options.allowCreate) {
    throw new ForbiddenError("Anda tidak diizinkan membuat item PO baru.");
  }

  const merged = {
    poValue: input.poValue ?? existing?.poValue.toString(),
    dpPercentage:
      input.dpPercentage ?? existing?.dpPercentage.toString() ?? "20",
    settlementTermDays:
      input.settlementTermDays ?? existing?.settlementTermDays ?? 30,
    productionLeadDays:
      input.productionLeadDays ?? existing?.productionLeadDays ?? 0,
    mosTargetDate:
      input.mosTargetDate === undefined
        ? (existing?.mosTargetDate ?? null)
        : toDatabaseDate(input.mosTargetDate),
    isForecast: input.isForecast ?? existing?.isForecast ?? true,
    poNumber:
      input.poNumber === undefined
        ? (existing?.poNumber ?? null)
        : input.poNumber,
    brand: input.brand === undefined ? (existing?.brand ?? null) : input.brand,
    supplierName:
      input.supplierName === undefined
        ? (existing?.supplierName ?? null)
        : input.supplierName,
  };

  if (merged.poValue === undefined) {
    throw new ValidationError("Nilai PO wajib diisi untuk PO baru.");
  }

  const existingTerms = existing?.paymentTerms ?? [];
  const hasPaymentTerms = existingTerms.length > 0;

  if (
    hasPaymentTerms &&
    existing !== undefined &&
    new Decimal(merged.poValue).toString() !== existing.poValue.toString()
  ) {
    throw new ConflictError(
      "PO ini memakai termin pembayaran fleksibel. Hapus termin terlebih dahulu melalui editor termin sebelum mengubah Nilai PO.",
      { purchaseOrderItemId: existing.id },
    );
  }

  const plan = buildDistributionPlan({
    poValue: merged.poValue,
    dpPercentage: merged.dpPercentage,
    productionLeadDays: merged.productionLeadDays,
    settlementTermDays: merged.settlementTermDays,
    mosTargetDate: merged.mosTargetDate,
    leadTimes: resolveLeadTimes(project),
  });

  const closedPeriodKeys = await getClosedPeriodKeys(project.id, tx);

  if (!hasPaymentTerms) {
    assertPaidSchedulesPreserved(
      plan,
      existing?.cashOutSchedules ?? [],
      closedPeriodKeys,
    );
  }

  const milestoneData = {
    maxApprovalDate: milestoneToDatabaseDate(plan.milestones.maxApprovalDate),
    maxPoDate: milestoneToDatabaseDate(plan.milestones.maxPoDate),
    dpDueDate: milestoneToDatabaseDate(plan.milestones.dpDueDate),
    giroDate: milestoneToDatabaseDate(plan.milestones.giroDate),
    settlementDueDate: milestoneToDatabaseDate(
      plan.milestones.settlementDueDate,
    ),
  };

  const poData = {
    poNumber: merged.poNumber,
    isForecast: merged.isForecast,
    brand: merged.brand,
    supplierName: merged.supplierName,
    poValue: merged.poValue,
    dpPercentage: merged.dpPercentage,
    settlementTermDays: merged.settlementTermDays,
    productionLeadDays: merged.productionLeadDays,
    mosTargetDate: merged.mosTargetDate,
    ...milestoneData,
  };

  let purchaseOrderItemId: string;

  if (existing) {
    const updated = await tx.purchaseOrderItem.update({
      where: { id: existing.id },
      data: poData,
    });
    purchaseOrderItemId = updated.id;
  } else {
    const created = await tx.purchaseOrderItem.create({
      data: {
        ...poData,
        budgetItemId: budget.id,
      },
    });
    purchaseOrderItemId = created.id;
  }

  if (!hasPaymentTerms) {
    await replaceSchedules(
      tx,
      purchaseOrderItemId,
      plan,
      existing?.cashOutSchedules ?? [],
    );
  }

  await logActivity(
    {
      userId,
      action: existing ? "UPDATE" : "CREATE",
      entityName: "PurchaseOrderItem",
      entityId: purchaseOrderItemId,
      oldValue: existing
        ? {
            poNumber: existing.poNumber,
            isForecast: existing.isForecast,
            poValue: decimalToString(existing.poValue),
            dpPercentage: decimalToString(existing.dpPercentage),
            mosTargetDate: formatDatabaseDate(existing.mosTargetDate),
            schedules: existing.cashOutSchedules.map((schedule) => ({
              paymentType: schedule.paymentType,
              amount: decimalToString(schedule.amount),
              periodYear: schedule.periodYear,
              periodMonth: schedule.periodMonth,
            })),
          }
        : undefined,
      newValue: {
        budgetItemId: budget.id,
        poNumber: merged.poNumber,
        isForecast: merged.isForecast,
        poValue: merged.poValue,
        dpPercentage: merged.dpPercentage,
        mosTargetDate: formatDatabaseDate(merged.mosTargetDate),
        ...(hasPaymentTerms
          ? {
              paymentTerms: existingTerms.map((term) => ({
                id: term.id,
                label: term.label,
                amount: decimalToString(term.amount),
                status: term.status,
              })),
              schedulesPreserved: true,
            }
          : {
              schedules: plan.rows.map((row) => ({
                paymentType: row.paymentType,
                amount: row.amount.toFixed(2),
                periodYear: row.periodYear,
                periodMonth: row.periodMonth,
              })),
            }),
      },
    },
    tx,
  );

  return { purchaseOrderItemId, created: existing === undefined };
}

export interface UpsertPurchaseOrderResult {
  purchaseOrder: PurchaseOrderDTO;
  budget: ProcurementBudgetItemDTO["aggregate"];
  heldSchedules: HeldSchedulesInfo;
  warnings: string[];
}

/** Simpan/ubah satu item PO beserta milestone dan jadwal cash out (transaksional). */
export async function upsertPurchaseOrderItem(
  userId: string,
  projectId: string,
  input: PurchaseOrderUpsertInput,
): Promise<UpsertPurchaseOrderResult> {
  // Tim lapangan (PIC/PM Proyek) diizinkan masuk lewat field-level guard
  // (hanya `mosTargetDate`), sedangkan PURCHASING/ADMIN mengelola seluruh
  // atribut pengadaan.
  const access = await authorizeProjectAccess(
    userId,
    projectId,
    ["ADMIN", "PURCHASING", "PIC_PROYEK", "PM_PROYEK"],
    { mode: "write" },
  );
  const parsed = purchaseOrderUpsertSchema.parse(input);

  assertFieldPermissions(
    access.effectiveRole,
    "PurchaseOrderItem",
    omitKeys(pickDefined(parsed), ["id", "budgetItemId"]),
    parsed.id ? "UPDATE" : "CREATE",
  );

  const purchaseOrderItemId = await withTransaction(async (tx) =>
    upsertPurchaseOrderInTransaction(tx, {
      userId,
      project: access.project,
      input: parsed,
      options: { allowCreate: true },
    }),
  );

  const { po, budget } = await loadPurchaseOrder(
    db,
    purchaseOrderItemId.purchaseOrderItemId,
    projectId,
  );
  const dto = buildPurchaseOrderDto(po, budget);
  const warnings: string[] = [];

  if (dto.budget.isOverBudget) {
    warnings.push(
      `Nilai PO melebihi anggaran PB sebesar Rp ${dto.budget.variance.replace("-", "")}.`,
    );
  }

  if (dto.heldSchedules.held) {
    warnings.push("Jadwal pembayaran ditahan sampai tanggal MOS diisi.");
  }

  return {
    purchaseOrder: dto,
    budget: budgetItemAggregate(budget),
    heldSchedules: dto.heldSchedules,
    warnings,
  };
}

function budgetItemAggregate(
  budget: BudgetItemWithOrders,
): ProcurementBudgetItemDTO["aggregate"] {
  const aggregate = aggregateBudgetVsPo({
    pbBudgetValue: budget.pbBudgetValue.toString(),
    purchaseOrders: budget.purchaseOrders.map((order) => ({
      poValue: order.poValue.toString(),
      isForecast: order.isForecast,
      dpPercentage: order.dpPercentage.toString(),
    })),
  });

  return {
    totalPoValue: decimalToMoneyString(aggregate.totalPoValue),
    actualPoValue: decimalToMoneyString(aggregate.actualPoValue),
    forecastPoValue: decimalToMoneyString(aggregate.forecastPoValue),
    variance: decimalToMoneyString(aggregate.variance),
    variancePercentage:
      aggregate.variancePercentage === null
        ? null
        : aggregate.variancePercentage.toFixed(4),
    isOverBudget: aggregate.isOverBudget,
    isFullyAllocated: aggregate.isFullyAllocated,
    poCount: aggregate.poCount,
    actualPoCount: aggregate.actualPoCount,
    forecastPoCount: aggregate.forecastPoCount,
  };
}

/** Simpan beberapa PO sekaligus untuk satu item anggaran (Split PO) secara atomik. */
export async function upsertSplitPurchaseOrder(
  userId: string,
  projectId: string,
  input: SplitPurchaseOrderInput,
): Promise<{
  purchaseOrders: PurchaseOrderDTO[];
  budget: ProcurementBudgetItemDTO["aggregate"];
}> {
  const access = await authorizeProjectAccess(
    userId,
    projectId,
    ["ADMIN", "PURCHASING"],
    {
      mode: "write",
    },
  );
  const parsed = splitPurchaseOrderSchema.parse(input);

  for (const order of parsed.purchaseOrders) {
    assertFieldPermissions(
      access.effectiveRole,
      "PurchaseOrderItem",
      omitKeys(pickDefined(order), ["budgetItemId"]),
      "CREATE",
    );
  }

  await withTransaction(async (tx) => {
    for (const order of parsed.purchaseOrders) {
      await upsertPurchaseOrderInTransaction(tx, {
        userId,
        project: access.project,
        input: { ...order, budgetItemId: parsed.budgetItemId },
        options: { allowCreate: true },
      });
    }
  });

  const budget = await db.materialBudgetItem.findFirst({
    where: { id: parsed.budgetItemId, projectId },
    include: {
      division: true,
      purchaseOrders: { include: { cashOutSchedules: true, paymentTerms: true } },
    },
  });

  if (!budget) {
    throw new NotFoundError("Item anggaran tidak ditemukan pada proyek ini.");
  }

  return {
    purchaseOrders: budget.purchaseOrders.map((po) =>
      buildPurchaseOrderDto(po, budget),
    ),
    budget: budgetItemAggregate(budget),
  };
}

export async function deletePurchaseOrderItem(
  userId: string,
  projectId: string,
  purchaseOrderItemId: string,
): Promise<void> {
  const access = await authorizeProjectAccess(
    userId,
    projectId,
    ["ADMIN", "PURCHASING"],
    {
      mode: "write",
    },
  );

  assertFieldPermissions(
    access.effectiveRole,
    "PurchaseOrderItem",
    {},
    "DELETE",
  );

  const { po } = await loadPurchaseOrder(db, purchaseOrderItemId, projectId);
  const closedPeriodKeys = await getClosedPeriodKeys(projectId);

  if (po.cashOutSchedules.some((schedule) => isScheduleLocked(schedule, closedPeriodKeys))) {
    throw new ConflictError(LOCKED_PERIOD_MESSAGE, {
      purchaseOrderItemId: po.id,
    });
  }

  if (po.paymentTerms.some((term) => term.status !== "BELUM_BAYAR")) {
    throw new ConflictError(
      "PO ini memiliki termin yang sudah diproses pembayarannya sehingga tidak dapat dihapus.",
      { purchaseOrderItemId: po.id },
    );
  }

  await withTransaction(async (tx) => {
    await tx.purchaseOrderItem.delete({ where: { id: purchaseOrderItemId } });

    await logActivity(
      {
        userId,
        action: "DELETE",
        entityName: "PurchaseOrderItem",
        entityId: purchaseOrderItemId,
        oldValue: {
          budgetItemId: po.budgetItemId,
          poNumber: po.poNumber,
          isForecast: po.isForecast,
          poValue: decimalToString(po.poValue),
          schedules: po.cashOutSchedules.map((schedule) => ({
            paymentType: schedule.paymentType,
            amount: decimalToString(schedule.amount),
          })),
          paymentTerms: po.paymentTerms.map((term) => ({
            id: term.id,
            label: term.label,
            amount: decimalToString(term.amount),
            status: term.status,
          })),
        },
      },
      tx,
    );
  });
}

/** Matriks anggaran PB vs PO (Split PO dihitung sekali per item anggaran). */
export async function listProcurementMatrix(
  userId: string,
  projectId: string,
): Promise<ProcurementMatrixDTO> {
  await authorizeProjectAccess(userId, projectId, undefined, { mode: "read" });

  const budgets = await db.materialBudgetItem.findMany({
    where: { projectId },
    orderBy: [
      { division: { sortOrder: "asc" } },
      { sortOrder: "asc" },
      { itemCode: "asc" },
    ],
    include: {
      division: true,
      purchaseOrders: { include: { cashOutSchedules: true, paymentTerms: true } },
    },
  });

  const items: ProcurementBudgetItemDTO[] = budgets.map((budget) => ({
    id: budget.id,
    divisionId: budget.divisionId,
    divisionCode: budget.division.code,
    divisionName: budget.division.name,
    itemCode: budget.itemCode,
    description: budget.description,
    specification: budget.specification,
    pbBudgetValue: decimalToMoneyString(budget.pbBudgetValue),
    pnValue:
      budget.pnValue === null ? null : decimalToMoneyString(budget.pnValue),
    sortOrder: budget.sortOrder,
    purchaseOrders: budget.purchaseOrders.map((po) =>
      buildPurchaseOrderDto(po, budget),
    ),
    aggregate: budgetItemAggregate(budget),
  }));

  const totals = items.reduce(
    (accumulator, item) => ({
      budgetItemCount: accumulator.budgetItemCount + 1,
      poCount: accumulator.poCount + item.aggregate.poCount,
      totalPbBudgetValue: accumulator.totalPbBudgetValue.plus(
        item.pbBudgetValue,
      ),
      totalPoValue: accumulator.totalPoValue.plus(item.aggregate.totalPoValue),
      totalActualPoValue: accumulator.totalActualPoValue.plus(
        item.aggregate.actualPoValue,
      ),
      totalForecastPoValue: accumulator.totalForecastPoValue.plus(
        item.aggregate.forecastPoValue,
      ),
      totalVariance: accumulator.totalVariance.plus(item.aggregate.variance),
      overBudgetItemCount:
        accumulator.overBudgetItemCount + (item.aggregate.isOverBudget ? 1 : 0),
    }),
    {
      budgetItemCount: 0,
      poCount: 0,
      totalPbBudgetValue: new Decimal(0),
      totalPoValue: new Decimal(0),
      totalActualPoValue: new Decimal(0),
      totalForecastPoValue: new Decimal(0),
      totalVariance: new Decimal(0),
      overBudgetItemCount: 0,
    },
  );

  const warnings: string[] = [];

  for (const item of items) {
    if (item.aggregate.poCount === 0) {
      warnings.push(`Item ${item.itemCode} belum memiliki PO.`);
    }

    if (item.aggregate.isOverBudget) {
      warnings.push(`Item ${item.itemCode} melebihi anggaran PB.`);
    }
  }

  return {
    projectId,
    items,
    totals: {
      budgetItemCount: totals.budgetItemCount,
      poCount: totals.poCount,
      totalPbBudgetValue: decimalToMoneyString(totals.totalPbBudgetValue),
      totalPoValue: decimalToMoneyString(totals.totalPoValue),
      totalActualPoValue: decimalToMoneyString(totals.totalActualPoValue),
      totalForecastPoValue: decimalToMoneyString(totals.totalForecastPoValue),
      totalVariance: decimalToMoneyString(totals.totalVariance),
      overBudgetItemCount: totals.overBudgetItemCount,
    },
    warnings,
  };
}

export async function createBudgetItem(
  userId: string,
  projectId: string,
  input: BudgetItemCreateInput,
): Promise<ProcurementBudgetItemDTO> {
  const access = await authorizeProjectAccess(
    userId,
    projectId,
    ["ADMIN", "PURCHASING"],
    {
      mode: "write",
    },
  );
  const parsed = budgetItemCreateSchema.parse(input);

  assertFieldPermissions(
    access.effectiveRole,
    "MaterialBudgetItem",
    pickDefined(parsed),
    "CREATE",
  );

  const division = await db.division.findFirst({
    where: { id: parsed.divisionId, projectId },
  });

  if (!division) {
    throw new NotFoundError("Divisi tidak ditemukan pada proyek ini.");
  }

  const duplicate = await db.materialBudgetItem.findFirst({
    where: { projectId, itemCode: parsed.itemCode },
  });

  if (duplicate) {
    throw new ConflictError(
      `Kode item "${parsed.itemCode}" sudah digunakan pada proyek ini.`,
    );
  }

  const created = await withTransaction(async (tx) => {
    const item = await tx.materialBudgetItem.create({
      data: {
        projectId,
        divisionId: parsed.divisionId,
        itemCode: parsed.itemCode,
        description: parsed.description,
        specification: parsed.specification ?? null,
        pbBudgetValue: parsed.pbBudgetValue,
        pnValue: parsed.pnValue ?? null,
        sortOrder: parsed.sortOrder ?? 0,
      },
    });

    await logActivity(
      {
        userId,
        action: "CREATE",
        entityName: "MaterialBudgetItem",
        entityId: item.id,
        newValue: {
          projectId,
          divisionId: item.divisionId,
          itemCode: item.itemCode,
          description: item.description,
          pbBudgetValue: decimalToString(item.pbBudgetValue),
        },
      },
      tx,
    );

    return item;
  });

  const budget = await db.materialBudgetItem.findUnique({
    where: { id: created.id },
    include: {
      division: true,
      purchaseOrders: { include: { cashOutSchedules: true, paymentTerms: true } },
    },
  });

  if (!budget) {
    throw new NotFoundError("Item anggaran gagal dimuat setelah dibuat.");
  }

  return {
    id: budget.id,
    divisionId: budget.divisionId,
    divisionCode: budget.division.code,
    divisionName: budget.division.name,
    itemCode: budget.itemCode,
    description: budget.description,
    specification: budget.specification,
    pbBudgetValue: decimalToMoneyString(budget.pbBudgetValue),
    pnValue:
      budget.pnValue === null ? null : decimalToMoneyString(budget.pnValue),
    sortOrder: budget.sortOrder,
    purchaseOrders: [],
    aggregate: budgetItemAggregate(budget),
  };
}

export async function updateBudgetItem(
  userId: string,
  projectId: string,
  budgetItemId: string,
  input: BudgetItemUpdateInput,
): Promise<ProcurementBudgetItemDTO> {
  const access = await authorizeProjectAccess(
    userId,
    projectId,
    ["ADMIN", "PURCHASING"],
    {
      mode: "write",
    },
  );
  const parsed = budgetItemUpdateSchema.parse(input);

  assertFieldPermissions(
    access.effectiveRole,
    "MaterialBudgetItem",
    pickDefined(parsed),
    "UPDATE",
  );

  const existing = await db.materialBudgetItem.findFirst({
    where: { id: budgetItemId, projectId },
  });

  if (!existing) {
    throw new NotFoundError("Item anggaran tidak ditemukan pada proyek ini.");
  }

  if (parsed.divisionId !== undefined) {
    const division = await db.division.findFirst({
      where: { id: parsed.divisionId, projectId },
    });

    if (!division) {
      throw new NotFoundError("Divisi tidak ditemukan pada proyek ini.");
    }
  }

  if (parsed.itemCode !== undefined && parsed.itemCode !== existing.itemCode) {
    const duplicate = await db.materialBudgetItem.findFirst({
      where: {
        projectId,
        itemCode: parsed.itemCode,
        NOT: { id: budgetItemId },
      },
    });

    if (duplicate) {
      throw new ConflictError(
        `Kode item "${parsed.itemCode}" sudah digunakan pada proyek ini.`,
      );
    }
  }

  await withTransaction(async (tx) => {
    const updated = await tx.materialBudgetItem.update({
      where: { id: budgetItemId },
      data: {
        ...(parsed.divisionId === undefined
          ? {}
          : { divisionId: parsed.divisionId }),
        ...(parsed.itemCode === undefined ? {} : { itemCode: parsed.itemCode }),
        ...(parsed.description === undefined
          ? {}
          : { description: parsed.description }),
        ...(parsed.specification === undefined
          ? {}
          : { specification: parsed.specification }),
        ...(parsed.pbBudgetValue === undefined
          ? {}
          : { pbBudgetValue: parsed.pbBudgetValue }),
        ...(parsed.pnValue === undefined ? {} : { pnValue: parsed.pnValue }),
        ...(parsed.sortOrder === undefined
          ? {}
          : { sortOrder: parsed.sortOrder }),
      },
    });

    await logActivity(
      {
        userId,
        action: "UPDATE",
        entityName: "MaterialBudgetItem",
        entityId: budgetItemId,
        oldValue: {
          itemCode: existing.itemCode,
          description: existing.description,
          specification: existing.specification,
          pbBudgetValue: decimalToString(existing.pbBudgetValue),
          pnValue:
            existing.pnValue === null
              ? null
              : decimalToString(existing.pnValue),
        },
        newValue: {
          itemCode: updated.itemCode,
          description: updated.description,
          specification: updated.specification,
          pbBudgetValue: decimalToString(updated.pbBudgetValue),
          pnValue:
            updated.pnValue === null ? null : decimalToString(updated.pnValue),
        },
      },
      tx,
    );
  });

  const budget = await db.materialBudgetItem.findUnique({
    where: { id: budgetItemId },
    include: {
      division: true,
      purchaseOrders: { include: { cashOutSchedules: true, paymentTerms: true } },
    },
  });

  if (!budget) {
    throw new NotFoundError(
      "Item anggaran tidak ditemukan setelah diperbarui.",
    );
  }

  return {
    id: budget.id,
    divisionId: budget.divisionId,
    divisionCode: budget.division.code,
    divisionName: budget.division.name,
    itemCode: budget.itemCode,
    description: budget.description,
    specification: budget.specification,
    pbBudgetValue: decimalToMoneyString(budget.pbBudgetValue),
    pnValue:
      budget.pnValue === null ? null : decimalToMoneyString(budget.pnValue),
    sortOrder: budget.sortOrder,
    purchaseOrders: budget.purchaseOrders.map((po) =>
      buildPurchaseOrderDto(po, budget),
    ),
    aggregate: budgetItemAggregate(budget),
  };
}

export async function deleteBudgetItem(
  userId: string,
  projectId: string,
  budgetItemId: string,
  input: unknown = {},
): Promise<void> {
  const access = await authorizeProjectAccess(
    userId,
    projectId,
    ["ADMIN", "PURCHASING"],
    {
      mode: "write",
    },
  );
  const parsed = deleteBudgetItemSchema.parse(input);

  assertFieldPermissions(
    access.effectiveRole,
    "MaterialBudgetItem",
    {},
    "DELETE",
  );

  const existing = await db.materialBudgetItem.findFirst({
    where: { id: budgetItemId, projectId },
    include: {
      purchaseOrders: { include: { cashOutSchedules: true, paymentTerms: true } },
    },
  });

  if (!existing) {
    throw new NotFoundError("Item anggaran tidak ditemukan pada proyek ini.");
  }

  const purchaseOrderCount = existing.purchaseOrders.length;

  if (purchaseOrderCount > 0 && parsed.cascade !== true) {
    throw new ConflictError(
      `Item anggaran masih memiliki ${purchaseOrderCount} PO. Kirim cascade=true untuk menghapus beserta PO dan jadwalnya.`,
      { purchaseOrderCount },
    );
  }

  const closedPeriodKeys = await getClosedPeriodKeys(projectId);
  const hasLockedSchedule = existing.purchaseOrders.some((order) =>
    order.cashOutSchedules.some((schedule) =>
      isScheduleLocked(schedule, closedPeriodKeys),
    ),
  );

  if (hasLockedSchedule) {
    throw new ConflictError(LOCKED_PERIOD_MESSAGE, { budgetItemId });
  }

  await withTransaction(async (tx) => {
    await tx.materialBudgetItem.delete({ where: { id: budgetItemId } });

    await logActivity(
      {
        userId,
        action: "DELETE",
        entityName: "MaterialBudgetItem",
        entityId: budgetItemId,
        oldValue: {
          projectId,
          itemCode: existing.itemCode,
          description: existing.description,
          pbBudgetValue: decimalToString(existing.pbBudgetValue),
          purchaseOrderCount,
        },
      },
      tx,
    );
  });
}

/**
 * Regenerasi ulang milestone + jadwal cash out seluruh PO proyek
 * (dipakai setelah konfigurasi lead-time berubah).
 */
export async function regenerateProjectCashOut(
  userId: string,
  projectId: string,
): Promise<{
  processed: number;
  updated: number;
  held: number;
  totalVariance: string;
  warnings: string[];
}> {
  const access = await authorizeProjectAccess(
    userId,
    projectId,
    ["ADMIN", "PURCHASING"],
    {
      mode: "write",
    },
  );

  const orders = await db.purchaseOrderItem.findMany({
    where: { budgetItem: { projectId } },
    include: { cashOutSchedules: true, paymentTerms: true, budgetItem: true },
    orderBy: { createdAt: "asc" },
  });

  const warnings: string[] = [];
  let updated = 0;
  let held = 0;

  await withTransaction(async (tx) => {
    const closedPeriodKeys = await getClosedPeriodKeys(projectId, tx);

    for (const order of orders) {
      // PO induk dengan sisa nilai 0 (seluruhnya sudah dipecah) tidak punya cash out.
      if (new Decimal(order.poValue.toString()).isZero()) {
        if (order.cashOutSchedules.length > 0) {
          await tx.cashOutSchedule.deleteMany({
            where: { purchaseOrderItemId: order.id },
          });
        }
        continue;
      }

      const plan = buildDistributionPlan({
        poValue: order.poValue.toString(),
        dpPercentage: order.dpPercentage.toString(),
        productionLeadDays: order.productionLeadDays,
        settlementTermDays: order.settlementTermDays,
        mosTargetDate: order.mosTargetDate,
        leadTimes: resolveLeadTimes(access.project),
      });

      // PO bertermin fleksibel: jadwal legacy dibekukan; hanya milestone diperbarui.
      const hasPaymentTerms = order.paymentTerms.length > 0;

      if (hasPaymentTerms) {
        await tx.purchaseOrderItem.update({
          where: { id: order.id },
          data: {
            maxApprovalDate: milestoneToDatabaseDate(plan.milestones.maxApprovalDate),
            maxPoDate: milestoneToDatabaseDate(plan.milestones.maxPoDate),
            dpDueDate: milestoneToDatabaseDate(plan.milestones.dpDueDate),
            giroDate: milestoneToDatabaseDate(plan.milestones.giroDate),
            settlementDueDate: milestoneToDatabaseDate(
              plan.milestones.settlementDueDate,
            ),
          },
        });
        continue;
      }

      assertPaidSchedulesPreserved(
        plan,
        order.cashOutSchedules,
        closedPeriodKeys,
      );
      await replaceSchedules(tx, order.id, plan, order.cashOutSchedules);

      await tx.purchaseOrderItem.update({
        where: { id: order.id },
        data: {
          maxApprovalDate: milestoneToDatabaseDate(
            plan.milestones.maxApprovalDate,
          ),
          maxPoDate: milestoneToDatabaseDate(plan.milestones.maxPoDate),
          dpDueDate: milestoneToDatabaseDate(plan.milestones.dpDueDate),
          giroDate: milestoneToDatabaseDate(plan.milestones.giroDate),
          settlementDueDate: milestoneToDatabaseDate(
            plan.milestones.settlementDueDate,
          ),
        },
      });

      await logActivity(
        {
          userId,
          action: "UPDATE",
          entityName: "PurchaseOrderItem",
          entityId: order.id,
          oldValue: {
            schedules: order.cashOutSchedules.map((schedule) => ({
              paymentType: schedule.paymentType,
              amount: decimalToString(schedule.amount),
              periodYear: schedule.periodYear,
              periodMonth: schedule.periodMonth,
            })),
          },
          newValue: {
            reason: "REGENERASI_LEAD_TIME",
            schedules: plan.rows.map((row) => ({
              paymentType: row.paymentType,
              amount: row.amount.toFixed(2),
              periodYear: row.periodYear,
              periodMonth: row.periodMonth,
            })),
          },
        },
        tx,
      );

      updated += 1;

      if (plan.held) {
        held += 1;
        warnings.push(
          `PO ${order.poNumber ?? order.id} ditahan karena MOS belum diisi.`,
        );
      }
    }
  });

  const refreshed = await db.purchaseOrderItem.findMany({
    where: { budgetItem: { projectId } },
    include: { cashOutSchedules: true, paymentTerms: true },
  });

  const totalVariance = refreshed.reduce((total, order) => {
    // PO bertermin: rekonsiliasi memakai nominal termin (sumber proyeksi kas keluar).
    if (order.paymentTerms.length > 0) {
      return total.plus(
        reconcileCashOut({
          poValue: order.poValue.toString(),
          schedules: order.paymentTerms.map((term) => ({
            amount: term.amount.toString(),
          })),
        }).variance,
      );
    }

    // PO yang jadwalnya ditahan (MOS belum diisi) tidak dihitung sebagai
    // selisih rekonsiliasi; statusnya dilaporkan lewat `held`.
    if (order.mosTargetDate === null || order.cashOutSchedules.length === 0) {
      return total;
    }

    return total.plus(
      reconcileCashOut({
        poValue: order.poValue.toString(),
        schedules: order.cashOutSchedules.map((schedule) => ({
          amount: schedule.amount.toString(),
        })),
      }).variance,
    );
  }, new Decimal(0));

  return {
    processed: orders.length,
    updated,
    held,
    totalVariance: decimalToMoneyString(totalVariance),
    warnings,
  };
}
