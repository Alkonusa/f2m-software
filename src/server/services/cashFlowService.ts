import Decimal from "decimal.js";
import { getMonth, getYear } from "date-fns";

import { db, withTransaction } from "../db";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../errors";
import {
  assertFieldPermissions,
  authorizeGlobalAccess,
  authorizeProjectAccess,
  logActivity,
} from "../rbac";
import {
  asJsonValue,
  decimalToMoneyString,
  decimalToPercentString,
  decimalToString,
} from "../serializers";
import {
  approveProgressSchema,
  createSnapshotSchema,
  reopenPeriodSchema,
  saveProgressPlansSchema,
  setCashOutPaidSchema,
  type ApproveProgressInput,
  type CreateSnapshotInput,
  type ReopenPeriodInput,
  type SaveProgressPlansInput,
  type SetCashOutPaidInput,
} from "../validation";
import {
  aggregateBudgetVsPo,
  calculateLiquidityMatrix,
  calculatePortfolioCashIn,
  calculateProgressDeltas,
  reconcileCashOutBatch,
  splitPurchaseOrder,
  toCashInPeriodAmounts,
  sumMoney,
  type ContractCashInConfig,
  type Period,
} from "../../core/engine";
import { formatDatabaseDate } from "../validation/dates";
import {
  APPROVED_PROGRESS_MESSAGE,
  CLOSED_PROGRESS_MESSAGE,
  getClosedPeriodKeys,
  isPeriodClosed,
  isScheduleLocked,
  LOCKED_PERIOD_MESSAGE,
  periodLockKey,
} from "./periodLock";

export interface CashFlowMonthDTO {
  periodYear: number;
  periodMonth: number;
  openingBalance: string;
  totalCashIn: string;
  totalCashOut: string;
  nettCashFlow: string;
  cumulativeCashBalance: string;
  hasNegativeNett: boolean;
  isCumulativeDeficit: boolean;
}

export interface CashFlowContractMonthDTO {
  periodYear: number;
  periodMonth: number;
  cumulativeProgress: string | null;
  /** Realisasi progres yang sudah divalidasi & dikunci Keuangan. */
  isApproved: boolean;
  approvedAt: string | null;
  approvedById: string | null;
  approvedByName: string | null;
  deltaProgress: string;
  dpInitialAmount: string;
  grossProgressAmount: string;
  dpRecoveryAmount: string;
  retentionAmount: string;
  netProgressAmount: string;
  totalCashIn: string;
}

export interface CashFlowContractDTO {
  contractId: string;
  contractName: string;
  contractType: string;
  contractValue: string;
  dpPercentage: string;
  retentionPercentage: string;
  dpInitialTotal: string;
  dpPaymentPeriod: Period | null;
  totalCashIn: string;
  totalGrossProgress: string;
  totalDpRecovery: string;
  totalRetention: string;
  totalNetProgress: string;
  totalDpInitialScheduled: string;
  pendingDpInitial: string;
  monthCount: number;
  months: CashFlowContractMonthDTO[];
}

export interface CashFlowItemPeriodDTO {
  scheduleId: string;
  paymentType: string;
  dueDate: string | null;
  periodYear: number;
  periodMonth: number;
  amount: string;
  isPaid: boolean;
  paidAt: string | null;
  /** True bila termin sudah lunas di periode yang ditutup (Snapshot). */
  isLocked: boolean;
  /** True bila periode jadwal berada pada bulan yang berstatus tertutup. */
  isClosedPeriod: boolean;
}

export interface CashFlowItemDTO {
  purchaseOrderItemId: string;
  budgetItemId: string;
  divisionCode: string;
  divisionName: string;
  itemCode: string;
  description: string;
  poNumber: string | null;
  isForecast: boolean;
  poValue: string;
  dpAmount: string;
  settlementAmount: string;
  mosTargetDate: string | null;
  periods: CashFlowItemPeriodDTO[];
}

export interface CashFlowReconciliationDTO {
  isBalanced: boolean;
  totalPoValue: string;
  totalDistributed: string;
  totalVariance: string;
  unbalancedCount: number;
  items: Array<{
    purchaseOrderItemId: string;
    poNumber: string | null;
    poValue: string;
    distributedTotal: string;
    variance: string;
    isBalanced: boolean;
    scheduleCount: number;
  }>;
}

export interface CashFlowDTO {
  project: {
    id: string;
    code: string;
    name: string;
    status: string;
    cashFlowStartYear: number;
    cashFlowStartMonth: number;
    cashFlowEndYear: number;
    cashFlowEndMonth: number;
    leadTime: {
      approvalLeadDays: number;
      poLeadDays: number;
      dpLeadDays: number;
      giroLeadDays: number;
    };
  };
  openingBalance: string;
  months: CashFlowMonthDTO[];
  totals: {
    totalCashIn: string;
    totalCashOut: string;
    totalNettCashFlow: string;
    closingCashBalance: string;
  };
  contracts: CashFlowContractDTO[];
  items: CashFlowItemDTO[];
  procurement: {
    budgetItemCount: number;
    poCount: number;
    actualPoCount: number;
    forecastPoCount: number;
    totalPbBudgetValue: string;
    totalPoValue: string;
    totalActualPoValue: string;
    totalForecastPoValue: string;
    totalVariance: string;
    overBudgetItemCount: number;
  };
  reconciliation: CashFlowReconciliationDTO;
  progress: {
    isComplete: boolean;
    incompleteContracts: string[];
  };
  hasDeficitAlert: boolean;
  firstDeficitPeriod: Period | null;
  warnings: string[];
  /** Bulan yang sudah ditutup (Snapshot aktif) dan masih terkunci. */
  closedPeriods: Period[];
  generatedAt: string;
}

function resolvePeriodBoundaries(project: {
  cashFlowStartYear: number;
  cashFlowStartMonth: number;
  cashFlowEndYear: number;
  cashFlowEndMonth: number;
}): { start: Period; end: Period } {
  return {
    start: {
      periodYear: project.cashFlowStartYear,
      periodMonth: project.cashFlowStartMonth,
    },
    end: {
      periodYear: project.cashFlowEndYear,
      periodMonth: project.cashFlowEndMonth,
    },
  };
}

/**
 * Membangun matriks arus kas proyek dari data terkini (tanpa tabel cache).
 * Seluruh nominal dihitung oleh pure calculation engine.
 */
