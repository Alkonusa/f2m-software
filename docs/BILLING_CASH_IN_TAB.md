# Tab Penagihan & Cash In (`/projects/[id]`)

Dokumen ini mencatat tab ke-5 **Penagihan & Cash In** pada workspace proyek.
Tanggal pengerjaan: **2026-12-18** (diperbarui dengan modul `ContractBilling`).

## 1. Ringkasan Perubahan

| File | Perubahan | Alasan teknis |
| --- | --- | --- |
| `prisma/schema.prisma` | Enum `BillingMethod`/`ContractBillingStatus`, field penagihan pada `Contract`, model `ContractBilling`. | Menyimpan tagihan (invoice/BAPP), jatuh tempo, dan pembayaran secara additive. |
| `src/core/engine/billingKpi.ts` | **Baru.** `buildBillingKpi` menghitung 4 KPI + matriks 6 baris. | Agregasi murni dengan `decimal.js`, dapat diuji tanpa React/Prisma. |
| `src/core/engine/billingMatrix.ts` | Tambah `submittedPeriod`/`paidPeriod` opsional. | Pengajuan dan pembayaran bisa jatuh di bulan berbeda (Cash Gap). |
| `src/server/services/billingService.ts` | **Baru.** List/create/mark-paid/delete `ContractBilling` + DTO + `ActivityLog`. | Satu modul service untuk penagihan. |
| `src/server/validation/billing.ts` | **Baru.** Skema Zod action billing. | Validasi input API. |
| `src/app/api/projects/[id]/billings/route.ts` | **Baru.** `GET` daftar + `POST` action. | Endpoint tab penagihan. |
| `src/components/projects/billing-tab.tsx` | KPI, grafik, matriks, daftar tagihan, tombol aksi. | UI tab ke-5. |
| `src/components/projects/billing-dialogs.tsx` | **Baru.** Dialog Ajukan Tagihan & Catat Pembayaran. | Form aksi dengan validasi/loading. |
| `src/components/projects/contract-dialog.tsx` | Input metode penagihan, TOP, periode retensi. | Konfigurasi penagihan per kontrak. |
| `src/components/projects/project-workspace.tsx` | Prop `billings` + render `BillingTab`. | Integrasi tab ke-5. |
| `src/app/projects/[id]/page.tsx` | Memuat daftar billing server-side. | Data awal tab. |

## 2. Skema Database (additive)

```prisma
enum BillingMethod { PROGRES_BULANAN TERMIN_MILESTONE }
enum ContractBillingStatus { DRAFT DIAJUKAN LUNAS }

model Contract {
  billingMethod         BillingMethod @default(PROGRES_BULANAN)
  billingTopDays        Int           @default(30)
  retentionPeriodMonths Int?
  billings              ContractBilling[]
}

model ContractBilling {
  id            String                @id @default(cuid())
  contractId    String
  periodYear    Int
  periodMonth   Int
  invoiceNumber String
  submittedDate DateTime              @db.Date
  dueDate       DateTime              @db.Date
  paidDate      DateTime?             @db.Date
  amountNetto   Decimal               @db.Decimal(18, 2)
  billedProgressPct Decimal?          @db.Decimal(7, 4)
  status        ContractBillingStatus @default(DIAJUKAN)
  notes         String?
  createdAt     DateTime              @default(now())
  updatedAt     DateTime              @updatedAt

  contract Contract @relation(fields: [contractId], references: [id], onDelete: Cascade)

  @@index([contractId, periodYear, periodMonth])
  @@index([status])
  @@index([dueDate])
  @@map("contract_billings")
}
```

Semua field baru nullable atau punya default. Diterapkan via `npx prisma db push` + `npx prisma generate`.

## 3. KPI & Matriks (`billingKpi.ts`)

- `unbilledAmount = totalRealizedCashIn − totalSubmitted`
- `billingRate = totalSubmitted / totalRealizedCashIn` (`0` bila pembagi 0)
- `collectionRate = totalPaid / totalSubmitted` (`0` bila pembagi 0)
- `avgDsoDays` = rata-rata `paidDate − submittedDate` invoice `LUNAS`
- Overdue = invoice `DIAJUKAN` dengan `dueDate` lewat dan belum dibayar (`overdueCount`, `overdueAmount`)

Baris matriks per periode:

