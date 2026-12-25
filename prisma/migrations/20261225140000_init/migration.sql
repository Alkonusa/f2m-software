-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "SystemRole" AS ENUM ('ADMIN', 'DIREKSI', 'ESTIMATOR', 'PIC_PROYEK', 'QS', 'PM_PROYEK', 'PURCHASING', 'KEUANGAN');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('PERENCANAAN', 'AKTIF', 'DITUNDA', 'SELESAI', 'ARSIP');

-- CreateEnum
CREATE TYPE "ContractType" AS ENUM ('UTAMA', 'ADDENDUM');

-- CreateEnum
CREATE TYPE "ActivityAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE');

-- CreateEnum
CREATE TYPE "PoPaymentMethod" AS ENUM ('TRANSFER', 'GIRO', 'CASH');

-- CreateEnum
CREATE TYPE "PoPaymentTermStatus" AS ENUM ('BELUM_BAYAR', 'GIRO_BEREDAR', 'LUNAS');

-- CreateEnum
CREATE TYPE "BillingMethod" AS ENUM ('PROGRES_BULANAN', 'TERMIN_MILESTONE');

-- CreateEnum
CREATE TYPE "ContractBillingStatus" AS ENUM ('DRAFT', 'DIAJUKAN', 'LUNAS');

-- CreateEnum
CREATE TYPE "SupplierCategory" AS ENUM ('MATERIAL', 'JASA', 'ALAT', 'LAINNYA');

-- CreateEnum
CREATE TYPE "MaterialCategory" AS ENUM ('UTAMA', 'BANTU');

-- CreateEnum
CREATE TYPE "EstimationBudgetKind" AS ENUM ('KONTRAK', 'ADDENDUM', 'OVERBUDGET');

-- CreateEnum
CREATE TYPE "PurchaseOrderType" AS ENUM ('PROJECT', 'NON_PROJECT');

-- CreateEnum
CREATE TYPE "PurchaseOrderApprovalStatus" AS ENUM ('DRAFT', 'DIAJUKAN', 'DISETUJUI', 'DITOLAK');

-- CreateEnum
CREATE TYPE "PurchaseOrderTaxMode" AS ENUM ('NON_TAX', 'TAXABLE', 'INCLUDE_TAX');

-- CreateEnum
CREATE TYPE "PoDiscountType" AS ENUM ('PERCENTAGE', 'AMOUNT');

-- CreateEnum
CREATE TYPE "EstimationBudgetApprovalStatus" AS ENUM ('DRAFT', 'DIAJUKAN', 'DISETUJUI', 'DITOLAK');

-- CreateEnum
CREATE TYPE "MaterialRequestType" AS ENUM ('MATERIAL_UTAMA', 'MATERIAL_BANTU', 'NON_PROJECT');

-- CreateEnum
CREATE TYPE "MaterialRequestStatus" AS ENUM ('DRAFT', 'DIAJUKAN', 'PERLU_KLARIFIKASI', 'DISETUJUI', 'DITOLAK', 'DIBATALKAN');

-- CreateEnum
CREATE TYPE "MaterialRequestApprovalStatus" AS ENUM ('MENUNGGU', 'DISETUJUI', 'DITOLAK', 'KLARIFIKASI', 'DIBATALKAN');

-- CreateEnum
CREATE TYPE "BudgetFpbKind" AS ENUM ('ADDENDUM', 'OVERBUDGET');