export async function computeProjectCashFlow(
  projectId: string,
  openingBalanceInput = "0",
): Promise<CashFlowDTO> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    include: {
      contracts: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        include: {
          progressPlans: {
            orderBy: [{ periodYear: "asc" }, { periodMonth: "asc" }],
            include: { approvedBy: { select: { id: true, name: true } } },
          },
        },
      },
    },
  });

  if (!project) {
    throw new NotFoundError("Proyek tidak ditemukan.");
  }

  const [budgets, closedPeriodKeys] = await Promise.all([
    db.materialBudgetItem.findMany({
      where: { projectId },
      orderBy: [
        { division: { sortOrder: "asc" } },
        { sortOrder: "asc" },
        { itemCode: "asc" },
      ],
      include: {
        division: true,
        purchaseOrders: { include: { cashOutSchedules: true } },
      },
    }),
    getClosedPeriodKeys(projectId),
  ]);

  const contractConfigs: ContractCashInConfig[] = project.contracts.map(
    (contract) => ({
      contractId: contract.id,
      contractName: contract.name,
      contractValue: contract.contractValue.toString(),
      dpPercentage: contract.dpPercentage.toString(),
      retentionPercentage: contract.retentionPercentage.toString(),
      dpPaymentPeriod:
        contract.dpPaymentYear !== null && contract.dpPaymentMonth !== null
          ? {
              periodYear: contract.dpPaymentYear,
              periodMonth: contract.dpPaymentMonth,
            }
          : null,
      progressPlans: contract.progressPlans.map((plan) => ({
        periodYear: plan.periodYear,
        periodMonth: plan.periodMonth,
        cumulativeProgress: plan.cumulativeProgress.toString(),
      })),
    }),
  );

  let cashInResult: ReturnType<typeof calculatePortfolioCashIn>;

  try {
    cashInResult = calculatePortfolioCashIn(contractConfigs);
  } catch (error) {
    if (error instanceof RangeError) {
      throw new ValidationError(
        `Data progres rencana tidak valid: ${error.message}`,
      );
    }

    throw error;
  }

  const cashOutEntries = budgets.flatMap((budget) =>
    budget.purchaseOrders.flatMap((order) =>
      order.cashOutSchedules.map((schedule) => ({
        periodYear: schedule.periodYear,
        periodMonth: schedule.periodMonth,
        amount: schedule.amount.toString(),
        purchaseOrderItemId: order.id,
      })),
    ),
  );

  const boundaries = resolvePeriodBoundaries(project);
  const boundaryRows = [
    { ...boundaries.start, amount: "0.00" },
    { ...boundaries.end, amount: "0.00" },
  ];

  const liquidity = calculateLiquidityMatrix({
    cashIn: [
      ...toCashInPeriodAmounts(cashInResult).map((row) => ({
        periodYear: row.periodYear,
        periodMonth: row.periodMonth,
        amount: row.amount.toFixed(2),
      })),
      ...boundaryRows,
    ],
    cashOut: [...cashOutEntries, ...boundaryRows],
    openingBalance: openingBalanceInput,
  });

  const reconciliationItems = budgets.flatMap((budget) =>
    budget.purchaseOrders.map((order) => ({
      purchaseOrderItemId: order.id,
      poNumber: order.poNumber,
      poValue: order.poValue.toString(),
      schedules: order.cashOutSchedules.map((schedule) => ({
        amount: schedule.amount.toString(),
      })),
    })),
  );

  const reconciliationBatch = reconcileCashOutBatch(
    reconciliationItems.map((item) => ({
      purchaseOrderItemId: item.purchaseOrderItemId,
      poValue: item.poValue,
      schedules: item.schedules,
    })),
  );

  const procurement = budgets.reduce(
    (accumulator, budget) => {
      const aggregate = aggregateBudgetVsPo({
        pbBudgetValue: budget.pbBudgetValue.toString(),
        purchaseOrders: budget.purchaseOrders.map((order) => ({
          poValue: order.poValue.toString(),
          isForecast: order.isForecast,
          dpPercentage: order.dpPercentage.toString(),
        })),
      });

      return {
        budgetItemCount: accumulator.budgetItemCount + 1,
        poCount: accumulator.poCount + aggregate.poCount,
        actualPoCount: accumulator.actualPoCount + aggregate.actualPoCount,
        forecastPoCount:
          accumulator.forecastPoCount + aggregate.forecastPoCount,
        totalPbBudgetValue: accumulator.totalPbBudgetValue.plus(
          aggregate.pbBudgetValue,
        ),
        totalPoValue: accumulator.totalPoValue.plus(aggregate.totalPoValue),
        totalActualPoValue: accumulator.totalActualPoValue.plus(
          aggregate.actualPoValue,
        ),
        totalForecastPoValue: accumulator.totalForecastPoValue.plus(
          aggregate.forecastPoValue,
        ),
        totalVariance: accumulator.totalVariance.plus(aggregate.variance),
        overBudgetItemCount:
          accumulator.overBudgetItemCount + (aggregate.isOverBudget ? 1 : 0),
      };
    },
    {
      budgetItemCount: 0,
      poCount: 0,
      actualPoCount: 0,
      forecastPoCount: 0,
      totalPbBudgetValue: new Decimal(0),
      totalPoValue: new Decimal(0),
      totalActualPoValue: new Decimal(0),
      totalForecastPoValue: new Decimal(0),
      totalVariance: new Decimal(0),
      overBudgetItemCount: 0,
    },
  );

  const warnings: string[] = [];

  if (reconciliationBatch.unbalancedCount > 0) {
    warnings.push(
      `${reconciliationBatch.unbalancedCount} item PO belum seimbang (CQ ≠ 0).`,
    );
  }

  const ordersWithoutMos = budgets.flatMap((budget) =>
    budget.purchaseOrders.filter((order) => order.mosTargetDate === null),
  );

  if (ordersWithoutMos.length > 0) {
    warnings.push(
      `${ordersWithoutMos.length} item PO belum memiliki tanggal MOS sehingga jadwal pembayarannya ditahan.`,
    );
  }

  const incompleteContracts = cashInResult.contracts
    .filter((contract) => {
      const total = contract.months.reduce(
        (max, month) =>
          month.cumulativeProgress !== null && month.cumulativeProgress.gt(max)
            ? month.cumulativeProgress
            : max,
        new Decimal(0),
      );

      return total.lt(100);
    })
    .map((contract) => contract.contractName ?? contract.contractId);

  if (incompleteContracts.length > 0) {
    warnings.push(
      `Progres rencana belum mencapai 100%: ${incompleteContracts.join(", ")}.`,
    );
  }

  if (liquidity.hasDeficitAlert) {
    warnings.push(
      "Terdapat bulan dengan saldo kas kumulatif negatif (potensi defisit).",
    );
  }

  if (liquidity.months.length === 0) {
    warnings.push(
      "Belum ada data progres maupun pengadaan untuk membentuk matriks arus kas.",
    );
  }

  return {
    project: {
      id: project.id,
      code: project.code,
      name: project.name,
      status: project.status,
      cashFlowStartYear: project.cashFlowStartYear,
      cashFlowStartMonth: project.cashFlowStartMonth,
      cashFlowEndYear: project.cashFlowEndYear,
      cashFlowEndMonth: project.cashFlowEndMonth,
      leadTime: {
        approvalLeadDays: project.approvalLeadDays,
        poLeadDays: project.poLeadDays,
        dpLeadDays: project.dpLeadDays,
        giroLeadDays: project.giroLeadDays,
      },
    },
    openingBalance: decimalToMoneyString(liquidity.openingBalance),
    months: liquidity.months.map((month) => ({
      periodYear: month.periodYear,
      periodMonth: month.periodMonth,
      openingBalance: decimalToMoneyString(month.openingBalance),
      totalCashIn: decimalToMoneyString(month.totalCashIn),
      totalCashOut: decimalToMoneyString(month.totalCashOut),
      nettCashFlow: decimalToMoneyString(month.nettCashFlow),
      cumulativeCashBalance: decimalToMoneyString(month.cumulativeCashBalance),
      hasNegativeNett: month.hasNegativeNett,
      isCumulativeDeficit: month.isCumulativeDeficit,
    })),
    totals: {
      totalCashIn: decimalToMoneyString(liquidity.totalCashIn),
      totalCashOut: decimalToMoneyString(liquidity.totalCashOut),
      totalNettCashFlow: decimalToMoneyString(liquidity.totalNettCashFlow),
      closingCashBalance: decimalToMoneyString(liquidity.closingCashBalance),
    },
    contracts: cashInResult.contracts.map((contract) => {
      const source = project.contracts.find(
        (item) => item.id === contract.contractId,
      );

      return {
        contractId: contract.contractId,
        contractName: contract.contractName ?? "",
        contractType: source?.type ?? "UTAMA",
        contractValue: decimalToMoneyString(contract.contractValue),
        dpPercentage: decimalToMoneyString(contract.dpPercentage),
        retentionPercentage: decimalToMoneyString(contract.retentionPercentage),
        dpInitialTotal: decimalToMoneyString(contract.dpInitialTotal),
        totalCashIn: decimalToMoneyString(contract.totalCashIn),
        totalGrossProgress: decimalToMoneyString(contract.totalGrossProgress),
        totalDpRecovery: decimalToMoneyString(contract.totalDpRecovery),
        totalRetention: decimalToMoneyString(contract.totalRetention),
        totalNetProgress: decimalToMoneyString(contract.totalNetProgress),
        totalDpInitialScheduled: decimalToMoneyString(
          contract.totalDpInitialScheduled,
        ),
        pendingDpInitial: decimalToMoneyString(contract.pendingDpInitial),
        monthCount: contract.months.length,
        dpPaymentPeriod:
          source !== undefined &&
          source.dpPaymentYear !== null &&
          source.dpPaymentMonth !== null
            ? {
                periodYear: source.dpPaymentYear,
                periodMonth: source.dpPaymentMonth,
              }
            : null,
        months: contract.months.map((month) => {
          const plan = source?.progressPlans.find(
            (candidate) =>
              candidate.periodYear === month.periodYear &&
              candidate.periodMonth === month.periodMonth,
          );

          return {
            periodYear: month.periodYear,
            periodMonth: month.periodMonth,
            cumulativeProgress:
              month.cumulativeProgress === null
                ? null
                : decimalToPercentString(month.cumulativeProgress),
            isApproved: plan?.isApproved === true,
            approvedAt: plan?.approvedAt?.toISOString() ?? null,
            approvedById: plan?.approvedById ?? null,
            approvedByName: plan?.approvedBy?.name ?? null,
            deltaProgress: decimalToPercentString(month.deltaProgress),
            dpInitialAmount: decimalToMoneyString(month.dpInitialAmount),
            grossProgressAmount: decimalToMoneyString(month.grossProgressAmount),
            dpRecoveryAmount: decimalToMoneyString(month.dpRecoveryAmount),
            retentionAmount: decimalToMoneyString(month.retentionAmount),
            netProgressAmount: decimalToMoneyString(month.netProgressAmount),
            totalCashIn: decimalToMoneyString(month.totalCashIn),
          };
        }),
      };
    }),
    items: budgets.flatMap((budget) =>
      budget.purchaseOrders.map((order) => {
        const split = splitPurchaseOrder({
          poValue: order.poValue.toString(),
          dpPercentage: order.dpPercentage.toString(),
        });

        return {
          purchaseOrderItemId: order.id,
          budgetItemId: budget.id,
          divisionCode: budget.division.code,
          divisionName: budget.division.name,
          itemCode: budget.itemCode,
          description: budget.description,
          poNumber: order.poNumber,
          isForecast: order.isForecast,
          poValue: decimalToMoneyString(order.poValue),
          dpAmount: decimalToMoneyString(split.dpAmount),
          settlementAmount: decimalToMoneyString(split.settlementAmount),
          mosTargetDate: formatDatabaseDate(order.mosTargetDate),
          periods: [...order.cashOutSchedules]
            .sort(
              (left, right) =>
                left.periodYear * 12 +
                left.periodMonth -
                (right.periodYear * 12 + right.periodMonth),
            )
            .map((schedule) => ({
              scheduleId: schedule.id,
              paymentType: schedule.paymentType,
              dueDate: formatDatabaseDate(schedule.dueDate),
              periodYear: schedule.periodYear,
              periodMonth: schedule.periodMonth,
              amount: decimalToMoneyString(schedule.amount),
              isPaid: schedule.isPaid,
              paidAt:
                schedule.paidAt === null ? null : schedule.paidAt.toISOString(),
              isLocked: isScheduleLocked(schedule, closedPeriodKeys),
              isClosedPeriod: isPeriodClosed(
                schedule.periodYear,
                schedule.periodMonth,
                closedPeriodKeys,
              ),
            })),
        };
      }),
    ),
    procurement: {
      budgetItemCount: procurement.budgetItemCount,
      poCount: procurement.poCount,
      actualPoCount: procurement.actualPoCount,
      forecastPoCount: procurement.forecastPoCount,
      totalPbBudgetValue: decimalToMoneyString(procurement.totalPbBudgetValue),
      totalPoValue: decimalToMoneyString(procurement.totalPoValue),
      totalActualPoValue: decimalToMoneyString(procurement.totalActualPoValue),
      totalForecastPoValue: decimalToMoneyString(
        procurement.totalForecastPoValue,
      ),
      totalVariance: decimalToMoneyString(procurement.totalVariance),
      overBudgetItemCount: procurement.overBudgetItemCount,
    },
    reconciliation: {
      isBalanced: reconciliationBatch.isBalanced,
      totalPoValue: decimalToMoneyString(reconciliationBatch.totalPoValue),
      totalDistributed: decimalToMoneyString(
        reconciliationBatch.totalDistributed,
      ),
      totalVariance: decimalToMoneyString(reconciliationBatch.totalVariance),
      unbalancedCount: reconciliationBatch.unbalancedCount,
      items: reconciliationBatch.items.map((item) => {
        const source = reconciliationItems.find(
          (candidate) =>
            candidate.purchaseOrderItemId === item.purchaseOrderItemId,
        );

        return {
          purchaseOrderItemId: item.purchaseOrderItemId ?? "",
          poNumber: source?.poNumber ?? null,
          poValue: decimalToMoneyString(item.poValue),
          distributedTotal: decimalToMoneyString(item.distributedTotal),
          variance: decimalToMoneyString(item.variance),
          isBalanced: item.isBalanced,
          scheduleCount: item.scheduleCount,
        };
      }),
    },
    progress: {
      isComplete: incompleteContracts.length === 0,
      incompleteContracts,
    },
    hasDeficitAlert: liquidity.hasDeficitAlert,
    firstDeficitPeriod: liquidity.firstDeficitPeriod,
    warnings,
    closedPeriods: [...closedPeriodKeys]
      .map((key) => {
        const [year, month] = key.split("-");
        return { periodYear: Number(year), periodMonth: Number(month) };
      })
      .sort(
        (left, right) =>
          left.periodYear * 12 +
          left.periodMonth -
          (right.periodYear * 12 + right.periodMonth),
      ),
    generatedAt: new Date().toISOString(),
  };
}