| Baris | Sumber |
| --- | --- |
| Rencana Tagihan | `cashFlow.contracts[].months[].totalCashIn` |
| Realisasi Siap Tagih | `cashFlow.contracts[].months[].realizedCashIn` |
| Pengajuan Tagihan (`DIAJUKAN`) | `ContractBilling.submittedDate` (status ≠ `DRAFT`) |
| Pembayaran / Cash In Aktual (`LUNAS`) | `ContractBilling.paidDate` |
| Unbilled Work | Kumulatif `Siap Tagih − Diajukan` |
| Outstanding Tagihan | Kumulatif `Diajukan − Cair` |

## 4. Service & API

`POST /api/projects/[id]/billings` menerima salah satu action:

```json
{ "action": "create-billing", "payload": { "contractId": "...", "periodYear": 2026, "periodMonth": 1, "invoiceNumber": "...", "submittedDate": "2026-01-15", "amountNetto": "300000000.00", "billedProgressPct": "20.00" } }
{ "action": "mark-billing-paid", "payload": { "billingId": "...", "paidDate": "2026-02-09" } }
{ "action": "delete-billing", "payload": { "billingId": "..." } }
```

- `periodYear`/`periodMonth` dipilih eksplisit di form (bukan diturunkan dari tanggal ajuan).
- `dueDate` otomatis `submittedDate + billingTopDays` bila kosong. `dueDate` adalah field sah `ContractBilling` di `ENTITY_FIELDS` (bukan `SYSTEM_MANAGED_FIELDS`), sehingga `ADMIN`/`KEUANGAN` dapat menyimpan tagihan; penolakan masa lalu "tidak diizinkan untuk role ADMIN: dueDate" sudah diperbaiki lewat test invarian RBAC.
- Semua mutasi mencatat `ActivityLog` entity `ContractBilling`.
- Periode yang sudah ditutup (Snapshot) ditolak `409`.
- Tulis: `ADMIN`/`KEUANGAN`; hapus: `ADMIN`.

### Form Ajukan Tagihan

Saat **Kontrak + Periode** dipilih, form menampilkan:

- **Realisasi periode (delta)** = `kumulatif bulan ini − kumulatif bulan sebelumnya` (bulan pertama / tanpa baris sebelumnya = kumulatif bulan ini, minimal 0). Bukan angka kumulatif, sehingga progres bulan lalu yang sudah ditagih tidak dihitung ulang. Contoh: Mar 26 = 6%, Apr 26 = 10% → delta Apr = 4%.
- **Sudah ditagih** = total `ContractBilling.billedProgressPct` pada kontrak+periode yang sama (semua status).
- **Sisa siap tagih (%)** = `max(delta realisasi − sudah ditagih, 0)` beserta nominal nettonya.

Input **Persentase yang Ditagih (%)** default ke sisa tersebut. Perubahan persentase langsung menghitung:

```
amountNetto = % × nilai kontrak − Pot. DP − Retensi
             = % × nilai kontrak × (100 − dp% − ret%) / 100
```

Validasi:

- `billedProgressPct` 0–100.
- Tidak boleh melebihi sisa delta realisasi yang belum ditagih pada periode itu (tagihan parsial diperbolehkan: delta 6% dapat ditagih 4% lalu 2%).
- ADMIN dapat override dengan peringatan eksplisit; non-ADMIN ditolak di UI **dan** service.
- Tahun `submittedDate` maksimal 1 tahun dari `periodYear`; `paidDate` tidak boleh sebelum `submittedDate` (agar baris Cair tidak mendahului Diajukan dan Outstanding tidak minus).

## 5. UI

- **4 KPI mini:** Belum Ditagih, Billing Rate, Collection Rate, Rata-rata DSO.
- **Grafik 4 seri:** Rencana Tagihan, Siap Tagih, Diajukan, Cair.
- **Matriks Cash In & Penagihan Bulanan** (6 baris, gaya Matriks Cash Flow).
- **Daftar Pengajuan & Pembayaran Tagihan** dengan tombol **Ajukan Tagihan**, **Catat Pembayaran**, dan **Hapus** (ADMIN).
- Master Kontrak mendapat input metode penagihan, TOP hari, dan periode retensi.

## 6. Pengujian & Verifikasi

- `src/core/engine/__tests__/billingKpi.test.ts`
- `src/core/engine/__tests__/billingMatrix.test.ts`
- `src/server/__tests__/billingValidation.test.ts`
- `src/components/projects/__tests__/billing-tab.test.tsx`

| Perintah | Hasil |
| --- | --- |
| `npx prisma db push` + `npx prisma generate` | Sukses |
| `npx tsc --noEmit` | Lulus |
| `npx vitest run` | 45 file / 427 test lulus |
| `npx next build` | Sukses |
