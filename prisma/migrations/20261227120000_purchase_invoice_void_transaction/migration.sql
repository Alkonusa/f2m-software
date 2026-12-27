-- Nota Beli fix: alasan void + Transaction Time (SRS 3.5) pada PurchaseInvoice.
ALTER TABLE "purchase_invoices" ADD COLUMN "voidReason" TEXT;
ALTER TABLE "purchase_invoices" ADD COLUMN "transactionAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
