-- FPMP DIPOSTING tidak dapat dihapus lapangan; koreksi hanya lewat permohonan revisi ke ADMIN.
-- Slot revisi terakhir disimpan pada MaterialIssue; riwayat keputusan lengkap tetap di ActivityLog.
CREATE TYPE "MaterialIssueRevisionStatus" AS ENUM ('MENUNGGU', 'DISETUJUI', 'DITOLAK');

ALTER TABLE "material_issues" ADD COLUMN "revisionStatus" "MaterialIssueRevisionStatus";
ALTER TABLE "material_issues" ADD COLUMN "revisionReason" TEXT;
ALTER TABLE "material_issues" ADD COLUMN "revisionRequestedById" TEXT;
ALTER TABLE "material_issues" ADD COLUMN "revisionRequestedAt" TIMESTAMP(3);
ALTER TABLE "material_issues" ADD COLUMN "revisionReviewedById" TEXT;
ALTER TABLE "material_issues" ADD COLUMN "revisionReviewedAt" TIMESTAMP(3);
ALTER TABLE "material_issues" ADD COLUMN "revisionReviewNote" TEXT;

ALTER TABLE "material_issues" ADD CONSTRAINT "material_issues_revisionRequestedById_fkey"
  FOREIGN KEY ("revisionRequestedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "material_issues" ADD CONSTRAINT "material_issues_revisionReviewedById_fkey"
  FOREIGN KEY ("revisionReviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
