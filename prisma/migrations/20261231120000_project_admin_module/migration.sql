-- Modul mandiri Admin Proyek: role ADMIN_PROYEK, perusahaan pada proyek,
-- saldo awal, pengirim, transfer kas, realisasi kas proyek (header + item).
-- Tidak menyentuh tabel modul KBS maupun cash flow yang sudah ada.

ALTER TYPE "SystemRole" ADD VALUE IF NOT EXISTS 'ADMIN_PROYEK';

ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "companyName" TEXT;

CREATE TYPE "ProjectTransferStatus" AS ENUM ('BELUM', 'DITRANSFER');
CREATE TYPE "ProjectRealizationStatus" AS ENUM ('DIAJUKAN', 'DISETUJUI', 'DITOLAK');

CREATE TABLE "project_opening_balances" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "setById" TEXT NOT NULL,
    "setAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "project_opening_balances_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "project_senders" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "project_senders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "project_cash_transfers" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "transferDate" DATE NOT NULL,
    "netAmount" DECIMAL(18,2) NOT NULL,
    "grossAmount" DECIMAL(18,2),
    "deduction" DECIMAL(18,2),
    "status" "ProjectTransferStatus" NOT NULL DEFAULT 'BELUM',
    "markedById" TEXT,
    "markedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "project_cash_transfers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "project_cash_realizations" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "project_cash_realizations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "project_cash_realization_items" (
    "id" TEXT NOT NULL,
    "realizationId" TEXT NOT NULL,
    "date" DATE,
    "accountCode" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "submittedAmount" DECIMAL(18,2) NOT NULL,
    "approvedAmount" DECIMAL(18,2),
    "notes" TEXT,
    "status" "ProjectRealizationStatus" NOT NULL DEFAULT 'DIAJUKAN',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "project_cash_realization_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "project_opening_balances_projectId_key" ON "project_opening_balances"("projectId");
CREATE UNIQUE INDEX "project_senders_name_key" ON "project_senders"("name");
CREATE INDEX "project_cash_transfers_projectId_transferDate_idx" ON "project_cash_transfers"("projectId", "transferDate");
CREATE INDEX "project_cash_realizations_projectId_periodStart_periodEnd_idx" ON "project_cash_realizations"("projectId", "periodStart", "periodEnd");
CREATE INDEX "project_cash_realization_items_realizationId_idx" ON "project_cash_realization_items"("realizationId");
CREATE INDEX "project_cash_realization_items_status_idx" ON "project_cash_realization_items"("status");

ALTER TABLE "project_opening_balances" ADD CONSTRAINT "project_opening_balances_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_opening_balances" ADD CONSTRAINT "project_opening_balances_setById_fkey" FOREIGN KEY ("setById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "project_cash_transfers" ADD CONSTRAINT "project_cash_transfers_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_cash_transfers" ADD CONSTRAINT "project_cash_transfers_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "project_senders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "project_cash_transfers" ADD CONSTRAINT "project_cash_transfers_markedById_fkey" FOREIGN KEY ("markedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "project_cash_realizations" ADD CONSTRAINT "project_cash_realizations_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_cash_realizations" ADD CONSTRAINT "project_cash_realizations_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "project_cash_realization_items" ADD CONSTRAINT "project_cash_realization_items_realizationId_fkey" FOREIGN KEY ("realizationId") REFERENCES "project_cash_realizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_cash_realization_items" ADD CONSTRAINT "project_cash_realization_items_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
