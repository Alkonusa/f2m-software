-- Laporan Material Price: pencarian baris PO berdasarkan material master.
CREATE INDEX "po_detail_materialMasterId_idx" ON "po_detail"("materialMasterId");