/** Matriks arus kas proyek (read-only, dihitung on-the-fly). */
export async function getProjectCashFlow(
  userId: string,
  projectId: string,
  openingBalance = "0",
): Promise<CashFlowDTO> {
  await authorizeProjectAccess(userId, projectId, undefined, { mode: "read" });

  return computeProjectCashFlow(projectId, openingBalance);
}

function assertPeriodWithinProject(
  project: {
    cashFlowStartYear: number;
    cashFlowStartMonth: number;
    cashFlowEndYear: number;
    cashFlowEndMonth: number;
  },
  plan: { periodYear: number; periodMonth: number },
): void {
  const startIndex =
    project.cashFlowStartYear * 12 + project.cashFlowStartMonth;
  const endIndex = project.cashFlowEndYear * 12 + project.cashFlowEndMonth;
  const index = plan.periodYear * 12 + plan.periodMonth;

  if (index < startIndex || index > endIndex) {
    throw new ValidationError(
      `Periode ${plan.periodYear}-${String(plan.periodMonth).padStart(2, "0")} berada di luar rentang cash flow proyek (${project.cashFlowStartYear}-${String(project.cashFlowStartMonth).padStart(2, "0")} s.d. ${project.cashFlowEndYear}-${String(project.cashFlowEndMonth).padStart(2, "0")}).`,
    );
  }
}

