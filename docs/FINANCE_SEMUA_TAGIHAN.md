# Finance → Semua Tagihan & Pengingat Jatuh Tempo H+2

Ditambahkan: 2026-12-19

## Ringkasan

Halaman read-only lintas proyek untuk memantau seluruh `ContractBilling`
(tagihan kontrak): status pengajuan/pembayaran, jatuh tempo, overdue, dan
ringkasan per proyek. Halaman ini melengkapi **Semua PO** di grup Finance dan
menautkan setiap baris ke tab penagihan workspace proyek. Selain itu, cron
harian mengirim notifikasi **H+2 setelah jatuh tempo** kepada **PIC Proyek**
bila tagihan belum dibayar/diinput lunas oleh KEUANGAN.

## Halaman

- Route: `/finance/tagihan` (`src/app/finance/tagihan/page.tsx`).
- Komponen: `src/components/finance/finance-billing-view.tsx`.
- Fitur:
  - 4 KPI: Total Nilai Tagihan, Sudah Dibayar, Outstanding, Overdue.
  - Filter proyek, status (`SEMUA`/`DRAFT`/`DIAJUKAN`/`OVERDUE`/`LUNAS`),
    rentang jatuh tempo, dan pencarian invoice/kontrak/proyek.
  - Tabel: No. Invoice, Proyek, Kontrak, Periode, Tanggal Ajukan, Jatuh Tempo
    (+ label H±), Tanggal Bayar, Nominal, Progres Ditagih, Status, Aksi.
  - Tombol **Export Excel** dan paginasi.
  - Aksi **Lihat Tagihan** menuju `/projects/[id]?tab=billing` (tidak ada aksi
    tulis di halaman ini).
- Navigasi: item **Semua Tagihan** pada grup Finance
  (`src/lib/app-navigation.ts`).

## RBAC

- Role yang boleh membuka: `ADMIN`, `DIREKSI`, `KEUANGAN`, `PIC_PROYEK`
  (`FINANCE_BILLING_ROLES` di `src/lib/roles.ts`).
- `ADMIN`/`DIREKSI` melihat seluruh proyek; `KEUANGAN`/`PIC_PROYEK` dibatasi
  `ProjectMember` (scoping di service dan halaman).
- `PM_PROYEK`, `PURCHASING`, dan role lainnya ditolak halaman maupun API.
- DIREKSI read-only termasuk export.

## Kalkulasi murni (`src/core/engine/financeBilling.ts`)

- `daysUntilDue(dueDate, today)`.
- `billingDisplayStatus` → `DRAFT`/`DIAJUKAN`/`OVERDUE`/`LUNAS`
  (`LUNAS` menang; `OVERDUE` bila belum dibayar dan jatuh tempo lewat).
- `summarizeFinanceBilling` → total, dibayar, outstanding, overdue
  (jumlah & nominal).
- `summarizeFinanceBillingByProject` untuk sheet Excel kedua.
- `compareFinanceBillingRows` → belum lunas dulu, jatuh tempo terdekat,
  tanggal kosong terakhir.
- Semua nominal `decimal.js`, tanggal `date-fns`.

## Service & API

- Service: `src/server/services/financeBillingService.ts`
  (`listFinanceBillings`, `collectFinanceBillings`) dengan
  `authorizeGlobalAccess(userId, FINANCE_BILLING_ROLES)`.
- DTO: `FinanceBillingPageDTO` berisi `rows`, `kpis`, `projectSummaries`,
  `filters`, `today`, `pagination`, `generatedAt`.

| Metode & Rute | Kegunaan |
| --- | --- |
| `GET /api/finance/tagihan` | Daftar + KPI + filter + paginasi |
| `GET /api/finance/tagihan/export` | Excel `.xlsx` dua sheet |

Filter query: `projectId`, `status`, `dateFrom`, `dateTo` (jatuh tempo), `q`,
`page`, `pageSize` (`financeBillingQuerySchema`).

## Export Excel

`src/server/export/financeBillingExcelExporter.ts`:
- Sheet **Semua Tagihan** (rincian baris terfilter).
- Sheet **Ringkasan per Proyek** (jumlah tagihan, total, dibayar, outstanding,
  overdue).

## Pengingat H+2 ke PIC Proyek

- Skema `Notification` diperluas: `purchaseOrderId`/`installmentType` nullable,
  `contractBillingId`, `billingCycle`, unique
  `[userId, contractBillingId, billingCycle]`, relasi `ContractBilling`.
- Planner murni `buildBillingDueReminderPlan` dan dispatcher
  `dispatchBillingDueReminders` di `reminderService.ts`.
- Aturan: `status != LUNAS`, `paidDate = null`, dan `daysOverdue >= 2`.
  Satu pengingat per tagihan per penerima (`billingCycle = 1`).
- Penerima: anggota proyek dengan `projectRole = PIC_PROYEK` atau role global
  `PIC_PROYEK` (user aktif).
- Cron `/api/cron/overdue-reminders` menjalankan pengingat PO dan tagihan
  sekaligus; respons memuat `paymentReminders` dan `billingReminders`.
- Lonceng notifikasi tampil untuk `KEUANGAN`, `ADMIN`, dan `PIC_PROYEK`;
  `ADMIN` monitoring read-only, pemilik notifikasi dapat menandai dibaca.
- Klik notifikasi tagihan mengarah ke `/projects/[id]?tab=billing`.

## Testing

- `src/core/engine/__tests__/financeBilling.test.ts` (6 test).
- `src/server/services/__tests__/reminderService.test.ts` (4 test pengingat
  tagihan).
- `src/components/finance/__tests__/finance-billing-view.test.tsx` (4 test).
- `src/components/layout/__tests__/notification-bell.test.tsx` (notifikasi
  tagihan PIC).

## Verifikasi 2026-12-19

- `npx prisma generate` + `npx prisma db push --accept-data-loss` sukses
  (kolom notifikasi additive).
- `npx tsc --noEmit` lulus.
- `npx vitest run` 45 file / 420 test lulus.
- `npx next build` sukses.
