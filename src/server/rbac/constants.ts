import { SystemRole } from '@prisma/client';

export const AUDIT_ENTITIES = [
  'Project',
  'Contract',
  'Division',
  'MaterialBudgetItem',
  'PurchaseOrderItem',
  'PoPaymentTerm',
  'CashOutSchedule',
  'MonthlyProgressPlan',
  'MonthlyProgressRealization',
  'ContractBilling',
  'PeriodSnapshot',
  'PeriodReopen',
  'ProjectMember',
  'User',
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
    'status',
    'startDate',
    'cashFlowStartYear',
    'cashFlowStartMonth',
    'cashFlowEndYear',
    'cashFlowEndMonth',
    'approvalLeadDays',
    'poLeadDays',
    'dpLeadDays',
    'giroLeadDays',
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
    'poNumber',
    'isForecast',
    'brand',
    'supplierName',
    'poValue',
    'dpPercentage',
    'settlementTermDays',
    'productionLeadDays',
    'mosTargetDate',
  ],
  CashOutSchedule: ['isPaid'],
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
  User: ['username', 'email', 'name', 'role', 'isActive', 'passwordHash'],
});

/** Field sistem/nilai terhitung: tidak pernah boleh dikirim pengguna. */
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
  'paidAt',
  'paymentType',
  'dueDate',
  'periodYear_schedule',
  'amount',
  'maxApprovalDate',
  'maxPoDate',
  'dpDueDate',
  'giroDate',
  'settlementDueDate',
  'productionStartDate',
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

/** Kebijakan field yang boleh ditulis per role. */
export const ROLE_FIELD_POLICIES: Readonly<Record<SystemRole, Readonly<Record<string, EntityPolicy>>>> =
  Object.freeze({
    [SystemRole.ADMIN]: adminPolicy(),
    [SystemRole.DIREKSI]: Object.freeze({}),
    [SystemRole.LAPANGAN]: Object.freeze({
      PurchaseOrderItem: ['mosTargetDate'],
    }),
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
        'poNumber',
        'isForecast',
        'brand',
        'supplierName',
        'poValue',
        'dpPercentage',
        'settlementTermDays',
        'productionLeadDays',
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
      CashOutSchedule: ['isPaid'],
      PoPaymentTerm: [
        'status',
        'paymentMethod',
        'giroNumber',
        'giroDueDate',
        'paidDate',
        'notes',
      ],
      PeriodSnapshot: ['snapshotName', 'periodYear', 'periodMonth'],
    }),
  });

function typeSafeActions(...values: PermissionAction[]): readonly PermissionAction[] {
  return values;
}

/** Aksi (CREATE/UPDATE/DELETE) yang diizinkan per role per entitas. */
export const ROLE_ACTION_POLICIES: Readonly<
  Record<SystemRole, Readonly<Record<string, readonly PermissionAction[]>>>
> = Object.freeze({
  [SystemRole.ADMIN]: adminActions(),
  [SystemRole.DIREKSI]: Object.freeze({}),
  [SystemRole.LAPANGAN]: Object.freeze({
    PurchaseOrderItem: typeSafeActions('UPDATE'),
  }),
  [SystemRole.PURCHASING]: Object.freeze({
    MaterialBudgetItem: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    PurchaseOrderItem: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    PoPaymentTerm: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
  }),
  [SystemRole.KEUANGAN]: Object.freeze({
    MonthlyProgressPlan: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    MonthlyProgressRealization: typeSafeActions('CREATE', 'UPDATE', 'DELETE'),
    ContractBilling: typeSafeActions('CREATE', 'UPDATE'),
    CashOutSchedule: typeSafeActions('UPDATE'),
    PoPaymentTerm: typeSafeActions('UPDATE'),
    // Snapshot periode bersifat immutable: tidak ada edit/hapus untuk role mana pun.
    PeriodSnapshot: typeSafeActions('CREATE'),
  }),
});

/** Role yang boleh membaca seluruh proyek tanpa keanggotaan. */
export const GLOBAL_READ_ROLES: readonly SystemRole[] = [SystemRole.ADMIN, SystemRole.DIREKSI];

export const PROJECT_MANAGEMENT_ROLES: readonly SystemRole[] = [
  SystemRole.ADMIN,
  SystemRole.PURCHASING,
];

export const FINANCE_ROLES: readonly SystemRole[] = [SystemRole.ADMIN, SystemRole.KEUANGAN];