export interface SaveProgressPlansResult {
  contractId: string;
  savedCount: number;
  deletedCount: number;
  firstPeriod: Period;
  lastPeriod: Period;
  finalCumulativeProgress: string;
}

/** Menyimpan rencana progres kumulatif bulanan dan memvalidasi monotonisitas. */
export async function saveMonthlyProgressPlans(
  userId: string,
  projectId: string,
  input: SaveProgressPlansInput,
): Promise<SaveProgressPlansResult> {
  const access = await authorizeProjectAccess(
    userId,
    projectId,
    ["ADMIN", "KEUANGAN"],
    {
      mode: "write",
    },
  );
  const parsed = saveProgressPlansSchema.parse(input);

  const contract = await db.contract.findFirst({
    where: { id: parsed.contractId, projectId },
  });

  if (!contract) {
    throw new NotFoundError("Kontrak tidak ditemukan pada proyek ini.");
  }

  for (const plan of parsed.plans) {
    assertFieldPermissions(
      access.effectiveRole,
      "MonthlyProgressPlan",
      {
        periodYear: plan.periodYear,
        periodMonth: plan.periodMonth,
        cumulativeProgress: plan.cumulativeProgress,
      },
      "UPDATE",
    );
    assertPeriodWithinProject(access.project, plan);
  }

  const existingPlans = await db.monthlyProgressPlan.findMany({
    where: { contractId: parsed.contractId },
    orderBy: [{ periodYear: "asc" }, { periodMonth: "asc" }],
  });

  const payloadKeys = new Set(
    parsed.plans.map(
      (plan) =>
        `${plan.periodYear}-${String(plan.periodMonth).padStart(2, "0")}`,
    ),
  );

  const payloadByKey = new Map(
    parsed.plans.map((plan) => [
      `${plan.periodYear}-${String(plan.periodMonth).padStart(2, "0")}`,
      plan,
    ]),
  );

  const closedPeriodKeys = await getClosedPeriodKeys(projectId);
  const existingByKey = new Map(
    existingPlans.map((plan) => [
      `${plan.periodYear}-${String(plan.periodMonth).padStart(2, "0")}`,
      plan,
    ]),
  );

  // Governance: bulan yang sudah di-approve Keuangan atau berada di periode
  // tertutup (Snapshot) bersifat immutable. Hanya nilai yang persis sama
  // (tidak berubah) yang boleh ikut dikirim ulang oleh form.
  for (const existing of existingPlans) {
    const key = `${existing.periodYear}-${String(existing.periodMonth).padStart(2, "0")}`;
    const incoming = payloadByKey.get(key);
    const unchanged =
      incoming !== undefined &&
      new Decimal(incoming.cumulativeProgress).eq(existing.cumulativeProgress);

    if (existing.isApproved && !unchanged) {
      throw new ConflictError(APPROVED_PROGRESS_MESSAGE, {
        contractId: parsed.contractId,
        periodYear: existing.periodYear,
        periodMonth: existing.periodMonth,
        isApproved: true,
      });
    }

    if (
      isPeriodClosed(
        existing.periodYear,
        existing.periodMonth,
        closedPeriodKeys,
      ) &&
      !unchanged
    ) {
      throw new ConflictError(CLOSED_PROGRESS_MESSAGE, {
        contractId: parsed.contractId,
        periodYear: existing.periodYear,
        periodMonth: existing.periodMonth,
        isClosedPeriod: true,
      });
    }
  }

  // Bulan baru yang belum punya baris progres tetap tidak boleh dibuat pada
  // periode yang sudah ditutup.
  for (const plan of parsed.plans) {
    if (
      isPeriodClosed(plan.periodYear, plan.periodMonth, closedPeriodKeys) &&
      !existingPlans.some(
        (existing) =>
          existing.periodYear === plan.periodYear &&
          existing.periodMonth === plan.periodMonth,
      )
    ) {
      throw new ConflictError(CLOSED_PROGRESS_MESSAGE, {
        contractId: parsed.contractId,
        periodYear: plan.periodYear,
        periodMonth: plan.periodMonth,
        isClosedPeriod: true,
      });
    }
  }

  const mergedPlans = new Map<
    string,
    { periodYear: number; periodMonth: number; cumulativeProgress: string }
  >();

  for (const existing of existingPlans) {
    const key = `${existing.periodYear}-${String(existing.periodMonth).padStart(2, "0")}`;

    if (parsed.replaceMissing === true && !payloadKeys.has(key)) {
      continue;
    }

    mergedPlans.set(key, {
      periodYear: existing.periodYear,
      periodMonth: existing.periodMonth,
      cumulativeProgress: existing.cumulativeProgress.toString(),
    });
  }

  for (const plan of parsed.plans) {
    mergedPlans.set(
      `${plan.periodYear}-${String(plan.periodMonth).padStart(2, "0")}`,
      {
        periodYear: plan.periodYear,
        periodMonth: plan.periodMonth,
        cumulativeProgress: plan.cumulativeProgress,
      },
    );
  }

  const mergedList = [...mergedPlans.values()];

  try {
    calculateProgressDeltas(mergedList);
  } catch (error) {
    if (error instanceof RangeError) {
      throw new ValidationError(
        `Rencana progres tidak valid: ${error.message}`,
      );
    }

    throw error;
  }

  const deletedCount = await withTransaction(async (tx) => {
    let removed = 0;

    if (parsed.replaceMissing === true) {
      const existingKeys = new Set(
        existingPlans.map(
          (plan) =>
            `${plan.periodYear}-${String(plan.periodMonth).padStart(2, "0")}`,
        ),
      );
      const toDelete = existingPlans.filter((plan) => {
        const key = `${plan.periodYear}-${String(plan.periodMonth).padStart(2, "0")}`;
        return existingKeys.has(key) && !payloadKeys.has(key);
      });

      if (toDelete.length > 0) {
        const result = await tx.monthlyProgressPlan.deleteMany({
          where: { id: { in: toDelete.map((plan) => plan.id) } },
        });
        removed = result.count;
      }
    }

    for (const plan of parsed.plans) {
      const existing = existingByKey.get(
        `${plan.periodYear}-${String(plan.periodMonth).padStart(2, "0")}`,
      );

      // Jangan menyentuh baris yang sudah terkunci (approved / periode ditutup)
      // dan nilainya tidak berubah.
      if (
        existing &&
        (existing.isApproved ||
          isPeriodClosed(
            existing.periodYear,
            existing.periodMonth,
            closedPeriodKeys,
          )) &&
        new Decimal(plan.cumulativeProgress).eq(existing.cumulativeProgress)
      ) {
        continue;
      }

      await tx.monthlyProgressPlan.upsert({
        where: {
          contractId_periodYear_periodMonth: {
            contractId: parsed.contractId,
            periodYear: plan.periodYear,
            periodMonth: plan.periodMonth,
          },
        },
        create: {
          contractId: parsed.contractId,
          periodYear: plan.periodYear,
          periodMonth: plan.periodMonth,
          cumulativeProgress: plan.cumulativeProgress,
        },
        update: { cumulativeProgress: plan.cumulativeProgress },
      });
    }

    await logActivity(
      {
        userId,
        action: "UPDATE",
        entityName: "MonthlyProgressPlan",
        entityId: parsed.contractId,
        oldValue: {
          plans: existingPlans.map((plan) => ({
            periodYear: plan.periodYear,
            periodMonth: plan.periodMonth,
            cumulativeProgress: decimalToString(plan.cumulativeProgress),
          })),
        },
        newValue: {
          plans: parsed.plans.map((plan) => ({
            periodYear: plan.periodYear,
            periodMonth: plan.periodMonth,
            cumulativeProgress: plan.cumulativeProgress,
          })),
          replaceMissing: parsed.replaceMissing === true,
          deletedCount: removed,
        },
      },
      tx,
    );

    return removed;
  });

  const sorted = [...parsed.plans].sort(
    (a, b) =>
      a.periodYear * 12 + a.periodMonth - (b.periodYear * 12 + b.periodMonth),
  );

  return {
    contractId: parsed.contractId,
    savedCount: parsed.plans.length,
    deletedCount,
    firstPeriod: {
      periodYear: sorted[0].periodYear,
      periodMonth: sorted[0].periodMonth,
    },
    lastPeriod: {
      periodYear: sorted[sorted.length - 1].periodYear,
      periodMonth: sorted[sorted.length - 1].periodMonth,
    },
    finalCumulativeProgress: sorted[sorted.length - 1].cumulativeProgress,
  };
}