-- CreateEnum
CREATE TYPE "StockMovementSource" AS ENUM ('TTM', 'FPMP');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "email" TEXT,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "SystemRole" NOT NULL DEFAULT 'PIC_PROYEK',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT,
    "ownerName" TEXT,
    "status" "ProjectStatus" NOT NULL DEFAULT 'PERENCANAAN',
    "startDate" DATE,
    "cashFlowStartYear" INTEGER NOT NULL,
    "cashFlowStartMonth" INTEGER NOT NULL,
    "cashFlowEndYear" INTEGER NOT NULL,
    "cashFlowEndMonth" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_members" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectRole" "SystemRole",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contracts" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "type" "ContractType" NOT NULL DEFAULT 'UTAMA',
    "name" TEXT NOT NULL,
    "contractValue" DECIMAL(18,2) NOT NULL,
    "dpPercentage" DECIMAL(5,2) NOT NULL DEFAULT 20,
    "retentionPercentage" DECIMAL(5,2) NOT NULL DEFAULT 5,
    "dpPaymentYear" INTEGER,
    "dpPaymentMonth" INTEGER,
    "signedDate" DATE,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "billingMethod" "BillingMethod" NOT NULL DEFAULT 'PROGRES_BULANAN',
    "billingTopDays" INTEGER NOT NULL DEFAULT 30,
    "retentionPeriodMonths" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monthly_progress_plans" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "cumulativeProgress" DECIMAL(7,4) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "monthly_progress_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monthly_progress_realizations" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "cumulativeProgress" DECIMAL(7,4) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "monthly_progress_realizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_billings" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "submittedDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "paidDate" DATE,
    "amountNetto" DECIMAL(18,2) NOT NULL,
    "billedProgressPct" DECIMAL(7,4),
    "status" "ContractBillingStatus" NOT NULL DEFAULT 'DIAJUKAN',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contract_billings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "divisions" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "divisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_budget_items" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "divisionId" TEXT NOT NULL,
    "itemCode" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "specification" TEXT,
    "pbBudgetValue" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "pnValue" DECIMAL(18,2),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_budget_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" TEXT NOT NULL,
    "budgetItemId" TEXT NOT NULL,
    "poNumber" TEXT,
    "isForecast" BOOLEAN NOT NULL DEFAULT true,
    "brand" TEXT,
    "supplierName" TEXT,
    "poValue" DECIMAL(18,2) NOT NULL,
    "dpPercentage" DECIMAL(5,2) NOT NULL DEFAULT 20,
    "mosTargetDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "purchaseOrderId" TEXT,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "po_payment_terms" (
    "id" TEXT NOT NULL,
    "purchaseOrderItemId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "label" TEXT NOT NULL,
    "percentage" DECIMAL(7,4),
    "amount" DECIMAL(18,2) NOT NULL,
    "plannedDate" DATE,
    "paymentMethod" "PoPaymentMethod" NOT NULL DEFAULT 'TRANSFER',
    "status" "PoPaymentTermStatus" NOT NULL DEFAULT 'BELUM_BAYAR',
    "giroNumber" TEXT,
    "giroDueDate" DATE,
    "paidDate" DATE,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "po_payment_terms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "po_master" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "poType" "PurchaseOrderType" NOT NULL DEFAULT 'PROJECT',
    "poNumber" TEXT NOT NULL,
    "poDate" DATE NOT NULL,
    "supplierName" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "note" TEXT,
    "subtotalAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "disc1Type" "PoDiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "disc1Value" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "disc2Type" "PoDiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "disc2Value" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "disc3Type" "PoDiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "disc3Value" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "discountAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "taxMode" "PurchaseOrderTaxMode" NOT NULL DEFAULT 'NON_TAX',
    "taxPercent" DECIMAL(5,2) NOT NULL DEFAULT 11,
    "taxAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "status" "PurchaseOrderApprovalStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "rejectedReason" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "po_master_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "po_detail" (
    "id" TEXT NOT NULL,
    "purchaseOrderId" TEXT NOT NULL,
    "materialRequestItemId" TEXT,
    "materialMasterId" TEXT,
    "materialName" TEXT NOT NULL,
    "specification" TEXT,
    "uom" TEXT NOT NULL,
    "qty" DECIMAL(18,4) NOT NULL,
    "unitPrice" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "discountAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "budgetUnitPrice" DECIMAL(18,2),
    "budgetKind" "EstimationBudgetKind",
    "lineTotal" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "po_detail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "purchaseOrderId" TEXT,
    "paymentTermId" TEXT,
    "installmentType" TEXT,
    "overdueCycle" INTEGER NOT NULL DEFAULT 0,
    "contractBillingId" TEXT,
    "billingCycle" INTEGER,
    "budgetFpbId" TEXT,
    "estimationBudgetApprovalId" TEXT,
    "approvalStep" INTEGER,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "period_snapshots" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "snapshotName" TEXT NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "period_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "period_reopens" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "reopenedById" TEXT NOT NULL,
    "reopenedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "period_reopens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_logs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" "ActivityAction" NOT NULL,
    "entityName" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "oldValue" JSONB,
    "newValue" JSONB,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "SupplierCategory" NOT NULL DEFAULT 'MATERIAL',
    "contactPerson" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "city" TEXT,
    "npwp" TEXT,
    "bankName" TEXT,
    "bankAccountNumber" TEXT,
    "bankAccountName" TEXT,
    "defaultPaymentTermDays" INTEGER NOT NULL DEFAULT 30,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_masters" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "MaterialCategory" NOT NULL,
    "unit" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_masters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subcontractors" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "workScope" TEXT NOT NULL,
    "contactPerson" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "city" TEXT,
    "npwp" TEXT,
    "nib" TEXT,
    "bankName" TEXT,
    "bankAccountNumber" TEXT,
    "bankAccountName" TEXT,
    "defaultPaymentTermDays" INTEGER NOT NULL DEFAULT 30,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subcontractors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimation_budget_headers" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kodeBudget" TEXT NOT NULL,
    "namaPekerjaan" TEXT NOT NULL,
    "budgetKind" "EstimationBudgetKind" NOT NULL DEFAULT 'KONTRAK',
    "sourceReference" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "estimation_budget_headers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimation_budget_items" (
    "id" TEXT NOT NULL,
    "headerId" TEXT NOT NULL,
    "materialMasterId" TEXT,
    "no" TEXT NOT NULL,
    "materialName" TEXT NOT NULL,
    "specification" TEXT,
    "deskripsiTarikan" TEXT NOT NULL DEFAULT '',
    "qty" DECIMAL(18,4) NOT NULL,
    "uom" TEXT NOT NULL,
    "hargaSatuan" DECIMAL(18,2) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "estimation_budget_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimation_budget_approvals" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "status" "EstimationBudgetApprovalStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMP(3),
    "submittedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "rejectedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "estimation_budget_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_pools" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" "EstimationBudgetKind" NOT NULL,
    "code" TEXT NOT NULL,
    "sourceReference" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "budget_pools_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operational_document_counters" (
    "key" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "operational_document_counters_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "material_requests" (
    "id" TEXT NOT NULL,
    "requestNumber" TEXT NOT NULL,
    "formNumber" TEXT,
    "type" "MaterialRequestType" NOT NULL,
    "status" "MaterialRequestStatus" NOT NULL DEFAULT 'DRAFT',
    "projectId" TEXT,
    "budgetPool" "EstimationBudgetKind",
    "requestedById" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedById" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectedReason" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_request_approvals" (
    "id" TEXT NOT NULL,
    "materialRequestId" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "approverRole" "SystemRole" NOT NULL,
    "status" "MaterialRequestApprovalStatus" NOT NULL DEFAULT 'MENUNGGU',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_request_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_request_items" (
    "id" TEXT NOT NULL,
    "materialRequestId" TEXT NOT NULL,
    "estimationBudgetItemId" TEXT,
    "materialMasterId" TEXT,
    "materialName" TEXT NOT NULL,
    "specification" TEXT,
    "deskripsiTarikan" TEXT NOT NULL DEFAULT '',
    "uom" TEXT NOT NULL,
    "qtyRequested" DECIMAL(18,4) NOT NULL,
    "estimatedUnitPrice" DECIMAL(18,2),
    "budgetQtySnapshot" DECIMAL(18,4),
    "budgetUsedSnapshot" DECIMAL(18,4),
    "remainingQtySnapshot" DECIMAL(18,4),
    "overQty" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_request_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_fpbs" (
    "id" TEXT NOT NULL,
    "requestNumber" TEXT NOT NULL,
    "formNumber" TEXT,
    "kind" "BudgetFpbKind" NOT NULL,
    "status" "MaterialRequestStatus" NOT NULL DEFAULT 'DRAFT',
    "projectId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedById" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectedReason" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "budget_fpbs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_fpb_items" (
    "id" TEXT NOT NULL,
    "budgetFpbId" TEXT NOT NULL,
    "materialMasterId" TEXT,
    "materialCode" TEXT NOT NULL,
    "materialName" TEXT NOT NULL,
    "specification" TEXT,
    "uom" TEXT NOT NULL,
    "qtyRequested" DECIMAL(18,4) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "budget_fpb_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_fpb_approvals" (
    "id" TEXT NOT NULL,
    "budgetFpbId" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "approverRole" "SystemRole" NOT NULL,
    "status" "MaterialRequestApprovalStatus" NOT NULL DEFAULT 'MENUNGGU',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "budget_fpb_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_receipts" (
    "id" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "formNumber" TEXT,
    "projectId" TEXT NOT NULL,
    "purchaseOrderId" TEXT NOT NULL,
    "receivedDate" DATE NOT NULL,
    "notes" TEXT,
    "receivedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_receipt_items" (
    "id" TEXT NOT NULL,
    "materialReceiptId" TEXT NOT NULL,
    "purchaseOrderLineId" TEXT NOT NULL,
    "materialMasterId" TEXT,
    "materialName" TEXT NOT NULL,
    "specification" TEXT,
    "uom" TEXT NOT NULL,
    "qtyReceived" DECIMAL(18,4) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_receipt_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_stocks" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "materialMasterId" TEXT NOT NULL,
    "materialName" TEXT NOT NULL,
    "uom" TEXT NOT NULL,
    "qtyOnHand" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "qtyIn" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "qtyOut" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_stocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_stock_movements" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "materialMasterId" TEXT NOT NULL,
    "materialName" TEXT NOT NULL,
    "uom" TEXT NOT NULL,
    "qty" DECIMAL(18,4) NOT NULL,
    "source" "StockMovementSource" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "sourceNumber" TEXT NOT NULL,
    "movementDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_issues" (
    "id" TEXT NOT NULL,
    "issueNumber" TEXT NOT NULL,
    "formNumber" TEXT,
    "projectId" TEXT NOT NULL,
    "issueDate" DATE NOT NULL,
    "notes" TEXT,
    "issuedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_issue_items" (
    "id" TEXT NOT NULL,
    "materialIssueId" TEXT NOT NULL,
    "projectStockId" TEXT NOT NULL,
    "materialMasterId" TEXT,
    "materialName" TEXT NOT NULL,
    "uom" TEXT NOT NULL,
    "qtyIssued" DECIMAL(18,4) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_issue_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "projects_code_key" ON "projects"("code");

-- CreateIndex
CREATE INDEX "projects_status_idx" ON "projects"("status");

-- CreateIndex
CREATE INDEX "project_members_userId_idx" ON "project_members"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "project_members_projectId_userId_key" ON "project_members"("projectId", "userId");

-- CreateIndex
CREATE INDEX "contracts_projectId_idx" ON "contracts"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "contracts_projectId_type_name_key" ON "contracts"("projectId", "type", "name");

-- CreateIndex
CREATE INDEX "monthly_progress_plans_contractId_idx" ON "monthly_progress_plans"("contractId");

-- CreateIndex
CREATE UNIQUE INDEX "monthly_progress_plans_contractId_periodYear_periodMonth_key" ON "monthly_progress_plans"("contractId", "periodYear", "periodMonth");

-- CreateIndex
CREATE INDEX "monthly_progress_realizations_contractId_idx" ON "monthly_progress_realizations"("contractId");

-- CreateIndex
CREATE UNIQUE INDEX "monthly_progress_realizations_contractId_periodYear_periodM_key" ON "monthly_progress_realizations"("contractId", "periodYear", "periodMonth");

-- CreateIndex
CREATE INDEX "contract_billings_contractId_periodYear_periodMonth_idx" ON "contract_billings"("contractId", "periodYear", "periodMonth");

-- CreateIndex
CREATE INDEX "contract_billings_status_idx" ON "contract_billings"("status");

-- CreateIndex
CREATE INDEX "contract_billings_dueDate_idx" ON "contract_billings"("dueDate");

-- CreateIndex
CREATE INDEX "divisions_projectId_idx" ON "divisions"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "divisions_projectId_code_key" ON "divisions"("projectId", "code");

-- CreateIndex
CREATE INDEX "material_budget_items_divisionId_idx" ON "material_budget_items"("divisionId");

-- CreateIndex
CREATE UNIQUE INDEX "material_budget_items_projectId_itemCode_key" ON "material_budget_items"("projectId", "itemCode");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_purchaseOrderId_key" ON "purchase_order_items"("purchaseOrderId");

-- CreateIndex
CREATE INDEX "purchase_order_items_budgetItemId_idx" ON "purchase_order_items"("budgetItemId");

-- CreateIndex
CREATE INDEX "purchase_order_items_poNumber_idx" ON "purchase_order_items"("poNumber");

-- CreateIndex
CREATE INDEX "purchase_order_items_mosTargetDate_idx" ON "purchase_order_items"("mosTargetDate");

-- CreateIndex
CREATE INDEX "po_payment_terms_purchaseOrderItemId_sortOrder_idx" ON "po_payment_terms"("purchaseOrderItemId", "sortOrder");

-- CreateIndex
CREATE INDEX "po_payment_terms_status_idx" ON "po_payment_terms"("status");

-- CreateIndex
CREATE INDEX "po_payment_terms_plannedDate_idx" ON "po_payment_terms"("plannedDate");

-- CreateIndex
CREATE INDEX "po_payment_terms_giroDueDate_idx" ON "po_payment_terms"("giroDueDate");

-- CreateIndex
CREATE UNIQUE INDEX "po_master_poNumber_key" ON "po_master"("poNumber");

-- CreateIndex
CREATE INDEX "po_master_projectId_poDate_idx" ON "po_master"("projectId", "poDate");

-- CreateIndex
CREATE INDEX "po_master_status_idx" ON "po_master"("status");

-- CreateIndex
CREATE INDEX "po_detail_purchaseOrderId_idx" ON "po_detail"("purchaseOrderId");

-- CreateIndex
CREATE INDEX "po_detail_materialRequestItemId_idx" ON "po_detail"("materialRequestItemId");

-- CreateIndex
CREATE INDEX "notifications_userId_isRead_idx" ON "notifications"("userId", "isRead");

-- CreateIndex
CREATE INDEX "notifications_projectId_idx" ON "notifications"("projectId");

-- CreateIndex
CREATE INDEX "notifications_createdAt_idx" ON "notifications"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_userId_paymentTermId_overdueCycle_key" ON "notifications"("userId", "paymentTermId", "overdueCycle");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_userId_contractBillingId_billingCycle_key" ON "notifications"("userId", "contractBillingId", "billingCycle");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_userId_budgetFpbId_approvalStep_key" ON "notifications"("userId", "budgetFpbId", "approvalStep");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_userId_estimationBudgetApprovalId_approvalSte_key" ON "notifications"("userId", "estimationBudgetApprovalId", "approvalStep");

-- CreateIndex
CREATE INDEX "period_snapshots_projectId_periodYear_periodMonth_idx" ON "period_snapshots"("projectId", "periodYear", "periodMonth");

-- CreateIndex
CREATE UNIQUE INDEX "period_snapshots_projectId_snapshotName_key" ON "period_snapshots"("projectId", "snapshotName");

-- CreateIndex
CREATE INDEX "period_reopens_projectId_periodYear_periodMonth_idx" ON "period_reopens"("projectId", "periodYear", "periodMonth");

-- CreateIndex
CREATE INDEX "activity_logs_entityName_entityId_idx" ON "activity_logs"("entityName", "entityId");

-- CreateIndex
CREATE INDEX "activity_logs_userId_idx" ON "activity_logs"("userId");

-- CreateIndex
CREATE INDEX "activity_logs_createdAt_idx" ON "activity_logs"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_code_key" ON "suppliers"("code");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_name_key" ON "suppliers"("name");

-- CreateIndex
CREATE INDEX "suppliers_isActive_name_idx" ON "suppliers"("isActive", "name");

-- CreateIndex
CREATE INDEX "suppliers_category_idx" ON "suppliers"("category");

-- CreateIndex
CREATE UNIQUE INDEX "material_masters_code_key" ON "material_masters"("code");

-- CreateIndex
CREATE INDEX "material_masters_category_name_idx" ON "material_masters"("category", "name");

-- CreateIndex
CREATE INDEX "material_masters_name_idx" ON "material_masters"("name");

-- CreateIndex
CREATE UNIQUE INDEX "subcontractors_code_key" ON "subcontractors"("code");

-- CreateIndex
CREATE UNIQUE INDEX "subcontractors_name_key" ON "subcontractors"("name");

-- CreateIndex
CREATE INDEX "subcontractors_isActive_name_idx" ON "subcontractors"("isActive", "name");

-- CreateIndex
CREATE INDEX "estimation_budget_headers_projectId_sortOrder_idx" ON "estimation_budget_headers"("projectId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "estimation_budget_headers_projectId_kodeBudget_key" ON "estimation_budget_headers"("projectId", "kodeBudget");

-- CreateIndex
CREATE INDEX "estimation_budget_items_headerId_sortOrder_idx" ON "estimation_budget_items"("headerId", "sortOrder");

-- CreateIndex
CREATE INDEX "estimation_budget_items_materialMasterId_idx" ON "estimation_budget_items"("materialMasterId");

-- CreateIndex
CREATE UNIQUE INDEX "estimation_budget_items_headerId_no_key" ON "estimation_budget_items"("headerId", "no");

-- CreateIndex
CREATE UNIQUE INDEX "estimation_budget_approvals_projectId_key" ON "estimation_budget_approvals"("projectId");

-- CreateIndex
CREATE INDEX "estimation_budget_approvals_status_idx" ON "estimation_budget_approvals"("status");

-- CreateIndex
CREATE INDEX "budget_pools_projectId_kind_idx" ON "budget_pools"("projectId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "budget_pools_projectId_kind_code_key" ON "budget_pools"("projectId", "kind", "code");

-- CreateIndex
CREATE UNIQUE INDEX "material_requests_requestNumber_key" ON "material_requests"("requestNumber");

-- CreateIndex
CREATE INDEX "material_requests_type_status_idx" ON "material_requests"("type", "status");

-- CreateIndex
CREATE INDEX "material_requests_status_createdAt_idx" ON "material_requests"("status", "createdAt");

-- CreateIndex
CREATE INDEX "material_requests_projectId_idx" ON "material_requests"("projectId");

-- CreateIndex
CREATE INDEX "material_requests_requestedById_idx" ON "material_requests"("requestedById");

-- CreateIndex
CREATE UNIQUE INDEX "material_requests_projectId_formNumber_key" ON "material_requests"("projectId", "formNumber");

-- CreateIndex
CREATE INDEX "material_request_approvals_materialRequestId_status_idx" ON "material_request_approvals"("materialRequestId", "status");

-- CreateIndex
CREATE INDEX "material_request_approvals_decidedById_idx" ON "material_request_approvals"("decidedById");

-- CreateIndex
CREATE UNIQUE INDEX "material_request_approvals_materialRequestId_step_key" ON "material_request_approvals"("materialRequestId", "step");

-- CreateIndex
CREATE INDEX "material_request_items_materialRequestId_sortOrder_idx" ON "material_request_items"("materialRequestId", "sortOrder");

-- CreateIndex
CREATE INDEX "material_request_items_estimationBudgetItemId_idx" ON "material_request_items"("estimationBudgetItemId");

-- CreateIndex
CREATE INDEX "material_request_items_materialMasterId_idx" ON "material_request_items"("materialMasterId");

-- CreateIndex
CREATE UNIQUE INDEX "budget_fpbs_requestNumber_key" ON "budget_fpbs"("requestNumber");

-- CreateIndex
CREATE INDEX "budget_fpbs_kind_status_idx" ON "budget_fpbs"("kind", "status");

-- CreateIndex
CREATE INDEX "budget_fpbs_kind_createdAt_idx" ON "budget_fpbs"("kind", "createdAt");

-- CreateIndex
CREATE INDEX "budget_fpbs_projectId_idx" ON "budget_fpbs"("projectId");

-- CreateIndex
CREATE INDEX "budget_fpbs_requestedById_idx" ON "budget_fpbs"("requestedById");

-- CreateIndex
CREATE UNIQUE INDEX "budget_fpbs_projectId_formNumber_key" ON "budget_fpbs"("projectId", "formNumber");

-- CreateIndex
CREATE INDEX "budget_fpb_items_budgetFpbId_sortOrder_idx" ON "budget_fpb_items"("budgetFpbId", "sortOrder");

-- CreateIndex
CREATE INDEX "budget_fpb_items_materialMasterId_idx" ON "budget_fpb_items"("materialMasterId");

-- CreateIndex
CREATE INDEX "budget_fpb_approvals_budgetFpbId_status_idx" ON "budget_fpb_approvals"("budgetFpbId", "status");

-- CreateIndex
CREATE INDEX "budget_fpb_approvals_decidedById_idx" ON "budget_fpb_approvals"("decidedById");

-- CreateIndex
CREATE UNIQUE INDEX "budget_fpb_approvals_budgetFpbId_step_key" ON "budget_fpb_approvals"("budgetFpbId", "step");

-- CreateIndex
CREATE UNIQUE INDEX "material_receipts_receiptNumber_key" ON "material_receipts"("receiptNumber");

-- CreateIndex
CREATE INDEX "material_receipts_projectId_receivedDate_idx" ON "material_receipts"("projectId", "receivedDate");

-- CreateIndex
CREATE INDEX "material_receipts_purchaseOrderId_idx" ON "material_receipts"("purchaseOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "material_receipts_projectId_formNumber_key" ON "material_receipts"("projectId", "formNumber");

-- CreateIndex
CREATE INDEX "material_receipt_items_materialReceiptId_sortOrder_idx" ON "material_receipt_items"("materialReceiptId", "sortOrder");

-- CreateIndex
CREATE INDEX "material_receipt_items_purchaseOrderLineId_idx" ON "material_receipt_items"("purchaseOrderLineId");

-- CreateIndex
CREATE INDEX "material_receipt_items_materialMasterId_idx" ON "material_receipt_items"("materialMasterId");

-- CreateIndex
CREATE INDEX "project_stocks_projectId_materialName_idx" ON "project_stocks"("projectId", "materialName");

-- CreateIndex
CREATE UNIQUE INDEX "project_stocks_projectId_materialMasterId_uom_key" ON "project_stocks"("projectId", "materialMasterId", "uom");

-- CreateIndex
CREATE INDEX "project_stock_movements_projectId_movementDate_idx" ON "project_stock_movements"("projectId", "movementDate");

-- CreateIndex
CREATE INDEX "project_stock_movements_source_sourceId_idx" ON "project_stock_movements"("source", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "material_issues_issueNumber_key" ON "material_issues"("issueNumber");

-- CreateIndex
CREATE INDEX "material_issues_projectId_issueDate_idx" ON "material_issues"("projectId", "issueDate");

-- CreateIndex
CREATE UNIQUE INDEX "material_issues_projectId_formNumber_key" ON "material_issues"("projectId", "formNumber");

-- CreateIndex
CREATE INDEX "material_issue_items_materialIssueId_sortOrder_idx" ON "material_issue_items"("materialIssueId", "sortOrder");

-- CreateIndex
CREATE INDEX "material_issue_items_projectStockId_idx" ON "material_issue_items"("projectStockId");

-- CreateIndex
CREATE INDEX "material_issue_items_materialMasterId_idx" ON "material_issue_items"("materialMasterId");

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_progress_plans" ADD CONSTRAINT "monthly_progress_plans_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_progress_realizations" ADD CONSTRAINT "monthly_progress_realizations_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_billings" ADD CONSTRAINT "contract_billings_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "divisions" ADD CONSTRAINT "divisions_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_budget_items" ADD CONSTRAINT "material_budget_items_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_budget_items" ADD CONSTRAINT "material_budget_items_divisionId_fkey" FOREIGN KEY ("divisionId") REFERENCES "divisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_budgetItemId_fkey" FOREIGN KEY ("budgetItemId") REFERENCES "material_budget_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "po_master"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "po_payment_terms" ADD CONSTRAINT "po_payment_terms_purchaseOrderItemId_fkey" FOREIGN KEY ("purchaseOrderItemId") REFERENCES "purchase_order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "po_master" ADD CONSTRAINT "po_master_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "po_detail" ADD CONSTRAINT "po_detail_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "po_master"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_paymentTermId_fkey" FOREIGN KEY ("paymentTermId") REFERENCES "po_payment_terms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_contractBillingId_fkey" FOREIGN KEY ("contractBillingId") REFERENCES "contract_billings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_budgetFpbId_fkey" FOREIGN KEY ("budgetFpbId") REFERENCES "budget_fpbs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_estimationBudgetApprovalId_fkey" FOREIGN KEY ("estimationBudgetApprovalId") REFERENCES "estimation_budget_approvals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_snapshots" ADD CONSTRAINT "period_snapshots_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_snapshots" ADD CONSTRAINT "period_snapshots_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_reopens" ADD CONSTRAINT "period_reopens_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_reopens" ADD CONSTRAINT "period_reopens_reopenedById_fkey" FOREIGN KEY ("reopenedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimation_budget_headers" ADD CONSTRAINT "estimation_budget_headers_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimation_budget_items" ADD CONSTRAINT "estimation_budget_items_headerId_fkey" FOREIGN KEY ("headerId") REFERENCES "estimation_budget_headers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimation_budget_items" ADD CONSTRAINT "estimation_budget_items_materialMasterId_fkey" FOREIGN KEY ("materialMasterId") REFERENCES "material_masters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimation_budget_approvals" ADD CONSTRAINT "estimation_budget_approvals_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimation_budget_approvals" ADD CONSTRAINT "estimation_budget_approvals_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimation_budget_approvals" ADD CONSTRAINT "estimation_budget_approvals_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_pools" ADD CONSTRAINT "budget_pools_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_requests" ADD CONSTRAINT "material_requests_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_requests" ADD CONSTRAINT "material_requests_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_requests" ADD CONSTRAINT "material_requests_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_requests" ADD CONSTRAINT "material_requests_rejectedById_fkey" FOREIGN KEY ("rejectedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_request_approvals" ADD CONSTRAINT "material_request_approvals_materialRequestId_fkey" FOREIGN KEY ("materialRequestId") REFERENCES "material_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_request_approvals" ADD CONSTRAINT "material_request_approvals_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_request_items" ADD CONSTRAINT "material_request_items_materialRequestId_fkey" FOREIGN KEY ("materialRequestId") REFERENCES "material_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_request_items" ADD CONSTRAINT "material_request_items_estimationBudgetItemId_fkey" FOREIGN KEY ("estimationBudgetItemId") REFERENCES "estimation_budget_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_request_items" ADD CONSTRAINT "material_request_items_materialMasterId_fkey" FOREIGN KEY ("materialMasterId") REFERENCES "material_masters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_fpbs" ADD CONSTRAINT "budget_fpbs_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_fpbs" ADD CONSTRAINT "budget_fpbs_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_fpbs" ADD CONSTRAINT "budget_fpbs_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_fpbs" ADD CONSTRAINT "budget_fpbs_rejectedById_fkey" FOREIGN KEY ("rejectedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_fpb_items" ADD CONSTRAINT "budget_fpb_items_budgetFpbId_fkey" FOREIGN KEY ("budgetFpbId") REFERENCES "budget_fpbs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_fpb_items" ADD CONSTRAINT "budget_fpb_items_materialMasterId_fkey" FOREIGN KEY ("materialMasterId") REFERENCES "material_masters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_fpb_approvals" ADD CONSTRAINT "budget_fpb_approvals_budgetFpbId_fkey" FOREIGN KEY ("budgetFpbId") REFERENCES "budget_fpbs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_fpb_approvals" ADD CONSTRAINT "budget_fpb_approvals_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_receipts" ADD CONSTRAINT "material_receipts_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_receipts" ADD CONSTRAINT "material_receipts_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "po_master"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_receipts" ADD CONSTRAINT "material_receipts_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_receipt_items" ADD CONSTRAINT "material_receipt_items_materialReceiptId_fkey" FOREIGN KEY ("materialReceiptId") REFERENCES "material_receipts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_receipt_items" ADD CONSTRAINT "material_receipt_items_purchaseOrderLineId_fkey" FOREIGN KEY ("purchaseOrderLineId") REFERENCES "po_detail"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_receipt_items" ADD CONSTRAINT "material_receipt_items_materialMasterId_fkey" FOREIGN KEY ("materialMasterId") REFERENCES "material_masters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_stocks" ADD CONSTRAINT "project_stocks_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_stocks" ADD CONSTRAINT "project_stocks_materialMasterId_fkey" FOREIGN KEY ("materialMasterId") REFERENCES "material_masters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_stock_movements" ADD CONSTRAINT "project_stock_movements_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_stock_movements" ADD CONSTRAINT "project_stock_movements_materialMasterId_fkey" FOREIGN KEY ("materialMasterId") REFERENCES "material_masters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_issues" ADD CONSTRAINT "material_issues_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_issues" ADD CONSTRAINT "material_issues_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_issue_items" ADD CONSTRAINT "material_issue_items_materialIssueId_fkey" FOREIGN KEY ("materialIssueId") REFERENCES "material_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_issue_items" ADD CONSTRAINT "material_issue_items_projectStockId_fkey" FOREIGN KEY ("projectStockId") REFERENCES "project_stocks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_issue_items" ADD CONSTRAINT "material_issue_items_materialMasterId_fkey" FOREIGN KEY ("materialMasterId") REFERENCES "material_masters"("id") ON DELETE SET NULL ON UPDATE CASCADE;
