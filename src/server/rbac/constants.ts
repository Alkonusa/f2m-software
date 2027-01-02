import { SystemRole } from '@prisma/client';

export const AUDIT_ENTITIES = [
  'Project',
  'Contract',
  'Division',
  'MaterialBudgetItem',
  'PurchaseOrderItem',
  'PurchaseOrder',
  'PurchaseOrderLine',
  'PoPaymentTerm',
  'MonthlyProgressPlan',
  'MonthlyProgressRealization',
  'ContractBilling',
  'PeriodSnapshot',
  'PeriodReopen',
  'ProjectMember',
  'Supplier',
  'MaterialMaster',
  'Subcontractor',
  'EstimationBudgetHeader',
  'EstimationBudgetItem',
  'EstimationBudgetApproval',
  'MaterialRequest',
  'MaterialRequestItem',
  'MaterialRequestApproval',
  'BudgetFpb',
  'BudgetFpbItem',
  'BudgetFpbApproval',
  'MaterialReceipt',
  'MaterialReceiptItem',
  'MaterialIssue',
  'MaterialIssueItem',
  'PurchaseInvoice',
  'User',
  'ProjectOpeningBalance',
  'ProjectSender',
  'ProjectCashTransfer',
  'ProjectCashRealization',
  'ProjectCashRealizationItem',
] as const;

export type AuditEntity = (typeof AUDIT_ENTITIES)[number];

export type PermissionAction = 'CREATE' | 'UPDATE' | 'DELETE';

/**
 * Field bisnis yang boleh ditulis per entitas.
 * Field di luar daftar ini (ID, FK, timestamp, nilai terhitung) selalu ditolak.
 */