export interface ApproveProgressResult {
  contractId: string;
  contractName: string;
  periodYear: number;
  periodMonth: number;
  cumulativeProgress: string;
  isApproved: true;
  approvedAt: string;
  approvedById: string;
  approvedByName: string;
  /** True bila bulan tersebut memang sudah di-approve sebelumnya (idempoten). */
  alreadyApproved: boolean;
}

/**
 * Approval realisasi progres kumulatif satu bulan oleh `KEUANGAN`/`ADMIN`.
 *
 * - Hanya boleh dijalankan role KEUANGAN/ADMIN (403 untuk role lain).
 * - Bulan wajib sudah memiliki nilai progres 0–100.
 * - Bersifat sekali jalan: approval berulang mengembalikan data yang sama
 *   tanpa mengubah jejak approval (`alreadyApproved = true`).
 * - Setiap approval pertama dicatat pada `ActivityLog`.
 */
export async function approveMonthlyProgress(
  userId: string,
  projectId: string,
  input: ApproveProgressInput,
): Promise<ApproveProgressResult> {
  const access = await authorizeProjectAccess(
    userId,
    projectId,
    ["ADMIN", "KEUANGAN"],
    { mode: "write" },
  );
  const parsed = approveProgressSchema.parse(input);

  const contract = await db.contract.findFirst({
    where: { id: parsed.contractId, projectId },
    select: { id: true, name: true },
  });

  if (!contract) {
    throw new NotFoundError("Kontrak tidak ditemukan pada proyek ini.");
  }

  const closedPeriodKeys = await getClosedPeriodKeys(projectId);

  if (
    isPeriodClosed(parsed.periodYear, parsed.periodMonth, closedPeriodKeys)
  ) {
    throw new ConflictError(CLOSED_PROGRESS_MESSAGE, {
      contractId: parsed.contractId,
      periodYear: parsed.periodYear,
      periodMonth: parsed.periodMonth,
      isClosedPeriod: true,
    });
  }

  const plan = await db.monthlyProgressPlan.findUnique({
    where: {
      contractId_periodYear_periodMonth: {
        contractId: parsed.contractId,
        periodYear: parsed.periodYear,
        periodMonth: parsed.periodMonth,
      },
    },
    include: { approvedBy: { select: { id: true, name: true } } },
  });

  const periodText = `${parsed.periodYear}-${String(parsed.periodMonth).padStart(2, "0")}`;

  if (!plan) {
    throw new ValidationError(
      `Progres bulan ${periodText} belum memiliki nilai. Isi rencana progres terlebih dahulu sebelum di-approve.`,
    );
  }

  if (plan.cumulativeProgress.lt(0) || plan.cumulativeProgress.gt(100)) {
    throw new ValidationError(
      `Progres bulan ${periodText} harus berada pada rentang 0–100%.`,
    );
  }

  if (plan.isApproved) {
    return {
      contractId: contract.id,
      contractName: contract.name,
      periodYear: plan.periodYear,
      periodMonth: plan.periodMonth,
      cumulativeProgress: decimalToPercentString(plan.cumulativeProgress),
      isApproved: true,
      approvedAt: (plan.approvedAt ?? plan.updatedAt).toISOString(),
      approvedById: plan.approvedById ?? access.user.id,
      approvedByName: plan.approvedBy?.name ?? access.user.name,
      alreadyApproved: true,
    };
  }

  const approvedAt = new Date();

  const updated = await withTransaction(async (tx) => {
    const result = await tx.monthlyProgressPlan.update({
      where: { id: plan.id },
      data: {
        isApproved: true,
        approvedAt,
        approvedById: access.user.id,
      },
      include: { approvedBy: { select: { id: true, name: true } } },
    });

    await logActivity(
      {
        userId,
        action: "UPDATE",
        entityName: "MonthlyProgressPlan",
        entityId: plan.id,
        oldValue: {
          contractId: contract.id,
          periodYear: plan.periodYear,
          periodMonth: plan.periodMonth,
          cumulativeProgress: decimalToString(plan.cumulativeProgress),
          isApproved: false,
        },
        newValue: {
          contractId: contract.id,
          periodYear: result.periodYear,
          periodMonth: result.periodMonth,
          cumulativeProgress: decimalToString(result.cumulativeProgress),
          isApproved: true,
          approvedAt: approvedAt.toISOString(),
          approvedById: access.user.id,
        },
      },
      tx,
    );

    return result;
  });

  return {
    contractId: contract.id,
    contractName: contract.name,
    periodYear: updated.periodYear,
    periodMonth: updated.periodMonth,
    cumulativeProgress: decimalToPercentString(updated.cumulativeProgress),
    isApproved: true,
    approvedAt: (updated.approvedAt ?? approvedAt).toISOString(),
    approvedById: updated.approvedById ?? access.user.id,
    approvedByName: updated.approvedBy?.name ?? access.user.name,
    alreadyApproved: false,
  };
}

