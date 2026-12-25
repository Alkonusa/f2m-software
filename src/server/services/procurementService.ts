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
import { formatDatabaseDate, toDatabaseDate } from "../validation/dates";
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
  buildReconciledPaymentTerms,
  reconcileCashOut,
  resolvePoCashOutView,
  splitPurchaseOrder,
  type PaymentTermCalcInput,
} from "../../core/engine";
import {
  isPaymentTermLocked,
  mapPaymentTermDto,
  normalizeTermState,
  type PaymentTermDTO,
} from "./paymentTermService";
import {
  getClosedPeriodKeys,
  LOCKED_PERIOD_MESSAGE,
} from "./periodLock";

export interface HeldSchedulesInfo {
  held: boolean;
  reason: string | null;
  unassignedAmount: string;
}

export interface PurchaseOrderDTO {
  id: string;
  budgetItemId: string;
  /** PO Master Purchasing yang tertaut (1:1); null untuk PO lama/manual. */
  purchaseOrderId: string | null;
  poNumber: string | null;
  isForecast: boolean;
  brand: string | null;
  supplierName: string | null;
  poValue: string;
  dpPercentage: string;
  dpAmount: string;
  settlementAmount: string;
  mosTargetDate: string | null;
  /** Termin pembayaran PO (minimal 1) — satu-satunya sumber Cash Out. */
  paymentTerms: PaymentTermDTO[];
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

type PurchaseOrderWithTerms = Prisma.PurchaseOrderItemGetPayload<{
  include: { paymentTerms: true };
}>;

type BudgetItemWithOrders = Prisma.MaterialBudgetItemGetPayload<{
  include: {
    division: true;
    purchaseOrders: { include: { paymentTerms: true } };
  };
}>;

function buildPurchaseOrderDto(
  po: PurchaseOrderWithTerms,
  budget: BudgetItemWithOrders,
): PurchaseOrderDTO {
  const split = splitPurchaseOrder({
    poValue: po.poValue.toString(),
    dpPercentage: po.dpPercentage.toString(),
  });

  const aggregate = aggregateBudgetVsPo({
    pbBudgetValue: budget.pbBudgetValue.toString(),
    purchaseOrders: budget.purchaseOrders.map((order) => ({
      poValue: order.poValue.toString(),
      isForecast: order.isForecast,
      dpPercentage: order.dpPercentage.toString(),
    })),
  });

  const paymentTerms = [...po.paymentTerms]
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map(mapPaymentTermDto);

  const effectiveRows = resolvePoCashOutView({
    poValue: po.poValue.toString(),
    paymentTerms: po.paymentTerms.map((term) => ({
      ...term,
      plannedDate: formatDatabaseDate(term.plannedDate),
      giroDueDate: formatDatabaseDate(term.giroDueDate),
      paidDate: formatDatabaseDate(term.paidDate),
    })),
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
  const held = effectiveRows.some(
    (row) => row.periodYear === null || row.periodMonth === null,
  );

  return {
    id: po.id,
    budgetItemId: po.budgetItemId,
    purchaseOrderId: po.purchaseOrderId,
    poNumber: po.poNumber,
    isForecast: po.isForecast,
    brand: po.brand,
    supplierName: po.supplierName,
    poValue: decimalToMoneyString(po.poValue),
    dpPercentage: decimalToMoneyString(po.dpPercentage),
    dpAmount: decimalToMoneyString(split.dpAmount),
    settlementAmount: decimalToMoneyString(split.settlementAmount),
    mosTargetDate: formatDatabaseDate(po.mosTargetDate),
    paymentTerms,
    heldSchedules: {
      held,
      reason: held
        ? "Sebagian termin belum memiliki tanggal rencana/efektif sehingga belum masuk matriks arus kas."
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
): Promise<{ po: PurchaseOrderWithTerms; budget: BudgetItemWithOrders }> {
  const po = await client.purchaseOrderItem.findFirst({
    where: { id: purchaseOrderItemId, budgetItem: { projectId } },
    include: { paymentTerms: true },
  });

  if (!po) {
    throw new NotFoundError("Item PO tidak ditemukan pada proyek ini.");
  }

  const budget = await client.materialBudgetItem.findUnique({
    where: { id: po.budgetItemId },
    include: {
      division: true,
      purchaseOrders: { include: { paymentTerms: true } },
    },
  });

  if (!budget) {
    throw new NotFoundError("Item anggaran dari PO tersebut tidak ditemukan.");
  }

  return { po, budget };
}

interface ApprovedMasterPurchaseOrder {
  id: string;
  poNumber: string;
  supplierName: string;
  brand: string;
  totalAmount: Decimal;
}

/**
 * Muat PO Master Purchasing yang boleh dipakai item PO F2M. Dipakai sebelum
 * transaksi (cek izin field) dan diulang di dalam transaksi (validasi ulang).
 */
async function loadApprovedMasterPurchaseOrder(
  client: DbClient,
  purchaseOrderId: string,
  projectId: string,
): Promise<ApprovedMasterPurchaseOrder> {
  const master = await client.purchaseOrder.findUnique({
    where: { id: purchaseOrderId },
    include: { f2mItem: { select: { id: true } } },
  });

  if (!master) {
    throw new NotFoundError("PO Master tidak ditemukan.");
  }
  if (master.projectId !== projectId) {
    throw new ValidationError("PO Master berasal dari proyek yang berbeda.");
  }
  if (master.status !== "DISETUJUI") {
    throw new ConflictError(
      "Hanya PO Master yang sudah disetujui dapat dipilih.",
    );
  }
  if (master.f2mItem) {
    throw new ConflictError(
      "PO Master sudah dipakai item PO lain (1 PO = 1 item).",
    );
  }

  return {
    id: master.id,
    poNumber: master.poNumber,
    supplierName: master.supplierName,
    brand: master.brand,
    totalAmount: master.totalAmount,
  };
}

interface MutatePoOptions {
  allowCreate: boolean;
}

async function upsertPurchaseOrderInTransaction(
  tx: Prisma.TransactionClient,
  params: {
    userId: string;
    project: { id: string };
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
      purchaseOrders: { include: { paymentTerms: true } },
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

  // Pendekatan A: saat membuat PO baru dari PO Master Purchasing, validasi
  // ulang master di dalam transaksi lalu kunci seluruh field yang disalin.
  const master =
    existing === undefined && input.purchaseOrderId !== undefined
      ? await loadApprovedMasterPurchaseOrder(
          tx,
          input.purchaseOrderId,
          project.id,
        )
      : null;

  // Item PO yang sudah tertaut ke PO Master Purchasing hanya boleh mengubah MOS;
  // supplier, brand, nomor, dan nilai PO dikunci dari master.
  if (existing?.purchaseOrderId) {
    const lockedChanged =
      (input.poValue !== undefined &&
        !new Decimal(input.poValue).eq(existing.poValue)) ||
      (input.poNumber !== undefined && input.poNumber !== existing.poNumber) ||
      (input.brand !== undefined && input.brand !== existing.brand) ||
      (input.supplierName !== undefined &&
        input.supplierName !== existing.supplierName) ||
      (input.dpPercentage !== undefined &&
        !new Decimal(input.dpPercentage).eq(existing.dpPercentage)) ||
      (input.isForecast !== undefined && input.isForecast !== existing.isForecast);

    if (lockedChanged) {
      throw new ConflictError(
        "Item PO ini tertaut ke PO Master: hanya target MOS dan termin yang dapat diubah.",
        { purchaseOrderItemId: existing.id },
      );
    }
  }

  const merged = {
    poValue: input.poValue ?? existing?.poValue.toString(),
    dpPercentage:
      input.dpPercentage ?? existing?.dpPercentage.toString() ?? "20",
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

  // Nilai dari klien tidak dipercaya saat memilih PO Master: semua field yang
  // disalin selalu diambil ulang dari master.
  if (master) {
    merged.poNumber = master.poNumber;
    merged.supplierName = master.supplierName;
    merged.brand = master.brand;
    merged.poValue = master.totalAmount.toString();
    merged.isForecast = false;
  }

  if (merged.poValue === undefined) {
    throw new ValidationError("Nilai PO wajib diisi untuk PO baru.");
  }

  const nextPoValue = new Decimal(merged.poValue);
  const existingTerms = existing?.paymentTerms ?? [];
  const poValueChanged =
    existing !== undefined && !nextPoValue.eq(existing.poValue);

  if (
    poValueChanged &&
    existingTerms.some((term) => term.status !== "BELUM_BAYAR")
  ) {
    throw new ConflictError(
      "Nilai PO tidak dapat diubah karena sudah ada termin yang diproses pembayarannya. Selesaikan atau batalkan termin tersebut terlebih dahulu.",
      { purchaseOrderItemId: existing?.id },
    );
  }

  const poData = {
    poNumber: merged.poNumber,
    isForecast: merged.isForecast,
    brand: merged.brand,
    supplierName: merged.supplierName,
    poValue: merged.poValue,
    dpPercentage: merged.dpPercentage,
    mosTargetDate: merged.mosTargetDate,
  };

  let purchaseOrderItemId: string;

  if (existing) {
    const updated = await tx.purchaseOrderItem.update({
      where: { id: existing.id },
      data: poData,
    });
    purchaseOrderItemId = updated.id;
  } else {
    let created: { id: string };
    try {
      created = await tx.purchaseOrderItem.create({
        data: {
          ...poData,
          budgetItemId: budget.id,
          ...(master ? { purchaseOrderId: master.id } : {}),
        },
      });
    } catch (error) {
      // Race dua request menautkan PO Master yang sama: unique constraint
      // `purchaseOrderId` menolak yang kedua.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictError(
          "PO Master ini sudah dipakai item PO lain (1 PO = 1 item).",
        );
      }
      throw error;
    }
    purchaseOrderItemId = created.id;
  }

  // Termin fleksibel dari klien (create & update): disimpan atomik dalam
  // transaksi yang sama dengan PO. Cabang ini meniru parity di
  // replacePoPaymentTerms (PUT /terms): status/giro termin lama dipertahankan,
  // termin LUNAS pada periode tertutup (Snapshot) terkunci, nominal CQ = 0.
  if (input.terms !== undefined) {
    const terms = input.terms;
    const existingById = new Map(existingTerms.map((term) => [term.id, term]));

    for (const term of terms) {
      if (term.id !== undefined && !existingById.has(term.id)) {
        throw new ValidationError(
          "Terdapat ID termin yang bukan milik PO ini.",
        );
      }
    }

    const closedPeriodKeys = await getClosedPeriodKeys(project.id, tx);
    const lockedExisting = existingTerms.filter((term) =>
      isPaymentTermLocked(term, closedPeriodKeys),
    );
    const payloadIds = new Set(
      terms.map((term) => term.id).filter((id): id is string => id !== undefined),
    );

    for (const locked of lockedExisting) {
      if (!payloadIds.has(locked.id)) {
        throw new ConflictError(LOCKED_PERIOD_MESSAGE, { termId: locked.id });
      }
    }

    const usesPercentage =
      terms.every((term) => term.percentage !== undefined && term.percentage !== null);

    if (usesPercentage) {
      const totalPercentage = terms.reduce(
        (sum, term) => sum.plus(new Decimal(term.percentage as string)),
        new Decimal(0),
      );

      if (totalPercentage.minus(100).abs().gt(new Decimal("0.0001"))) {
        throw new ValidationError(
          `Total persentase termin harus tepat 100% (saat ini ${totalPercentage.toFixed(4)}%).`,
        );
      }
    }

    const mergedInputs: PaymentTermCalcInput[] = terms.map((term, index) => {
      const existingTerm = term.id ? existingById.get(term.id) : undefined;
      const state = normalizeTermState({
        ...term,
        status: existingTerm?.status ?? "BELUM_BAYAR",
        giroNumber: existingTerm?.giroNumber ?? null,
        giroDueDate: formatDatabaseDate(existingTerm?.giroDueDate ?? null),
        paidDate: formatDatabaseDate(existingTerm?.paidDate ?? null),
      });

      return {
        id: term.id ?? null,
        label: term.label,
        percentage: term.percentage ?? null,
        amount: term.amount ?? null,
        plannedDate: term.plannedDate ?? null,
        paymentMethod:
          term.paymentMethod ?? existingTerm?.paymentMethod ?? "TRANSFER",
        status: state.status,
        giroNumber: state.giroNumber,
        giroDueDate: state.giroDueDate,
        paidDate: state.paidDate,
        notes: term.notes ?? null,
        sortOrder: term.sortOrder ?? existingTerm?.sortOrder ?? index,
      };
    });

    let resolvedTerms: ReturnType<typeof buildReconciledPaymentTerms>;

    try {
      resolvedTerms = buildReconciledPaymentTerms(
        nextPoValue.toString(),
        mergedInputs,
      );
    } catch (error) {
      if (error instanceof RangeError) {
        throw new ValidationError(
          `Termin pembayaran tidak valid: ${error.message}`,
        );
      }
      throw error;
    }

    for (const locked of lockedExisting) {
      const next = resolvedTerms.find((term) => term.id === locked.id);

      if (!next) {
        throw new ConflictError(LOCKED_PERIOD_MESSAGE, { termId: locked.id });
      }

      const sameAmount = next.amount.eq(new Decimal(locked.amount.toString()));
      const samePaid =
        (next.paidDate === null ? null : toDatabaseDate(next.paidDate))?.getTime() ===
        locked.paidDate?.getTime();
      const sameGiroDue =
        (next.giroDueDate === null ? null : toDatabaseDate(next.giroDueDate))?.getTime() ===
        locked.giroDueDate?.getTime();
      const samePlanned =
        (next.plannedDate === null ? null : toDatabaseDate(next.plannedDate))?.getTime() ===
        locked.plannedDate?.getTime();

      const unchanged =
        sameAmount &&
        samePaid &&
        sameGiroDue &&
        samePlanned &&
        next.label === locked.label &&
        next.sortOrder === locked.sortOrder &&
        next.paymentMethod === locked.paymentMethod &&
        next.status === locked.status &&
        next.giroNumber === locked.giroNumber &&
        next.notes === locked.notes;

      if (!unchanged) {
        throw new ConflictError(LOCKED_PERIOD_MESSAGE, { termId: locked.id, locked: true });
      }
    }

    const keepIds = new Set(
      resolvedTerms.map((term) => term.id).filter((id): id is string => id !== null),
    );
    const removeIds = existingTerms
      .map((term) => term.id)
      .filter((id) => !keepIds.has(id));

    if (removeIds.length > 0) {
      await tx.poPaymentTerm.deleteMany({ where: { id: { in: removeIds } } });
    }

    const toCreate: Prisma.PoPaymentTermCreateManyInput[] = [];
    const updates: { id: string; data: Prisma.PoPaymentTermUpdateInput }[] = [];

    for (const term of resolvedTerms) {
      const data = {
        label: term.label,
        sortOrder: term.sortOrder,
        percentage: term.percentage === null ? null : term.percentage.toFixed(4),
        amount: term.amount.toFixed(2),
        plannedDate:
          term.plannedDate === null ? null : toDatabaseDate(term.plannedDate),
        paymentMethod: term.paymentMethod,
        status: term.status,
        giroNumber: term.giroNumber,
        giroDueDate:
          term.giroDueDate === null ? null : toDatabaseDate(term.giroDueDate),
        paidDate: term.paidDate === null ? null : toDatabaseDate(term.paidDate),
        notes: term.notes,
      };

      if (term.id) updates.push({ id: term.id, data });
      else toCreate.push({ ...data, purchaseOrderItemId });
    }

    if (toCreate.length > 0) {
      await tx.poPaymentTerm.createMany({ data: toCreate });
    }
    if (updates.length > 0) {
      await Promise.all(
        updates.map((u) => tx.poPaymentTerm.update({ where: { id: u.id }, data: u.data })),
      );
    }
  } else if (existingTerms.length === 0) {
    // Setiap PO wajib memiliki minimal satu termin. PO baru otomatis mendapat
    // satu termin 100% tanpa tanggal; Purchasing melengkapi tanggal bayarnya.
    await tx.poPaymentTerm.create({
      data: {
        purchaseOrderItemId,
        label: "Pelunasan",
        sortOrder: 0,
        percentage: "100.0000",
        amount: nextPoValue.toFixed(2),
      },
    });
  } else if (poValueChanged) {
    let rebalanced: ReturnType<typeof buildReconciledPaymentTerms>;

    try {
      rebalanced = buildReconciledPaymentTerms(
        nextPoValue.toString(),
        existingTerms.map((term) => ({
          id: term.id,
          label: term.label,
          percentage: term.percentage?.toString() ?? null,
          amount: term.amount.toString(),
          plannedDate: formatDatabaseDate(term.plannedDate),
          paymentMethod: term.paymentMethod,
          status: term.status,
          giroNumber: term.giroNumber,
          giroDueDate: formatDatabaseDate(term.giroDueDate),
          paidDate: formatDatabaseDate(term.paidDate),
          notes: term.notes,
          sortOrder: term.sortOrder,
        })),
      );
    } catch (error) {
      if (error instanceof RangeError) {
        throw new ValidationError(
          `Nilai PO baru tidak dapat didistribusikan ke termin: ${error.message}`,
        );
      }
      throw error;
    }

    if (rebalanced.some((term) => term.amount.lte(0))) {
      throw new ConflictError(
        "Nilai PO baru membuat salah satu termin bernilai nol/negatif. Sesuaikan termin terlebih dahulu.",
        { purchaseOrderItemId },
      );
    }

    const rebalancedUpdates = rebalanced.filter((term) => term.id !== null);
    if (rebalancedUpdates.length > 0) {
      await Promise.all(
        rebalancedUpdates.map((term) =>
          tx.poPaymentTerm.update({
            where: { id: term.id as string },
            data: { amount: term.amount.toFixed(2) },
          }),
        ),
      );
    }
  }

  const savedTerms = await tx.poPaymentTerm.findMany({
    where: { purchaseOrderItemId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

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
            paymentTerms: existingTerms.map((term) => ({
              id: term.id,
              label: term.label,
              amount: decimalToString(term.amount),
              status: term.status,
            })),
          }
        : undefined,
      newValue: {
        budgetItemId: budget.id,
        purchaseOrderId: master?.id ?? existing?.purchaseOrderId ?? null,
        poNumber: merged.poNumber,
        isForecast: merged.isForecast,
        poValue: merged.poValue,
        dpPercentage: merged.dpPercentage,
        mosTargetDate: formatDatabaseDate(merged.mosTargetDate),
        paymentTerms: savedTerms.map((term) => ({
          id: term.id,
          label: term.label,
          amount: decimalToString(term.amount),
          plannedDate: formatDatabaseDate(term.plannedDate),
          status: term.status,
        })),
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

  const masterForPermission =
    parsed.id === undefined && parsed.purchaseOrderId !== undefined
      ? await loadApprovedMasterPurchaseOrder(
          db,
          parsed.purchaseOrderId,
          projectId,
        )
      : null;

  if (masterForPermission) {
    const otherFields = omitKeys(pickDefined(parsed), [
      "id",
      "budgetItemId",
      "purchaseOrderId",
      "poNumber",
      "supplierName",
      "brand",
      "poValue",
      "isForecast",
      "terms",
    ]);
    assertFieldPermissions(
      access.effectiveRole,
      "PurchaseOrderItem",
      {
        purchaseOrderId: masterForPermission.id,
        poNumber: masterForPermission.poNumber,
        supplierName: masterForPermission.supplierName,
        brand: masterForPermission.brand,
        poValue: masterForPermission.totalAmount.toString(),
        isForecast: false,
        ...otherFields,
      },
      "CREATE",
    );
  } else {
    assertFieldPermissions(
      access.effectiveRole,
      "PurchaseOrderItem",
      omitKeys(pickDefined(parsed), ["id", "budgetItemId", "terms"]),
      parsed.id ? "UPDATE" : "CREATE",
    );
  }

  if (parsed.terms) {
    for (const term of parsed.terms) {
      assertFieldPermissions(
        access.effectiveRole,
        "PoPaymentTerm",
        pickDefined({
          label: term.label,
          sortOrder: term.sortOrder,
          percentage: term.percentage,
          amount: term.amount,
          plannedDate: term.plannedDate,
          paymentMethod: term.paymentMethod,
          notes: term.notes,
        }),
        term.id ? "UPDATE" : "CREATE",
      );
    }
  }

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
    warnings.push(
      "Sebagian termin belum memiliki tanggal bayar sehingga belum masuk matriks arus kas.",
    );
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
      purchaseOrders: { include: { paymentTerms: true } },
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

  if (po.purchaseOrderId) {
    throw new ConflictError(
      "Item PO yang tertaut ke PO Master tidak dapat dihapus; 1 PO Master hanya untuk 1 item PO.",
      { purchaseOrderItemId: po.id },
    );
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
      purchaseOrders: { include: { paymentTerms: true } },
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
      purchaseOrders: { include: { paymentTerms: true } },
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
      purchaseOrders: { include: { paymentTerms: true } },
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
      purchaseOrders: { include: { paymentTerms: true } },
    },
  });

  if (!existing) {
    throw new NotFoundError("Item anggaran tidak ditemukan pada proyek ini.");
  }

  const purchaseOrderCount = existing.purchaseOrders.length;

  if (purchaseOrderCount > 0 && parsed.cascade !== true) {
    throw new ConflictError(
      `Item anggaran masih memiliki ${purchaseOrderCount} PO. Kirim cascade=true untuk menghapus beserta PO dan terminnya.`,
      { purchaseOrderCount },
    );
  }

  const hasProcessedTerm = existing.purchaseOrders.some((order) =>
    order.paymentTerms.some((term) => term.status !== "BELUM_BAYAR"),
  );

  if (hasProcessedTerm) {
    throw new ConflictError(
      "Item anggaran memiliki termin PO yang sudah diproses pembayarannya sehingga tidak dapat dihapus.",
      { budgetItemId },
    );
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