export const ENTITY_FIELDS: Readonly<Record<AuditEntity, readonly string[]>> = Object.freeze({
  Project: [
    'code',
    'name',
    'location',
    'ownerName',
    'companyName',
    'status',
    'startDate',
    'cashFlowStartYear',
    'cashFlowStartMonth',
    'cashFlowEndYear',
    'cashFlowEndMonth',
  ],
  Contract: [
    'type',
    'name',
    'contractValue',
    'dpPercentage',
    'retentionPercentage',
    'dpPaymentYear',
    'dpPaymentMonth',
    'signedDate',
    'sortOrder',
    'billingMethod',
    'billingTopDays',
    'retentionPeriodMonths',
  ],
  Division: ['code', 'name', 'sortOrder'],
  MaterialBudgetItem: [
    'divisionId',
    'itemCode',
    'description',
    'specification',
    'pbBudgetValue',
    'pnValue',
    'sortOrder',
  ],
  PurchaseOrderItem: [
    'purchaseOrderId',
    'poNumber',
    'isForecast',
    'brand',
    'supplierName',
    'poValue',
    'dpPercentage',
    'mosTargetDate',
  ],
  PurchaseOrder: [
    'poType',
    'poDate',
    'supplierName',
    'brand',
    'note',
    'disc1Type',
    'disc1Value',
    'disc2Type',
    'disc2Value',
    'disc3Type',
    'disc3Value',
    'taxMode',
    'taxPercent',
  ],
  PurchaseOrderLine: [
    'materialRequestItemId',
    'budgetFpbItemId',
    'materialMasterId',
    'materialName',
    'specification',
    'uom',
    'qty',
    'unitPrice',
    'discountAmount',
    'budgetUnitPrice',
    'budgetKind',
    'sortOrder',
  ],
  PoPaymentTerm: [
    'label',
    'sortOrder',
    'percentage',
    'amount',
    'plannedDate',
    'paymentMethod',
    'status',
    'giroNumber',
    'giroDueDate',
    'paidDate',
    'notes',
  ],
  MonthlyProgressPlan: ['periodYear', 'periodMonth', 'cumulativeProgress'],
  MonthlyProgressRealization: ['periodYear', 'periodMonth', 'cumulativeProgress'],
  ContractBilling: [
    'periodYear',
    'periodMonth',
    'invoiceNumber',
    'submittedDate',
    'dueDate',
    'paidDate',
    'amountNetto',
    'billedProgressPct',
    'status',
    'notes',
  ],
  PeriodSnapshot: ['snapshotName', 'periodYear', 'periodMonth'],
  PeriodReopen: [],
  ProjectMember: ['userId', 'projectRole'],
  Supplier: [
    'code',
    'name',
    'category',
    'contactPerson',
    'phone',
    'email',
    'address',
    'city',
    'npwp',
    'bankName',
    'bankAccountNumber',
    'bankAccountName',
    'defaultPaymentTermDays',
    'isActive',
    'notes',
  ],
  MaterialMaster: ['code', 'name', 'category', 'unit'],
  EstimationBudgetHeader: ['namaPekerjaan', 'budgetKind', 'sourceReference'],
  EstimationBudgetItem: [
    'materialMasterId',
    'specification',
    'deskripsiTarikan',
    'qty',
    'uom',
    'hargaSatuan',
  ],
  EstimationBudgetApproval: ['status', 'rejectedReason'],
  MaterialRequest: ['type', 'formNumber', 'notes', 'rejectedReason'],
  MaterialRequestItem: [
    'estimationBudgetItemId',
    'materialMasterId',
    'materialName',
    'specification',
    'deskripsiTarikan',
    'uom',
    'qtyRequested',
  ],
  MaterialRequestApproval: ['note'],
  BudgetFpb: ['kind', 'formNumber', 'notes', 'rejectedReason'],
  BudgetFpbItem: [
    'materialMasterId',
    'materialCode',
    'materialName',
    'specification',
    'uom',
    'qtyRequested',
  ],
  BudgetFpbApproval: ['note'],
  MaterialReceipt: ['purchaseOrderId', 'formNumber', 'receivedDate', 'notes'],
  MaterialReceiptItem: [
    'purchaseOrderLineId',
    'materialMasterId',
    'materialName',
    'specification',
    'uom',
    'qtyReceived',
    'sortOrder',
  ],
  MaterialIssue: ['formNumber', 'issueDate', 'notes'],
  PurchaseInvoice: ['invoiceNumber', 'invoiceDate', 'paymentDeadline', 'notes'],
  MaterialIssueItem: [
    'projectStockId',
    'materialMasterId',
    'materialName',
    'uom',
    'qtyIssued',
    'sortOrder',
  ],
  Subcontractor: [
    'code',
    'name',
    'workScope',
    'contactPerson',
    'phone',
    'email',
    'address',
    'city',
    'npwp',
    'nib',
    'bankName',
    'bankAccountNumber',
    'bankAccountName',
    'defaultPaymentTermDays',
    'isActive',
    'notes',
  ],
  User: ['username', 'email', 'name', 'role', 'isActive', 'passwordHash'],
  ProjectOpeningBalance: ['amount'],
  ProjectSender: ['name', 'isActive'],
  ProjectCashTransfer: [
    'senderId',
    'transferDate',
    'netAmount',
    'grossAmount',
    'deduction',
    'status',
    'markedById',
    'markedAt',
  ],
  ProjectCashRealization: ['periodStart', 'periodEnd'],
  ProjectCashRealizationItem: [
    'date',
    'accountCode',
    'description',
    'submittedAmount',
    'approvedAmount',
    'notes',
    'status',
    'reviewedById',
    'reviewedAt',
    'sortOrder',
  ],
});

/**
 * Field sistem/nilai terhitung: tidak pernah boleh dikirim pengguna.
 *
 * Daftar ini berlaku GLOBAL lintas entity dan diperiksa sebelum policy role,
 * jadi jangan masukkan field yang sah untuk entity lain. Contohnya `amount`
 * (sah untuk `PoPaymentTerm`) dan `dueDate` (sah untuk `ContractBilling`).
 * Test invarian di `permissions.test.ts` menjaga aturan ini.
 */
export const SYSTEM_MANAGED_FIELDS: readonly string[] = Object.freeze([
  'id',
  'createdAt',
  'updatedAt',
  'projectId',
  'contractId',
  'budgetItemId',
  'purchaseOrderItemId',
  'createdById',
  'payloadJson',
]);

type EntityPolicy = 'all' | readonly string[];

const ALL_ACTIONS: readonly PermissionAction[] = ['CREATE', 'UPDATE', 'DELETE'];

function adminPolicy(): Readonly<Record<AuditEntity, EntityPolicy>> {
  return Object.fromEntries(AUDIT_ENTITIES.map((entity) => [entity, 'all'])) as Record<
    AuditEntity,
    EntityPolicy
  >;
}