export interface CashOutScheduleStatusDTO {
  id: string;
  paymentType: string;
  amount: string;
  periodYear: number;
  periodMonth: number;
  isPaid: boolean;
  paidAt: string | null;
}

/**
 * Memverifikasi/membatalkan status pembayaran satu termin cash out.
 *
 * Aturan penguncian periode (Snapshot):
 * - Termin yang sudah lunas dan periodenya/paidAt-nya berada di periode tertutup
 *   terkunci (409) — tidak dapat dibatalkan maupun diubah.
 * - Termin belum lunas dari periode lampau yang sudah ditutup boleh dilunasi,
 *   namun realisasinya dicatat ke periode aktif berjalan (bukan mundur ke bulan
 *   yang sudah ditutup).
 */
export async function setCashOutSchedulePaid(
  userId: string,
  scheduleId: string,
  input: SetCashOutPaidInput,
): Promise<CashOutScheduleStatusDTO> {
  const schedule = await db.cashOutSchedule.findUnique({
    where: { id: scheduleId },
    include: {
      purchaseOrderItem: {
        include: { budgetItem: { select: { projectId: true } } },
      },
    },
  });

  if (!schedule) {
    throw new NotFoundError("Jadwal pembayaran tidak ditemukan.");
  }

  const projectId = schedule.purchaseOrderItem.budgetItem.projectId;
  const access = await authorizeProjectAccess(
    userId,
    projectId,
    ["ADMIN", "KEUANGAN"],
    { mode: "write" },
  );
  const parsed = setCashOutPaidSchema.parse(input);

  assertFieldPermissions(
    access.effectiveRole,
    "CashOutSchedule",
    parsed,
    "UPDATE",
  );

  const closedPeriodKeys = await getClosedPeriodKeys(projectId);

  if (schedule.isPaid && isScheduleLocked(schedule, closedPeriodKeys)) {
    throw new ConflictError(LOCKED_PERIOD_MESSAGE, {
      scheduleId,
      periodYear: schedule.periodYear,
      periodMonth: schedule.periodMonth,
    });
  }

  const now = new Date();
  const currentYear = getYear(now);
  const currentMonth = getMonth(now) + 1;
  let targetPeriodYear = schedule.periodYear;
  let targetPeriodMonth = schedule.periodMonth;

  if (parsed.isPaid && !schedule.isPaid) {
    // Termin belum dibayar dari bulan yang sudah ditutup: realisasi pembayaran
    // dicatat pada periode aktif berjalan, bukan memundurkan laporan bulan lalu.
    if (isPeriodClosed(schedule.periodYear, schedule.periodMonth, closedPeriodKeys)) {
      if (isPeriodClosed(currentYear, currentMonth, closedPeriodKeys)) {
        throw new ConflictError(LOCKED_PERIOD_MESSAGE, {
          scheduleId,
          periodYear: currentYear,
          periodMonth: currentMonth,
        });
      }

      targetPeriodYear = currentYear;
      targetPeriodMonth = currentMonth;
    }
  }

  const updated = await withTransaction(async (tx) => {
    const result = await tx.cashOutSchedule.update({
      where: { id: scheduleId },
      data: {
        isPaid: parsed.isPaid,
        paidAt: parsed.isPaid
          ? (schedule.paidAt ?? now)
          : null,
        ...(parsed.isPaid && !schedule.isPaid
          ? {
              periodYear: targetPeriodYear,
              periodMonth: targetPeriodMonth,
            }
          : {}),
      },
    });

    await logActivity(
      {
        userId,
        action: "UPDATE",
        entityName: "CashOutSchedule",
        entityId: scheduleId,
        oldValue: {
          isPaid: schedule.isPaid,
          paidAt: schedule.paidAt?.toISOString() ?? null,
          periodYear: schedule.periodYear,
          periodMonth: schedule.periodMonth,
        },
        newValue: {
          isPaid: result.isPaid,
          paidAt: result.paidAt?.toISOString() ?? null,
          periodYear: result.periodYear,
          periodMonth: result.periodMonth,
          ...(targetPeriodYear !== schedule.periodYear ||
          targetPeriodMonth !== schedule.periodMonth
            ? { realizationShiftedToActivePeriod: true }
            : {}),
        },
      },
      tx,
    );

    return result;
  });

  return {
    id: updated.id,
    paymentType: updated.paymentType,
    amount: decimalToMoneyString(updated.amount),
    periodYear: updated.periodYear,
    periodMonth: updated.periodMonth,
    isPaid: updated.isPaid,
    paidAt: updated.paidAt?.toISOString() ?? null,
  };
}

export interface PeriodSnapshotDTO {
  id: string;
  projectId: string;
  snapshotName: string;
  periodYear: number;
  periodMonth: number;
  createdBy: string;
  createdAt: string;
  payload?: unknown;
}

export interface PeriodSnapshotSummaryDTO {
  id: string;
  snapshotName: string;
  periodYear: number;
  periodMonth: number;
  createdBy: string;
  createdAt: string;
  validation: unknown;
}

function readValidation(payload: unknown): unknown {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }

  return (payload as { validation?: unknown }).validation ?? null;
}

