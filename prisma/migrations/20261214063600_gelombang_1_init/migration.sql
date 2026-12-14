-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "SystemRole" AS ENUM ('ADMIN', 'DIREKSI', 'LAPANGAN', 'PURCHASING', 'KEUANGAN');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('PERENCANAAN', 'AKTIF', 'DITUNDA', 'SELESAI', 'ARSIP');

-- CreateEnum
CREATE TYPE "ContractType" AS ENUM ('UTAMA', 'ADDENDUM');

-- CreateEnum
CREATE TYPE "PaymentType" AS ENUM ('DP', 'PELUNASAN');

-- CreateEnum
CREATE TYPE "ActivityAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "SystemRole" NOT NULL DEFAULT 'LAPANGAN',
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
    "approvalLeadDays" INTEGER NOT NULL DEFAULT 20,
    "poLeadDays" INTEGER NOT NULL DEFAULT 18,
    "dpLeadDays" INTEGER NOT NULL DEFAULT 15,
    "giroLeadDays" INTEGER NOT NULL DEFAULT 2,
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
    "settlementTermDays" INTEGER NOT NULL DEFAULT 30,
    "productionLeadDays" INTEGER NOT NULL DEFAULT 0,
    "mosTargetDate" DATE,
    "maxApprovalDate" DATE,
    "maxPoDate" DATE,
    "dpDueDate" DATE,
    "giroDate" DATE,
    "settlementDueDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_out_schedules" (
    "id" TEXT NOT NULL,
    "purchaseOrderItemId" TEXT NOT NULL,
    "paymentType" "PaymentType" NOT NULL,
    "dueDate" DATE,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "isPaid" BOOLEAN NOT NULL DEFAULT false,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cash_out_schedules_pkey" PRIMARY KEY ("id")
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
CREATE INDEX "divisions_projectId_idx" ON "divisions"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "divisions_projectId_code_key" ON "divisions"("projectId", "code");

-- CreateIndex
CREATE INDEX "material_budget_items_divisionId_idx" ON "material_budget_items"("divisionId");

-- CreateIndex
CREATE UNIQUE INDEX "material_budget_items_projectId_itemCode_key" ON "material_budget_items"("projectId", "itemCode");

-- CreateIndex
CREATE INDEX "purchase_order_items_budgetItemId_idx" ON "purchase_order_items"("budgetItemId");

-- CreateIndex
CREATE INDEX "purchase_order_items_poNumber_idx" ON "purchase_order_items"("poNumber");

-- CreateIndex
CREATE INDEX "purchase_order_items_mosTargetDate_idx" ON "purchase_order_items"("mosTargetDate");

-- CreateIndex
CREATE INDEX "cash_out_schedules_periodYear_periodMonth_idx" ON "cash_out_schedules"("periodYear", "periodMonth");

-- CreateIndex
CREATE UNIQUE INDEX "cash_out_schedules_purchaseOrderItemId_paymentType_key" ON "cash_out_schedules"("purchaseOrderItemId", "paymentType");

-- CreateIndex
CREATE INDEX "period_snapshots_projectId_periodYear_periodMonth_idx" ON "period_snapshots"("projectId", "periodYear", "periodMonth");

-- CreateIndex
CREATE UNIQUE INDEX "period_snapshots_projectId_snapshotName_key" ON "period_snapshots"("projectId", "snapshotName");

-- CreateIndex
CREATE INDEX "activity_logs_entityName_entityId_idx" ON "activity_logs"("entityName", "entityId");

-- CreateIndex
CREATE INDEX "activity_logs_userId_idx" ON "activity_logs"("userId");

-- CreateIndex
CREATE INDEX "activity_logs_createdAt_idx" ON "activity_logs"("createdAt");

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_progress_plans" ADD CONSTRAINT "monthly_progress_plans_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "divisions" ADD CONSTRAINT "divisions_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_budget_items" ADD CONSTRAINT "material_budget_items_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_budget_items" ADD CONSTRAINT "material_budget_items_divisionId_fkey" FOREIGN KEY ("divisionId") REFERENCES "divisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_budgetItemId_fkey" FOREIGN KEY ("budgetItemId") REFERENCES "material_budget_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_out_schedules" ADD CONSTRAINT "cash_out_schedules_purchaseOrderItemId_fkey" FOREIGN KEY ("purchaseOrderItemId") REFERENCES "purchase_order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_snapshots" ADD CONSTRAINT "period_snapshots_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_snapshots" ADD CONSTRAINT "period_snapshots_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