function adminActions(): Readonly<Record<AuditEntity, readonly PermissionAction[]>> {
  return Object.fromEntries(AUDIT_ENTITIES.map((entity) => [entity, ALL_ACTIONS])) as Record<
    AuditEntity,
    readonly PermissionAction[]
  >;
}

/** PIC/PM Proyek: hanya mengisi tanggal MOS; halaman lain read-only. */
const FIELD_TEAM_FIELD_POLICY = Object.freeze({
  PurchaseOrderItem: ['mosTargetDate'],
});

/** Kebijakan field yang boleh ditulis per role. */
export const ROLE_FIELD_POLICIES: Readonly<Record<SystemRole, Readonly<Record<string, EntityPolicy>>>> =
  Object.freeze({
    [SystemRole.ADMIN]: adminPolicy(),
    [SystemRole.DIREKSI]: Object.freeze({}),
    [SystemRole.ESTIMATOR]: Object.freeze({
      Project: [...ENTITY_FIELDS.Project],
      Contract: [...ENTITY_FIELDS.Contract],
      Supplier: [...ENTITY_FIELDS.Supplier],
      MaterialMaster: [...ENTITY_FIELDS.MaterialMaster],
      Subcontractor: [...ENTITY_FIELDS.Subcontractor],
      EstimationBudgetHeader: [...ENTITY_FIELDS.EstimationBudgetHeader],
      EstimationBudgetItem: [...ENTITY_FIELDS.EstimationBudgetItem],
    }),
    [SystemRole.PIC_PROYEK]: FIELD_TEAM_FIELD_POLICY,
    [SystemRole.QS]: Object.freeze({}),
    [SystemRole.PM_PROYEK]: FIELD_TEAM_FIELD_POLICY,
    [SystemRole.PURCHASING]: Object.freeze({
      MaterialBudgetItem: [
        'divisionId',
        'itemCode',
        'description',
        'specification',
        'pbBudgetValue',
        'pnValue',
        'sortOrder',
      ],
      PurchaseOrderItem: [
        'purchaseOrderId',
        'poNumber',
        'isForecast',
        'brand',
        'supplierName',
        'poValue',
        'dpPercentage',
      ],
      PurchaseOrder: [
        'poType',
        'poDate',
        'supplierName',
        'brand',
        'note',
        'disc1Type',
        'disc1Value',
        'disc2Type',
        'disc2Value',
        'disc3Type',
        'disc3Value',
        'taxMode',
        'taxPercent',
      ],
      PurchaseOrderLine: [
        'materialRequestItemId',
        'budgetFpbItemId',
        'materialMasterId',
        'materialName',
        'specification',
        'uom',
        'qty',
        'unitPrice',
        'discountAmount',
        'budgetUnitPrice',
        'budgetKind',
        'sortOrder',
      ],
      PoPaymentTerm: [
        'label',
        'sortOrder',
        'percentage',
        'amount',
        'plannedDate',
        'paymentMethod',
        'notes',
      ],
    }),
    [SystemRole.KEUANGAN]: Object.freeze({
      MonthlyProgressPlan: ['periodYear', 'periodMonth', 'cumulativeProgress'],
      MonthlyProgressRealization: ['periodYear', 'periodMonth', 'cumulativeProgress'],
      ContractBilling: [
        'periodYear',
        'periodMonth',
        'invoiceNumber',
        'submittedDate',
        'dueDate',
        'paidDate',
        'amountNetto',
        'billedProgressPct',
        'status',
        'notes',
      ],
      PoPaymentTerm: [
        'status',
        'paymentMethod',
        'giroNumber',
        'giroDueDate',
        'paidDate',
        'notes',
      ],
      PeriodSnapshot: ['snapshotName', 'periodYear', 'periodMonth'],
      ProjectOpeningBalance: ['amount'],
      ProjectSender: ['name', 'isActive'],
      ProjectCashTransfer: [
        'senderId',
        'transferDate',
        'netAmount',
        'grossAmount',
        'deduction',
        'status',
        'markedById',
        'markedAt',
      ],
      ProjectCashRealizationItem: ['approvedAmount', 'notes', 'status', 'reviewedById', 'reviewedAt'],
    }),
    [SystemRole.ADMIN_PROYEK]: Object.freeze({
      ProjectCashRealization: ['periodStart', 'periodEnd'],
      ProjectCashRealizationItem: [
        'date',
        'accountCode',
        'description',
        'submittedAmount',
        'sortOrder',
      ],
    }),
    [SystemRole.ACCOUNTING]: Object.freeze({
      PurchaseInvoice: ['invoiceNumber', 'invoiceDate', 'paymentDeadline', 'notes', 'status', 'voidReason'],
    }),
  });