/** Tutup periode: membekukan matriks cash flow & pengadaan ke `PeriodSnapshot`. */
export async function createPeriodSnapshot(
  userId: string,
  projectId: string,
  input: CreateSnapshotInput,
): Promise<PeriodSnapshotDTO> {
  const access = await authorizeProjectAccess(
    userId,
    projectId,
    ["ADMIN", "KEUANGAN"],
    {
      mode: "write",
    },
  );
  const parsed = createSnapshotSchema.parse(input);

  assertFieldPermissions(
    access.effectiveRole,
    "PeriodSnapshot",
    parsed,
    "CREATE",
  );

  const duplicate = await db.periodSnapshot.findUnique({
    where: {
      projectId_snapshotName: { projectId, snapshotName: parsed.snapshotName },
    },
  });

  if (duplicate) {
    throw new ConflictError(
      `Snapshot dengan nama "${parsed.snapshotName}" sudah ada.`,
    );
  }

  const cashFlow = await computeProjectCashFlow(projectId);
  const procurement = cashFlow.procurement;

  const payload = {
    snapshotName: parsed.snapshotName,
    periodYear: parsed.periodYear,
    periodMonth: parsed.periodMonth,
    frozenAt: new Date().toISOString(),
    project: cashFlow.project,
    months: cashFlow.months,
    totals: cashFlow.totals,
    contracts: cashFlow.contracts,
    items: cashFlow.items,
    closedPeriods: cashFlow.closedPeriods,
    procurement,
    reconciliation: cashFlow.reconciliation,
    liquidity: {
      openingBalance: cashFlow.openingBalance,
      hasDeficitAlert: cashFlow.hasDeficitAlert,
      firstDeficitPeriod: cashFlow.firstDeficitPeriod,
    },
    validation: {
      isBalancedCq: cashFlow.reconciliation.isBalanced,
      unbalancedItemIds: cashFlow.reconciliation.items
        .filter((item) => !item.isBalanced)
        .map((item) => item.purchaseOrderItemId),
      progressComplete: cashFlow.progress.isComplete,
      incompleteContracts: cashFlow.progress.incompleteContracts,
      hasDeficitAlert: cashFlow.hasDeficitAlert,
    },
    warnings: cashFlow.warnings,
  };

  const snapshot = await withTransaction(async (tx) => {
    const created = await tx.periodSnapshot.create({
      data: {
        projectId,
        snapshotName: parsed.snapshotName,
        periodYear: parsed.periodYear,
        periodMonth: parsed.periodMonth,
        payloadJson: asJsonValue(payload),
        createdById: userId,
      },
    });

    await logActivity(
      {
        userId,
        action: "CREATE",
        entityName: "PeriodSnapshot",
        entityId: created.id,
        newValue: {
          projectId,
          snapshotName: created.snapshotName,
          periodYear: created.periodYear,
          periodMonth: created.periodMonth,
          totals: cashFlow.totals,
          reconciliation: {
            isBalanced: cashFlow.reconciliation.isBalanced,
            totalVariance: cashFlow.reconciliation.totalVariance,
          },
        },
      },
      tx,
    );

    return created;
  });

  return {
    id: snapshot.id,
    projectId: snapshot.projectId,
    snapshotName: snapshot.snapshotName,
    periodYear: snapshot.periodYear,
    periodMonth: snapshot.periodMonth,
    createdBy: snapshot.createdById,
    createdAt: snapshot.createdAt.toISOString(),
    payload,
  };
}

export async function listPeriodSnapshots(
  userId: string,
  projectId: string,
): Promise<PeriodSnapshotSummaryDTO[]> {
  await authorizeProjectAccess(userId, projectId, undefined, { mode: "read" });

  const snapshots = await db.periodSnapshot.findMany({
    where: { projectId },
    orderBy: [
      { periodYear: "desc" },
      { periodMonth: "desc" },
      { createdAt: "desc" },
    ],
    select: {
      id: true,
      snapshotName: true,
      periodYear: true,
      periodMonth: true,
      createdById: true,
      createdAt: true,
      payloadJson: true,
    },
  });

  return snapshots.map((snapshot) => ({
    id: snapshot.id,
    snapshotName: snapshot.snapshotName,
    periodYear: snapshot.periodYear,
    periodMonth: snapshot.periodMonth,
    createdBy: snapshot.createdById,
    createdAt: snapshot.createdAt.toISOString(),
    validation: readValidation(snapshot.payloadJson),
  }));
}

export async function getPeriodSnapshot(
  userId: string,
  projectId: string,
  snapshotId: string,
): Promise<PeriodSnapshotDTO> {
  await authorizeProjectAccess(userId, projectId, undefined, { mode: "read" });

  const snapshot = await db.periodSnapshot.findFirst({
    where: { id: snapshotId, projectId },
  });

  if (!snapshot) {
    throw new NotFoundError("Snapshot periode tidak ditemukan.");
  }

  return {
    id: snapshot.id,
    projectId: snapshot.projectId,
    snapshotName: snapshot.snapshotName,
    periodYear: snapshot.periodYear,
    periodMonth: snapshot.periodMonth,
    createdBy: snapshot.createdById,
    createdAt: snapshot.createdAt.toISOString(),
    payload: snapshot.payloadJson,
  };
}

export interface PeriodReopenDTO {
  id: string;
  projectId: string;
  periodYear: number;
  periodMonth: number;
  reason: string;
  reopenedBy: string;
  reopenedAt: string;
}

/**
 * Prosedur darurat buka kembali periode yang sudah ditutup (Snapshot).
 * Hanya ADMIN dan DIREKSI yang diizinkan; alasan wajib diisi dan tercatat di
 * ActivityLog. Payload snapshot lama tetap immutable (tidak diubah/dihapus).
 */
export async function reopenPeriod(
  userId: string,
  projectId: string,
  input: ReopenPeriodInput,
): Promise<PeriodReopenDTO> {
  const access = await authorizeProjectAccess(
    userId,
    projectId,
    ["ADMIN", "DIREKSI"],
    { mode: "write", allowDireksiWrite: true },
  );

  // Prosedur darurat ini khusus role global ADMIN atau DIREKSI.
  if (access.user.role !== "ADMIN" && access.user.role !== "DIREKSI") {
    throw new ForbiddenError(
      "Hanya ADMIN atau DIREKSI yang dapat membuka kembali periode tertutup.",
      { role: access.user.role },
    );
  }

  const parsed = reopenPeriodSchema.parse(input);

  const reopened = await withTransaction(async (tx) => {
    const closedPeriodKeys = await getClosedPeriodKeys(projectId, tx);

    if (!isPeriodClosed(parsed.periodYear, parsed.periodMonth, closedPeriodKeys)) {
      throw new ConflictError(
        "Periode yang dipilih tidak sedang ditutup (tidak ada Snapshot aktif).",
        { periodYear: parsed.periodYear, periodMonth: parsed.periodMonth },
      );
    }

    const created = await tx.periodReopen.create({
      data: {
        projectId,
        periodYear: parsed.periodYear,
        periodMonth: parsed.periodMonth,
        reason: parsed.reason,
        reopenedById: userId,
      },
    });

    await logActivity(
      {
        userId,
        action: "CREATE",
        entityName: "PeriodReopen",
        entityId: created.id,
        oldValue: {
          projectId,
          periodKey: periodLockKey(parsed.periodYear, parsed.periodMonth),
          status: "CLOSED",
        },
        newValue: {
          projectId,
          periodYear: created.periodYear,
          periodMonth: created.periodMonth,
          periodKey: periodLockKey(created.periodYear, created.periodMonth),
          reason: created.reason,
          reopenedByRole: access.user.role,
          status: "OPEN",
        },
      },
      tx,
    );

    return created;
  });

  return {
    id: reopened.id,
    projectId: reopened.projectId,
    periodYear: reopened.periodYear,
    periodMonth: reopened.periodMonth,
    reason: reopened.reason,
    reopenedBy: reopened.reopenedById,
    reopenedAt: reopened.reopenedAt.toISOString(),
  };
}

