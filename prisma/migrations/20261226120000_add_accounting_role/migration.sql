-- Tambah role ACCOUNTING (Admin Accounting) untuk tab Accounting > Nota Beli.
ALTER TYPE "SystemRole" ADD VALUE IF NOT EXISTS 'ACCOUNTING';