function typeSafeActions(...values: PermissionAction[]): readonly PermissionAction[] {
  return values;
}

/** PIC/PM: hanya UPDATE MOS. PIC tambahan approval FPB (Opsi A, dipertahankan). */
const FIELD_TEAM_ACTION_POLICY = Object.freeze({
  PurchaseOrderItem: typeSafeActions('UPDATE'),
});

/** Aksi (CREATE/UPDATE/DELETE) yang diizinkan per role per entitas. */
export const ROLE_ACTION_POLICIES: Readonly<
  Record<SystemRole, Readonly<Record<string, readonly PermissionAction[]>>>
> = Object.freeze({
  [SystemRole.ADMIN]: adminActions(),
  [SystemRole.DIREKSI]: Object.freeze({
    MaterialRequestApproval: typeSafeActions('UPDATE'),
    BudgetFpbApproval: typeSafeActions('UPDATE'),
    PurchaseOrder: typeSafeActions('UPDATE'),
    EstimationBudgetApproval: typeSafeActions('UPDATE'),
  }),
  [SystemRole.ESTIMATOR]: Object.freeze({
    Project: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    Contract: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    Supplier: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    MaterialMaster: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    Subcontractor: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    EstimationBudgetHeader: typeSafeActions('CREATE', 'DELETE'),
    EstimationBudgetItem: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
  }),
  [SystemRole.PIC_PROYEK]: Object.freeze({
    ...FIELD_TEAM_ACTION_POLICY,
    MaterialRequestApproval: typeSafeActions('UPDATE'),
    BudgetFpbApproval: typeSafeActions('UPDATE'),
  }),
  [SystemRole.QS]: Object.freeze({
    MaterialRequestApproval: typeSafeActions('UPDATE'),
    BudgetFpbApproval: typeSafeActions('UPDATE'),
  }),
  [SystemRole.PM_PROYEK]: FIELD_TEAM_ACTION_POLICY,
  [SystemRole.PURCHASING]: Object.freeze({
    MaterialBudgetItem: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    PurchaseOrderItem: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    PurchaseOrder: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    PurchaseOrderLine: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    PoPaymentTerm: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
  }),
  [SystemRole.KEUANGAN]: Object.freeze({
    MonthlyProgressPlan: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    MonthlyProgressRealization: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    ContractBilling: typeSafeActions('CREATE', 'UPDATE'),
    PoPaymentTerm: typeSafeActions('UPDATE'),
    // Snapshot periode bersifat immutable: tidak ada edit/hapus untuk role mana pun.
    PeriodSnapshot: typeSafeActions('CREATE'),
    ProjectOpeningBalance: typeSafeActions('CREATE', 'UPDATE'),
    ProjectSender: typeSafeActions('CREATE', 'UPDATE'),
    ProjectCashTransfer: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    ProjectCashRealizationItem: typeSafeActions('UPDATE'),
  }),
  [SystemRole.ADMIN_PROYEK]: Object.freeze({
    ProjectCashRealization: typeSafeActions('CREATE', 'DELETE'),
    ProjectCashRealizationItem: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
  }),
  [SystemRole.ACCOUNTING]: Object.freeze({
    PurchaseInvoice: typeSafeActions('CREATE', 'UPDATE'),
  }),
});

/** Role yang boleh membaca seluruh proyek tanpa keanggotaan. */
export const GLOBAL_READ_ROLES: readonly SystemRole[] = [SystemRole.ADMIN, SystemRole.DIREKSI];

export const PROJECT_MANAGEMENT_ROLES: readonly SystemRole[] = [
  SystemRole.ADMIN,
  SystemRole.PURCHASING,
];

export const FINANCE_ROLES: readonly SystemRole[] = [SystemRole.ADMIN, SystemRole.KEUANGAN];