export interface PortfolioMonthDTO {
  periodYear: number;
  periodMonth: number;
  totalCashIn: string;
  totalCashOut: string;
  nettCashFlow: string;
  cumulativeCashBalance: string;
  isCumulativeDeficit: boolean;
}

export interface PortfolioProjectSummaryDTO {
  projectId: string;
  code: string;
  name: string;
  status: string;
  contractValue: string;
  totalPbBudgetValue: string;
  totalPoValue: string;
  budgetItemCount: number;
  poCount: number;
  totalCashIn: string;
  totalCashOut: string;
  closingCashBalance: string;
  hasDeficitAlert: boolean;
  isBalancedCq: boolean;
}

export interface PortfolioSummaryDTO {
  projects: PortfolioProjectSummaryDTO[];
  months: PortfolioMonthDTO[];
  totals: {
    projectCount: number;
    contractValue: string;
    totalPbBudgetValue: string;
    totalPoValue: string;
    totalCashIn: string;
    totalCashOut: string;
    closingCashBalance: string;
    deficitProjectCount: number;
    unbalancedProjectCount: number;
  };
  generatedAt: string;
}

/**
 * Ringkasan portofolio lintas proyek untuk Dashboard eksekutif.
 * ADMIN/DIREKSI melihat seluruh proyek; role lain hanya proyek yang ditugaskan.
 */
export async function getPortfolioSummary(
  userId: string,
): Promise<PortfolioSummaryDTO> {
  const user = await authorizeGlobalAccess(userId, []);
  const isGlobal = user.role === "ADMIN" || user.role === "DIREKSI";

  const projects = await db.project.findMany({
    where: isGlobal ? {} : { members: { some: { userId } } },
    orderBy: [{ status: "asc" }, { name: "asc" }],
    include: { contracts: { select: { contractValue: true } } },
  });

  const summaries: PortfolioProjectSummaryDTO[] = [];
  let totalCashIn = new Decimal(0);
  let totalCashOut = new Decimal(0);
  let totalClosing = new Decimal(0);
  let totalContractValue = new Decimal(0);
  let totalPb = new Decimal(0);
  let totalPo = new Decimal(0);

  const monthMap = new Map<
    number,
    {
      periodYear: number;
      periodMonth: number;
      cashIn: Decimal;
      cashOut: Decimal;
    }
  >();

  for (const project of projects) {
    const cashFlow = await computeProjectCashFlow(project.id);
    const contractValue = sumMoney(
      project.contracts.map((contract) => contract.contractValue.toString()),
    );

    totalCashIn = totalCashIn.plus(cashFlow.totals.totalCashIn);
    totalCashOut = totalCashOut.plus(cashFlow.totals.totalCashOut);
    totalClosing = totalClosing.plus(cashFlow.totals.closingCashBalance);
    totalContractValue = totalContractValue.plus(contractValue);
    totalPb = totalPb.plus(cashFlow.procurement.totalPbBudgetValue);
    totalPo = totalPo.plus(cashFlow.procurement.totalPoValue);

    for (const month of cashFlow.months) {
      const index = month.periodYear * 12 + month.periodMonth;
      const existing = monthMap.get(index) ?? {
        periodYear: month.periodYear,
        periodMonth: month.periodMonth,
        cashIn: new Decimal(0),
        cashOut: new Decimal(0),
      };

      existing.cashIn = existing.cashIn.plus(month.totalCashIn);
      existing.cashOut = existing.cashOut.plus(month.totalCashOut);
      monthMap.set(index, existing);
    }

    summaries.push({
      projectId: project.id,
      code: project.code,
      name: project.name,
      status: project.status,
      contractValue: decimalToMoneyString(contractValue),
      totalPbBudgetValue: cashFlow.procurement.totalPbBudgetValue,
      totalPoValue: cashFlow.procurement.totalPoValue,
      budgetItemCount: cashFlow.procurement.budgetItemCount,
      poCount: cashFlow.procurement.poCount,
      totalCashIn: cashFlow.totals.totalCashIn,
      totalCashOut: cashFlow.totals.totalCashOut,
      closingCashBalance: cashFlow.totals.closingCashBalance,
      hasDeficitAlert: cashFlow.hasDeficitAlert,
      isBalancedCq: cashFlow.reconciliation.isBalanced,
    });
  }

  const indexes = [...monthMap.keys()].sort((left, right) => left - right);
  const months: PortfolioMonthDTO[] = [];
  let running = new Decimal(0);

  if (indexes.length > 0) {
    const lastIndex = indexes[indexes.length - 1];

    for (let index = indexes[0]; index <= lastIndex; index += 1) {
      const row = monthMap.get(index);
      const cashIn = row?.cashIn ?? new Decimal(0);
      const cashOut = row?.cashOut ?? new Decimal(0);
      const nett = cashIn.minus(cashOut);
      running = running.plus(nett);

      months.push({
        periodYear: Math.floor((index - 1) / 12),
        periodMonth: ((index - 1) % 12) + 1,
        totalCashIn: decimalToMoneyString(cashIn),
        totalCashOut: decimalToMoneyString(cashOut),
        nettCashFlow: decimalToMoneyString(nett),
        cumulativeCashBalance: decimalToMoneyString(running),
        isCumulativeDeficit: running.isNegative(),
      });
    }
  }

  return {
    projects: summaries,
    months,
    totals: {
      projectCount: projects.length,
      contractValue: decimalToMoneyString(totalContractValue),
      totalPbBudgetValue: decimalToMoneyString(totalPb),
      totalPoValue: decimalToMoneyString(totalPo),
      totalCashIn: decimalToMoneyString(totalCashIn),
      totalCashOut: decimalToMoneyString(totalCashOut),
      closingCashBalance: decimalToMoneyString(totalClosing),
      deficitProjectCount: summaries.filter(
        (summary) => summary.hasDeficitAlert,
      ).length,
      unbalancedProjectCount: summaries.filter(
        (summary) => !summary.isBalancedCq,
      ).length,
    },
    generatedAt: new Date().toISOString(),
  };
}
