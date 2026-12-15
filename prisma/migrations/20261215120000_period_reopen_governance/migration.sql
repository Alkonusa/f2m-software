-- GELOMBANG GOVERNANCE: prosedur darurat buka kembali periode (Re-open Period).
-- Snapshot periode tetap immutable; tabel ini mencatat alasan & pelaku pembukaan kembali.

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

CREATE INDEX "period_reopens_projectId_periodYear_periodMonth_idx" ON "period_reopens"("projectId", "periodYear", "periodMonth");

ALTER TABLE "period_reopens" ADD CONSTRAINT "period_reopens_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "period_reopens" ADD CONSTRAINT "period_reopens_reopenedById_fkey" FOREIGN KEY ("reopenedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
