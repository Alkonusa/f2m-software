-- CreateIndex
CREATE INDEX "activity_logs_entityName_entityId_createdAt_idx" ON "activity_logs"("entityName", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "estimation_budget_headers_projectId_idx" ON "estimation_budget_headers"("projectId");

-- CreateIndex
CREATE INDEX "material_budget_items_projectId_idx" ON "material_budget_items"("projectId");

-- CreateIndex
CREATE INDEX "notifications_projectId_createdAt_idx" ON "notifications"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "po_detail_purchaseOrderId_sortOrder_idx" ON "po_detail"("purchaseOrderId", "sortOrder");

-- CreateIndex
CREATE INDEX "po_payment_terms_status_plannedDate_idx" ON "po_payment_terms"("status", "plannedDate");

-- CreateIndex
CREATE INDEX "project_stocks_projectId_uom_idx" ON "project_stocks"("projectId", "uom");
