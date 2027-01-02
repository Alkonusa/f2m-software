-- Modul KBS (Kas Proyek Mingguan) — tabel dan enum baru.
-- Tabel: kbs_submissions, kbs_items, kbs_histories, kbs_counters, kbs_activity_logs.
-- Tidak ada tabel CashFlow*; KBS memakai Project utama (FK Restrict).

CREATE TYPE "KbsStatus" AS ENUM ('DRAFT', 'MENUNGGU_KEUANGAN', 'DITOLAK_KEUANGAN', 'DIAJUKAN_QS', 'TIDAK_DISETUJUI_QS', 'DISETUJUI_QS', 'DISETUJUI_DIREKSI');
CREATE TYPE "KbsDecision" AS ENUM ('DISETUJUI', 'DITOLAK');
CREATE TYPE "KbsTransferSource" AS ENUM ('SMEP', 'BU_LULUK', 'BU_REGINA', 'KANTOR');
CREATE TYPE "KbsRole" AS ENUM ('SUPERADMIN', 'ADMIN_PROYEK', 'KEUANGAN', 'QS', 'DIREKSI');

CREATE TABLE "kbs_submissions" (
    "id" TEXT NOT NULL,
    "number" TEXT,
    "projectId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "clientRequestId" TEXT,
    "createdById" TEXT,
    "createdByName" TEXT,
    "date" DATE NOT NULL,
    "status" "KbsStatus" NOT NULL DEFAULT 'DRAFT',
    "qsNote" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kbs_submissions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "kbs_items" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "keterangan" TEXT NOT NULL,
    "nominal" DECIMAL(18,2) NOT NULL,
    "keputusan" "KbsDecision",
    "sumberTransfer" "KbsTransferSource",
    "urutan" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "kbs_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "kbs_histories" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kbs_histories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "kbs_counters" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "seq" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "kbs_counters_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "kbs_activity_logs" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT,
    "actorId" TEXT,
    "actorName" TEXT,
    "actorRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kbs_activity_logs_pkey" PRIMARY KEY ("id")
);

-- Unik + dialokasi atomik
CREATE UNIQUE INDEX "kbs_submissions_number_key" ON "kbs_submissions"("number");
CREATE UNIQUE INDEX "kbs_submissions_clientRequestId_key" ON "kbs_submissions"("clientRequestId");

CREATE INDEX "kbs_submissions_status_idx" ON "kbs_submissions"("status");
CREATE INDEX "kbs_submissions_createdAt_idx" ON "kbs_submissions"("createdAt");
CREATE INDEX "kbs_items_submissionId_idx" ON "kbs_items"("submissionId");
CREATE INDEX "kbs_histories_submissionId_idx" ON "kbs_histories"("submissionId");
CREATE INDEX "kbs_activity_logs_submissionId_idx" ON "kbs_activity_logs"("submissionId");

-- Relasi
ALTER TABLE "kbs_submissions" ADD CONSTRAINT "kbs_submissions_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "kbs_items" ADD CONSTRAINT "kbs_items_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "kbs_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "kbs_histories" ADD CONSTRAINT "kbs_histories_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "kbs_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "kbs_activity_logs" ADD CONSTRAINT "kbs_activity_logs_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "kbs_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
