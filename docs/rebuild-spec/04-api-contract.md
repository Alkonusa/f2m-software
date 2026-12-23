# API Contract Backend F2M Schedule MOS & Cash Flow

**Status:** aktif · **Diperbarui:** 2026-12-23
**Sumber kebenaran:** `src/app/api/**/route.ts`, `src/server/validation/*.ts`, `src/server/services/*.ts`, `src/server/errors.ts`, dan `src/server/rbac/constants.ts`.
**Audiens:** pengembang frontend, integrator, QA, dan tim backend.

Dokumen ini merangkum kontrak HTTP backend yang dipakai aplikasi F2M. Setiap endpoint dijelaskan dengan metode, path, hak akses, parameter/body, bentuk respons, dan status yang mungkin dikembalikan. Bila terjadi perbedaan antara dokumen ini dan kode, **kode adalah acuan**; perbarui dokumen ini setiap kali route atau skema berubah.

---

## 1. Konvensi Umum

### 1.1 Base URL dan format

- Seluruh endpoint berada di bawah `/api` pada origin aplikasi yang sama. Tidak ada versi path (`/v1`) saat ini.
- Request dan respons memakai `application/json` kecuali endpoint export (`.xlsx`) dan login form HTML.
- ID entitas berupa string (cuid), tanggal berupa string `YYYY-MM-DD`, periode berupa pasangan integer `periodYear` dan `periodMonth` (1–12).
- **Nominal uang dan persentase dikirim sebagai string**, bukan number: nominal Rupiah maksimal 2 desimal (contoh `"1500000.50"`), persentase 0–100 maksimal 4 desimal (contoh `"12.5"`). Server menghitung ulang seluruh agregat memakai `decimal.js`; nilai kiriman klien tidak dipercaya untuk total.

### 1.2 Autentikasi

- Autentikasi memakai cookie sesi HTTP-only bertanda tangan (`SESSION_COOKIE`). Cookie di-set oleh `POST /api/auth/login` dan dihapus oleh `POST /api/auth/logout`.
- Tidak ada header `Authorization` untuk endpoint aplikasi (kecuali endpoint cron yang mendukung `Authorization: Bearer <CRON_SECRET>`).
- Endpoint tanpa sesi yang valid mengembalikan **401** dengan envelope error.
- `GET /api/auth/me` sengaja mengembalikan **401 JSON** (bukan redirect) saat belum login.

### 1.3 Envelope error

Semua error memakai bentuk yang sama (`src/server/errors.ts`):

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid. Periksa kembali isian Anda.",
    "details": { "fieldErrors": { "name": ["Nama proyek minimal 2 karakter."] } }
  }
}
```

Kode error yang stabil:

| `code` | HTTP | Kapan muncul |
| --- | --- | --- |
| `UNAUTHORIZED` | 401 | Sesi tidak ada/kedaluwarsa, kredensial salah, atau password lama salah |
| `FORBIDDEN` | 403 | Role tidak berwenang, bukan anggota proyek, atau field di luar wewenang role |
| `NOT_FOUND` | 404 | Entitas tidak ada atau sudah dihapus |
| `CONFLICT` | 409 | Duplikat unik, relasi masih dipakai, atau periode Snapshot tertutup |
| `VALIDATION_ERROR` | 422 | Payload gagal validasi Zod, tipe salah, atau range tidak valid |
| `SERVICE_UNAVAILABLE` | 503 | Koneksi database gagal |
| `INTERNAL_ERROR` | 500 | Error tak terduga (dicatat sebagai `[api-error]` di log server) |

Catatan penting:

- `details` hanya ada bila error membawa detail; `details.fieldErrors` berisi pesan per field untuk error Zod.
- **Satu pengecualian:** `POST /api/projects/[id]/members` memetakan error validasi ke **400** (bukan 422) dengan envelope yang sama.
- Pesan error berbahasa Indonesia dan aman ditampilkan ke pengguna. Kode mentah Prisma tidak boleh ditampilkan di UI.

### 1.4 Status sukses

| Status | Dipakai untuk |
| --- | --- |
| 200 | Baca dan update biasa |
| 201 | Resource baru: proyek, user, anggota, PO, termin, tagihan, snapshot, FPB |
| 204 | Delete (`DELETE`) dan logout |
| 303 | Redirect setelah login form native (HTML) |

### 1.5 Paginasi

Endpoint berdaftar memakai salah satu dua pola:

- **Paginasi berbasis `page`/`pageSize`** dengan respons `{ ...data, pagination: { page, pageSize, total, totalPages }, generatedAt }` untuk Finance, atau `{ page: { items, total, page, pageSize, totalPages }, counts }` untuk FPB.
- **Paginasi master** `{ page: MasterPageDTO }` dengan `pageSize` maksimal 10.

Nilai `page` di luar rentang dijepit ke halaman valid terakhir, bukan error. Parameter query selalu dikoersi dari string.

### 1.6 Model akses (RBAC)

Ada dua lapis:

1. **Role global (`SystemRole`):** `ADMIN`, `DIREKSI`, `ESTIMATOR`, `PIC_PROYEK`, `QS`, `PM_PROYEK`, `PURCHASING`, `KEUANGAN`.
2. **Keanggotaan proyek (`ProjectMember.projectRole`):** role efektif di dalam satu proyek. Role global non-global hanya dapat mengakses proyek tempat ia menjadi anggota; `ADMIN` dan `DIREKSI` bersifat global.

Aturan ringkas:

- `ADMIN` memiliki akses penuh. `DIREKSI` umumnya read-only, kecuali keputusan approval (FPB, Budget FPB, PO Purchasing) dan pembukaan kembali periode tertutup.
- `ESTIMATOR` dan `QS` masuk modul Estimasi Budget; `ESTIMATOR` juga setara ADMIN pada Master Data.
- `PURCHASING` mengelola item PO, termin, dan PO Purchasing.
- `KEUANGAN` mengelola progres realisasi, status pembayaran termin, tagihan, dan snapshot.
- `PIC_PROYEK`/`PM_PROYEK` mengubah `mosTargetDate` item PO di proyek yang diikuti, serta memutuskan tahap approval yang menjadi wewenangnya.
- `QS` adalah approver tahap pertama FPB Addendum.

Penegakan dilakukan di backend (service + `assertFieldPermissions`), bukan hanya dengan menyembunyikan tombol. Baca detailnya di `src/server/rbac/constants.ts` dan `docs/` terkait.

### 1.7 Governance periode tertutup

Setelah periode ditutup lewat Snapshot (`POST /api/projects/[id]/cashflow` dengan `action: 'create-snapshot'`), seluruh mutasi yang menyentuh periode tersebut ditolak dengan **409**. Pembukaan kembali hanya bisa dilakukan `ADMIN`/`DIREKSI` lewat `action: 'reopen-period'` dan tercatat di Activity Log.

### 1.8 Audit trail

Seluruh operasi `CREATE`, `UPDATE`, dan `DELETE` pada entitas proyek, pengadaan, termin, tagihan, FPB, snapshot, master data, dan user dicatat ke `ActivityLog` (`userId`, `action`, `entityName`, `entityId`, `oldValue`, `newValue`) dalam transaksi yang sama dengan mutasi.

---

## 2. Autentikasi & Sesi

### `POST /api/auth/login`

- **Akses:** publik (tanpa sesi).
- **Body:** `{ username: string, password: string, next?: string }` atau form `application/x-www-form-urlencoded` / `multipart/form-data`.
- **Respons:**
  - JSON sukses: **200** `{ user: { id, name, username, email, role }, expiresAt: ISO-8601 }` + `Set-Cookie` sesi.
  - Form native sukses: **303** redirect ke landing path sesuai role (`next` hanya diterima bila path internal).
  - Form native gagal: **303** ke `/login?error=1`.
  - JSON gagal: **401** (kredensial salah) atau **422** (payload tidak valid).
- **Catatan:** username di-lowercase, 3–32 karakter, pola `[A-Za-z0-9][A-Za-z0-9._-]*`.

### `POST /api/auth/logout`

- **Akses:** terbuka; cookie sesi dihapus bila ada.
- **Respons:** **204** tanpa body.

### `GET /api/auth/me`

- **Akses:** sesi aktif.
- **Respons:** **200** `{ user }`, atau **401** JSON bila belum login.

### `PATCH /api/auth/password`

- **Akses:** sesi aktif.
- **Body:** `{ currentPassword: string, newPassword: string }` (password baru minimal 8 karakter dan wajib berbeda dari yang lama).
- **Respons:** **200** `{ message: "Password berhasil diubah." }`; **401** bila password lama salah.

---

## 3. Admin (User & Activity Log)

Seluruh endpoint modul ini khusus `ADMIN`.

### `GET /api/admin/users`

- **Respons:** **200** `{ users: AdminUserDTO[] }` dengan `AdminUserDTO = { id, name, username, email, role, isActive, createdAt, updatedAt, projects: AdminUserProjectDTO[], isSelf }`.

### `POST /api/admin/users`

- **Body:** `{ name, username, password, role, email? }` (`userCreateSchema`).
- **Respons:** **201** `{ user: AdminUserDTO }`; **409** bila username/email duplikat.

### `PATCH /api/admin/users/[userId]`

- **Body:** subset dari `{ name, username, role, isActive, password }` (`userUpdateSchema`); minimal satu field.
- **Respons:** **200** `{ user: AdminUserDTO }`.
- **Aturan:** sistem wajib menyisakan minimal satu ADMIN aktif; menurunkan role atau menonaktifkan ADMIN terakhir ditolak.

### `POST /api/admin/users/[userId]/reset-password`

- **Body:** tidak ada.
- **Respons:** **200** `{ user: AdminUserDTO, temporaryPassword: string }` (password sementara sekali tampil).

### `GET /api/admin/activity-logs`

- **Query:** `page` (default 1), `pageSize` (1–100, default 25), `projectId?`, `userId?`, `role?`, `action?` (`CREATE`/`UPDATE`/`DELETE`), `dateFrom?`, `dateTo?` (`YYYY-MM-DD`, `dateTo >= dateFrom`).
- **Respons:** **200** `AdminActivityLogPageDTO = { logs: AdminActivityLogDTO[], pagination, filters: { projects, users } }`.

---

## 4. Approval Inbox

### `GET /api/approvals/pending-count`

- **Akses:** sesi aktif. Non-Direksi hanya menghitung proyek tempat ia menjadi approver.
- **Respons:** **200** `PendingApprovalCountsDTO = { total, addendum, overbudget }` (jumlah tahap approval `MENUNGGU` yang menunggu keputusan pengguna).

---

## 5. Portofolio & Proyek

### `GET /api/portfolio`

- **Akses:** sesi aktif; non-global hanya melihat proyeknya.
- **Respons:** **200** `{ portfolio: PortfolioSummaryDTO }` dengan `projects: PortfolioProjectSummaryDTO[]`, `months: PortfolioMonthDTO[]`, `totals: { projectCount, contractValue, totalPbBudgetValue, totalPoValue, totalCashIn, totalCashOut, closingCashBalance, deficitProjectCount, unbalancedProjectCount, totalCashInRealized, ... }`, dan `generatedAt`.

### `GET /api/projects`

- **Akses:** sesi aktif (scoped untuk non-global).
- **Respons:** **200** `{ projects: ProjectSummaryDTO[] }`.

### `POST /api/projects`

- **Akses:** `ADMIN`, `ESTIMATOR`.
- **Body:** `projectCreateSchema`:
  ```json
  {
    "code": "PRJ-001",
    "name": "Nama Proyek",
    "location": "Surabaya",
    "ownerName": "PT Owner",
    "status": "PERENCANAAN",
    "startDate": "2026-01-15",
    "cashFlowStartYear": 2026, "cashFlowStartMonth": 1,
    "cashFlowEndYear": 2027, "cashFlowEndMonth": 12,
    "contracts": [ { "type": "UTAMA", "name": "Kontrak Utama", "contractValue": "1500000000", "dpPercentage": "20", "retentionPercentage": "5" } ],
    "members": [ { "userId": "cuid", "projectRole": "PM_PROYEK" } ]
  }
  ```
- **Aturan validasi:** tepat satu kontrak bertipe `UTAMA`; periode akhir cash flow tidak mendahului periode awal; `dpPercentage + retentionPercentage <= 100`; bulan dan tahun pembayaran DP harus diisi bersama.
- **Respons:** **201** `{ project: ProjectDetailDTO }`.

### `GET /api/projects/[id]`

- **Akses:** anggota proyek, `ADMIN`, atau `DIREKSI`.
- **Respons:** **200** `{ project: ProjectDetailDTO }` (kontrak, divisi, anggota, `purchaseOrderCount`, `createdAt`, `updatedAt`).

### `PATCH /api/projects/[id]`

- **Akses:** `ADMIN`, `ESTIMATOR`.
- **Body:** pembaruan gabungan `{ project?: ProjectUpdateInput, contracts?: ContractUpsertInput[] }`; minimal satu perubahan.
- **Respons:** **200** `{ project: ProjectDetailDTO }`.

### `DELETE /api/projects/[id]`

- **Akses:** `ADMIN`.
- **Respons:** **204** (menghapus proyek beserta data turunannya).

### `GET /api/projects/[id]/activity`

- **Akses:** `ADMIN`.
- **Query:** `limit?` (jumlah baris).
- **Respons:** **200** `{ logs: ActivityLogDTO[] }`.

### `GET /api/projects/[id]/audit-logs`

- **Akses:** `ADMIN`.
- **Query:** `limit?`.
- **Respons:** **200** `{ logs }` (alias riwayat perubahan proyek).

### `POST /api/projects/[id]/members`

- **Akses:** `ADMIN`.
- **Body:** `{ userId: string, projectRole?: SystemRole | null }` (string kosong dinormalkan menjadi `null` = memakai role global).
- **Respons:** **201** `{ member }`; **409** bila pengguna sudah menjadi anggota; **400** untuk error validasi (pengecualian konvensi).

### `DELETE /api/projects/[id]/members/[memberId]`

- **Akses:** `ADMIN`.
- **Respons:** **204**.

### `POST /api/projects/[id]/contracts`

- **Akses:** `ADMIN`, `ESTIMATOR`.
- **Body:** `contractUpsertSchema` (field sama dengan kontrak saat create proyek; `id` opsional untuk update).
- **Respons:** `{ id: string, created: boolean }` dengan **201** bila kontrak baru dan **200** bila diperbarui.

### `DELETE /api/projects/[id]/contracts/[contractId]`

- **Akses:** `ADMIN`, `ESTIMATOR`.
- **Respons:** **204**.

### `GET /api/projects/[id]/export`

- **Akses:** anggota proyek, `ADMIN`, `DIREKSI`.
- **Respons:** **200** berkas Excel `.xlsx` (`Content-Disposition: attachment`).

---

## 6. Arus Kas & Snapshot Periode

### `GET /api/projects/[id]/cashflow`

- **Akses:** anggota proyek, `ADMIN`, `DIREKSI`.
- **Respons:** **200** `{ cashFlow: CashFlowDTO, snapshots: PeriodSnapshotSummaryDTO[] }`.
- **`CashFlowDTO` (ringkas):** `project`, `openingBalance`, `months: CashFlowMonthDTO[]`, `totals: { totalCashIn, totalCashOut, totalCashInRealized, totalCashOutPlanned, totalCashOutRealized, totalNettCashFlow, closingCashBalance }`, `contracts: CashFlowContractDTO[]`, `items: CashFlowItemDTO[]`, `procurement`, `reconciliation: { isBalanced, totalPoValue, totalDistributed, totalVariance, unbalancedCount, items }`, `progress`, `hasDeficitAlert`, `firstDeficitPeriod`, `warnings: string[]`, `closedPeriods: { periodYear, periodMonth }[]`, `generatedAt`.

### `POST /api/projects/[id]/cashflow`

- **Akses:** baca = anggota proyek; tulis sesuai aksi (lihat bawah).
- **Body:** discriminated union:

| `action` | `payload` | Akses tulis | Respons |
| --- | --- | --- | --- |
| `save-progress` | `{ contractId, plans: [{ periodYear, periodMonth, cumulativeProgress }], replaceMissing? }` | `KEUANGAN`/`ADMIN` (kebijakan `MonthlyProgressPlan`) | 200 `{ progress: SaveProgressPlansResult }` |
| `save-realization-progress` | sama dengan di atas | `KEUANGAN`/`ADMIN` (`MonthlyProgressRealization`) | 200 `{ progress }` |
| `create-snapshot` | `{ snapshotName, periodYear, periodMonth }` | `ADMIN`, `KEUANGAN` | 201 `{ snapshot: PeriodSnapshotDTO }` |
| `reopen-period` | `{ periodYear, periodMonth, reason }` (alasan 5–500 karakter) | `ADMIN`, `DIREKSI` | 200 `{ reopen: PeriodReopenDTO }` |

- **Aturan:** `plans` maksimal 240 baris, periode unik, dan progres kumulatif tidak boleh menurun. Periode yang sudah ditutup Snapshot ditolak **409**.

### `GET /api/projects/[id]/cashflow/snapshots/[snapshotId]`

- **Akses:** anggota proyek, `ADMIN`, `DIREKSI`.
- **Respons:** **200** `{ snapshot: PeriodSnapshotDTO }` (payload beku; snapshot lama tetap memakai nilai rencana).

---

## 7. Penagihan Kontrak (Billing)

### `GET /api/projects/[id]/billings`

- **Akses:** anggota proyek (read).
- **Respons:** **200** `{ billings: ContractBillingDTO[] }` dengan field `id, contractId, contractName, invoiceNumber, periodYear, periodMonth, submittedDate, dueDate, paidDate, amountNetto, billedProgressPct, status, notes, isOverdue, createdAt, updatedAt`.

### `POST /api/projects/[id]/billings`

- **Body:** discriminated union aksi:

| `action` | `payload` | Akses | Respons |
| --- | --- | --- | --- |
| `create-billing` | `{ contractId, periodYear, periodMonth, invoiceNumber, submittedDate, dueDate?, amountNetto, billedProgressPct?, notes? }` | `ADMIN`, `KEUANGAN` | 201 `{ billing }` |
| `mark-billing-paid` | `{ billingId, paidDate? }` | `ADMIN`, `KEUANGAN` | 200 `{ billing }` |
| `delete-billing` | `{ billingId }` | `ADMIN` | 204 |

- **Aturan:** `amountNetto > 0`; tahun `submittedDate` maksimal ±1 tahun dari `periodYear`; `paidDate` tidak boleh sebelum `submittedDate`; `dueDate` default `submittedDate + billingTopDays`; progres yang ditagih per periode tidak boleh melebihi delta realisasi (non-ADMIN). Periode tertutup ditolak **409**.

---

## 8. Pengadaan F2M (Budget, PO, Termin)

### `GET /api/projects/[id]/procurement`

- **Akses:** anggota proyek (read).
- **Respons:** **200** `{ procurement: ProcurementMatrixDTO }` dengan `items: ProcurementBudgetItemDTO[]`, `totals`, `warnings`. Satu `pbBudgetValue` dihitung sekali; PO multi/split diagregasi ke item anggaran yang sama.

### `POST /api/projects/[id]/procurement`

- **Body:** `{ entity: 'budgetItem', payload: BudgetItemCreateInput }` atau `{ entity: 'purchaseOrder', payload: PurchaseOrderUpsertInput }`.
- **Akses:** `budgetItem` → `ADMIN`, `PURCHASING`; `purchaseOrder` → `ADMIN`, `PURCHASING`, dan tim `PIC_PROYEK`/`PM_PROYEK` yang hanya boleh mengubah `mosTargetDate` pada PO di proyeknya.
- **Respons:** **201** `{ budgetItem }` atau **201** `UpsertPurchaseOrderResult = { purchaseOrder, budget, heldSchedules, warnings }`.

**`BudgetItemCreateInput`:** `{ divisionId, itemCode, description, specification?, pbBudgetValue, pnValue?, sortOrder? }`.

**`PurchaseOrderUpsertInput`:** subset berikut, minimal satu field:
`poNumber?`, `isForecast?`, `brand?`, `supplierName?`, `poValue?`, `dpPercentage?`, `mosTargetDate?`, `budgetItemId?`, `purchaseOrderId?`, `id?`.
- `purchaseOrderId` hanya boleh saat create (memilih PO Master Purchasing); server menimpa nomor, supplier, brand, dan nilai PO dari master lalu membuat termin 100%.
- Untuk create tanpa `purchaseOrderId`, `budgetItemId` dan `poValue` wajib.

### `PATCH /api/projects/[id]/procurement/[poId]`

- **Akses:** `ADMIN`, `PURCHASING` (tim hanya `mosTargetDate`).
- **Body:** `PurchaseOrderUpsertInput` dengan `id = poId` di path.
- **Respons:** **200** `UpsertPurchaseOrderResult`.

### `DELETE /api/projects/[id]/procurement/[poId]`

- **Akses:** `ADMIN`, `PURCHASING`.
- **Respons:** **204** (item PO tertaut PO Master tidak dapat dihapus).

### `POST /api/projects/[id]/procurement/[poId]/link-master`

- **Akses:** `ADMIN`, `PURCHASING`.
- **Body:** `{ purchaseOrderId }`.
- **Respons:** **200** `{ purchaseOrder }`; menyalin nomor, supplier, brand, dan `poValue` dari PO Master lalu mengunci field tersebut (relasi 1:1).

### `GET /api/projects/[id]/procurement/[poId]/terms`

- **Akses:** anggota proyek (read).
- **Respons:** **200** `{ terms: PaymentTermDTO[] }` dengan `id, label, sortOrder, percentage, amount, plannedDate, paymentMethod, status, giroNumber, giroDueDate, paidDate, notes`.

### `PUT /api/projects/[id]/procurement/[poId]/terms`

- **Akses:** `ADMIN`, `PURCHASING`.
- **Body:** `{ terms: TermInput[] }` (1–20 termin). Setiap termin wajib `label` dan **salah satu** `percentage` atau `amount` (bukan keduanya), boleh `id`, `sortOrder`, `plannedDate`, `paymentMethod` (`TRANSFER`/`GIRO`/`CASH`), `status`, `giroNumber`, `giroDueDate`, `paidDate`, `notes`.
- **Respons:** **200** `{ terms: PaymentTermDTO[] }` setelah rekonsiliasi: `SUM(amount) = poValue` (selisih pembulatan diserap ke termin terakhir, CQ = 0).
- **Aturan:** mengirim `terms: []` tidak diizinkan lewat skema ini; termin yang sudah diproses/dibayar tidak dapat diubah nominalnya.

### `PATCH /api/projects/[id]/procurement/budget/[budgetItemId]`

- **Akses:** `ADMIN`, `PURCHASING`.
- **Body:** `budgetItemUpdateSchema` (subset field item anggaran; minimal satu).
- **Respons:** **200** `{ budgetItem }`.

### `DELETE /api/projects/[id]/procurement/budget/[budgetItemId]`

- **Akses:** `ADMIN`, `PURCHASING`.
- **Query:** `cascade=true` untuk menghapus turunan.
- **Respons:** **204**.

### `POST /api/projects/[id]/procurement/split`

- **Akses:** `ADMIN`, `PURCHASING`.
- **Body:** `{ budgetItemId, purchaseOrders: PurchaseOrderInput[] }` (1–20 PO).
- **Respons:** **201** hasil matriks pengadaan setelah split atomik.

---

## 9. Termin Pembayaran Lintas Proyek (Finance)

### `PATCH /api/finance/po/terms/[termId]`

- **Akses:** `ADMIN`, `KEUANGAN` (transisi status); `ADMIN`, `PURCHASING` untuk penyusunan termin lewat endpoint proyek.
- **Body:** salah satu aksi:
  - `{ action: 'bayar', paidDate?, paymentMethod?: 'TRANSFER'|'CASH', notes? }`
  - `{ action: 'serahkan-giro', giroNumber, giroDueDate, notes? }`
  - `{ action: 'cairkan-giro', paidDate?, notes? }`
  - `{ action: 'batalkan' }`
- **Respons:** **200** `{ term: PaymentTermDTO }`.
- **Aturan:** aksi harus konsisten dengan status dan metode termin (giro belum diserahkan hanya bisa "serahkan-giro"; giro beredar bisa dicairkan/dibatalkan; termin `LUNAS` hanya bisa dibatalkan). Termin `LUNAS` pada periode Snapshot tertutup ditolak **409**.

---

## 10. Finance Lintas Proyek (Semua PO & Semua Tagihan)

### `GET /api/finance/po`

- **Akses:** `ADMIN`, `DIREKSI`, `KEUANGAN`, `PURCHASING` (non-global discoping keanggotaan).
- **Query (`financePoQuerySchema`):** `projectId?`, `vendor?` (≤120), `status?` (`SEMUA` default, `FORECAST`, `LUNAS`, `SEBAGIAN`, `BELUM_DIBAYAR`, `BELUM_BAYAR`, `GIRO_BEREDAR`, `JATUH_TEMPO`, `OVERDUE`), `view?` (`po` default atau `termin`), `method?` (`TRANSFER`/`GIRO`/`CASH`), `dateFrom?`, `dateTo?`, `q?`, `page` (default 1), `pageSize` (1–100, default 25).
- **Respons:** **200** `FinancePoPageDTO = { view, rows: FinancePoRowDTO[], terms: FinancePoTermRowDTO[], kpis, filters, today, pagination, generatedAt }`.

### `GET /api/finance/po/export`

- **Akses:** sama dengan daftar PO.
- **Query:** filter yang sama.
- **Respons:** **200** Excel `.xlsx` berisi sheet **Semua PO Lintas Proyek** dan **Termin Pembayaran PO**.

### `GET /api/finance/tagihan`

- **Akses:** `ADMIN`, `DIREKSI`, `KEUANGAN`, `PIC_PROYEK`.
- **Query (`financeBillingQuerySchema`):** `projectId?`, `status?` (`SEMUA` default, `DRAFT`, `DIAJUKAN`, `OVERDUE`, `LUNAS`), `dateFrom?`, `dateTo?`, `q?`, `page`, `pageSize` (1–100, default 25).
- **Respons:** **200** `FinanceBillingPageDTO = { rows: FinanceBillingRowDTO[], kpis, projectSummaries, filters, today, pagination, generatedAt }`.

### `GET /api/finance/tagihan/export`

- **Akses:** sama dengan daftar tagihan.
- **Respons:** **200** Excel `.xlsx`.

---

## 11. Master Data

Halaman master data global (bukan tab Master workspace proyek). Akses baca/tulis: `ADMIN` dan `ESTIMATOR`, kecuali opsi supplier.

### Query daftar (`masterListQuerySchema`)

`q?` (≤150), `status?` (`all`/`active`/`inactive`), `category?`, `page?` (default 1), `pageSize?` (1–10, default 10).

### `GET /api/master/suppliers` · `POST /api/master/suppliers`

- **Respons GET:** **200** `{ page: { items: SupplierDTO[], total, page, pageSize, totalPages } }`.
- **Body POST (`supplierCreateSchema`):** `{ name, category: 'MATERIAL'|'JASA'|'ALAT'|'LAINNYA' (default MATERIAL), contactPerson?, phone?, email?, address?, city?, npwp?, bankName?, bankAccountNumber?, bankAccountName?, defaultPaymentTermDays? (0–365), isActive?, notes? }`. Kode `SUP-####` dibuat server.
- **Respons POST:** **201** `{ supplier: SupplierDTO }`.

### `PATCH /api/master/suppliers/[id]`

- **Body:** subset dari skema di atas (`supplierUpdateSchema`), minimal satu field.
- **Respons:** **200** `{ supplier }`.

### `GET /api/master/suppliers/options?q=`

- **Akses:** `ADMIN`, `PURCHASING`.
- **Query:** `q?` (≤150).
- **Respons:** **200** `{ items: { id, name }[] }`, maksimal **5** supplier aktif; `q` kosong menghasilkan array kosong.

### `GET /api/master/materials` · `POST /api/master/materials`

- **Query:** `q?`, `category?`, `page?`, `pageSize?`.
- **Body POST (`materialCreateSchema`):** `{ name, category: 'UTAMA'|'BANTU', unit }`. Kode `MAT-####` dibuat server.
- **Respons:** GET **200** `{ page: { items: MaterialDTO[], ... } }`; POST **201** `{ material }`.

### `PATCH /api/master/materials/[id]` · `DELETE /api/master/materials/[id]`

- **Body PATCH:** subset `{ name, category, unit }`.
- **Respons:** **200** `{ material }` atau **204** untuk delete.

### `GET /api/master/materials/options?q=`

- **Akses:** `ADMIN`, `ESTIMATOR`.
- **Respons:** **200** `{ materials: { id, code, name, unit, category }[] }`, maksimal **15** hasil.

### `GET /api/master/subcontractors` · `POST /api/master/subcontractors`

- **Body POST (`subcontractorCreateSchema`):** `{ name, workScope, contactPerson?, phone?, email?, address?, city?, npwp?, nib?, bankName?, bankAccountNumber?, bankAccountName?, defaultPaymentTermDays?, isActive?, notes? }`. Kode `SUB-####` dibuat server.
- **Respons:** sama polanya dengan supplier.

### `PATCH /api/master/subcontractors/[id]`

- **Respons:** **200** `{ subcontractor }`.

> Master Proyek (`/master?tab=proyek`) tidak punya endpoint khusus; ia memakai endpoint proyek dan kontrak di bagian 5.

---

## 12. Estimasi Budget

Akses baca: `ADMIN`, `ESTIMATOR`, `QS`. Akses tulis: `ADMIN`, `ESTIMATOR`. Non-ADMIN discoping ke keanggotaan proyek.

### `GET /api/estimation/budget/[projectId]`

- **Respons:** **200** `{ budget: EstimationBudgetDTO }` dengan `project`, `headers: EstimationBudgetHeaderDTO[]` (`id, kodeBudget, namaPekerjaan, budgetKind, sourceReference, sortOrder, totalBudget, itemCount, items`), dan `totals`.

### `PUT /api/estimation/budget/[projectId]`

- **Body (`saveEstimationBudgetSchema`):** `{ headers: [{ headerId, items: EstimationItemInput[] }] }`, maksimal 50 header.
- **`EstimationItemInput`:** `{ id?, materialMasterId, specification?, deskripsiTarikan?, qty (string, 4 desimal), uom, hargaSatuan (string, 2 desimal) }`, maksimal 500 item per header.
- **Respons:** **200** `{ budget }` (satu transaksi untuk seluruh proyek).

### `POST /api/estimation/budget/[projectId]/headers`

- **Body (`estimationHeaderCreateSchema`):** `{ namaPekerjaan (≤120), budgetKind?: 'KONTRAK'|'ADDENDUM'|'OVERBUDGET' (default KONTRAK), sourceReference? (≤200) }`.
- **Respons:** **201** `{ header }` dengan `kodeBudget` otomatis (`I.A → I.Z → II.A`).

### `PUT /api/estimation/budget/[projectId]/headers/[headerId]`

- **Body:** `{ items: EstimationItemInput[] }`.
- **Respons:** **200** `{ header }`.

### `DELETE /api/estimation/budget/[projectId]/headers/[headerId]`

- **Respons:** **200** hasil penghapusan (header beserta item-nya).

---

## 13. Operasional Kantor: FPB (Permintaan Barang)

Akses baca/aksi: `ADMIN`, `DIREKSI`, `QS`, `PIC_PROYEK`. Buat/ubah/hapus/ajukan/batalkan: `ADMIN` (Direksi hanya keputusan approval). Keputusan tahap aktif ditentukan oleh role approver pada rantai.

### `GET /api/operasional/fpb`

- **Query:** `q?`, `type?` (`MATERIAL_UTAMA`/`MATERIAL_BANTU`/`NON_PROJECT`), `status?`, `projectId?`, `page?` (default 1), `pageSize?` (1–50, default 10).
- **Respons:** **200** `MaterialRequestListDTO = { page: { items: MaterialRequestSummaryDTO[], total, page, pageSize, totalPages }, counts: { total, draft, diajukan, disetujui, ditolak, dibatalkan } }`.

### `POST /api/operasional/fpb`

- **Akses:** `ADMIN`.
- **Body (`materialRequestCreateSchema`):** `{ type, projectId, notes?, items: [...] }` (1–200 item).
  - `MATERIAL_UTAMA`: setiap item wajib `estimationBudgetItemId`.
  - `MATERIAL_BANTU` dan `NON_PROJECT`: setiap item wajib `materialMasterId`.
  - Item: `{ estimationBudgetItemId?, materialMasterId?, materialName?, specification?, deskripsiTarikan?, uom?, qtyRequested }`.
- **Respons:** **201** `{ materialRequest: MaterialRequestDTO }`.

### `GET /api/operasional/fpb/[id]`

- **Respons:** **200** `{ materialRequest: MaterialRequestDTO }` (detail + item + riwayat approval).

### `PATCH /api/operasional/fpb/[id]`

- **Akses:** `ADMIN`; hanya FPB `DRAFT`.
- **Body (`materialRequestUpdateSchema`):** `{ notes?, items }`.
- **Respons:** **200** `{ materialRequest }`.

### `DELETE /api/operasional/fpb/[id]`

- **Akses:** `ADMIN`; hanya FPB `DRAFT`.
- **Respons:** **204**.

### `POST /api/operasional/fpb/[id]/action`

- **Body (`materialRequestActionSchema`):** `{ action: 'submit'|'approve'|'reject'|'clarify'|'answer'|'cancel', reason? }`.
  - `reject`, `clarify`, dan `answer` wajib `reason`.
- **Respons:** **200** `{ materialRequest }`.
- **Alur status:** `DRAFT → DIAJUKAN → DISETUJUI / DITOLAK`, `PERLU_KLARIFIKASI` saat klarifikasi, `DIBATALKAN` dari `DRAFT`/`DIAJUKAN`/`DISETUJUI`.
- **Rantai approval:** KONTRAK → Direksi; ADDENDUM → QS lalu Direksi; OVERBUDGET → PIC Proyek lalu Direksi; FPB Material Bantu/Non Project → Direksi. Hanya tahap aktif yang dapat diputuskan; penolakan membatalkan tahap berikutnya.

### `GET /api/operasional/fpb/source/estimation?projectId=&q=`

- **Akses:** `ADMIN`.
- **Respons:** **200** `MaterialRequestBudgetSourceDTO = { project, headers: MaterialRequestBudgetSourceHeaderDTO[], totalItems }` (item budget beserta qty budget/terpakai/sisa).

### `GET /api/operasional/fpb/source/materials?q=&scope=BANTU|ALL`

- **Akses:** `ADMIN`.
- **Respons:** **200** `{ materials: MaterialRequestMaterialSourceDTO[] }` (`scope` default `BANTU`).

---

## 14. FPB Budget: Addendum & Overbudget

Akses baca: `ADMIN`, `DIREKSI`, `QS`, `PIC_PROYEK`. Buat: `ADMIN`. Keputusan approval: approver tahap aktif (`QS` → `DIREKSI` untuk Addendum; `PIC_PROYEK` → `DIREKSI` untuk Overbudget).

### `GET /api/operasional/budget-fpb?kind=ADDENDUM|OVERBUDGET&q=&status=&page=&pageSize=`

- **Respons:** **200** `BudgetFpbListDTO = { page: { items: BudgetFpbSummaryDTO[], ... }, counts }`.

### `POST /api/operasional/budget-fpb`

- **Akses:** `ADMIN`.
- **Body (`budgetFpbCreateSchema`):** `{ kind: 'ADDENDUM'|'OVERBUDGET', projectId, notes?, items: [{ materialMasterId, specification?, qtyRequested }] }` (1–200 item, material unik).
- **Respons:** **201** `{ budgetFpb }`.
- **Nomor dokumen:** Addendum `{urut}/FPB-P/KT/{proyek}/ATI-SBY/{MM-yy}`; Overbudget `{urut}/FPB-P/OVER/{proyek}/ATI-SBY/{MM-yy}`.

### `GET /api/operasional/budget-fpb/[id]`

- **Respons:** **200** `{ budgetFpb: BudgetFpbDetailDTO }`.

### `POST /api/operasional/budget-fpb/[id]/action`

- **Body:** `{ action, reason? }` (aksi dan aturan sama dengan FPB, termasuk `reason` wajib untuk `reject`/`clarify`/`answer`).
- **Respons:** **200** `{ budgetFpb }`.

### `GET /api/operasional/budget-fpb/summary?kind=ADDENDUM|OVERBUDGET`

- **Respons:** **200** `BudgetFpbMaterialSummaryDTO` (`kind`, `fpbCount`, `materialCount`, `volumeByUom`, `rows`) yang menjumlahkan qty per material dari FPB berstatus `DIAJUKAN`, `PERLU_KLARIFIKASI`, dan `DISETUJUI`.

---

## 15. Notifikasi & Cron

### `GET /api/notifications`

- **Akses:** sesi aktif. `ADMIN` melihat seluruh notifikasi (monitoring, read-only); pengguna lain hanya miliknya.
- **Respons:** **200** `NotificationListDTO = { notifications: NotificationDTO[], unreadCount, scope: 'ALL'|'SELF' }`.
- **`NotificationDTO`:** `id, userId, recipientName, projectId, projectCode, projectName, kind, purchaseOrderId, poNumber, installmentType, overdueCycle, billingId, invoiceNumber, budgetFpbId, approvalStep, fpbKind, daysOverdue, title, message, dueDate, amount, isRead, createdAt`.

### `PATCH /api/notifications/[id]/read`

- **Akses:** pemilik notifikasi (ADMIN tidak mengubah status milik orang lain).
- **Respons:** **200** `{ notification }`.

### `POST /api/notifications/read-all`

- **Akses:** sesi aktif (milik sendiri).
- **Respons:** **200** hasil penandaan (jumlah yang diperbarui).

### `POST /api/notifications/sync`

- **Akses:** `KEUANGAN`.
- **Respons:** **200** hasil sinkronisasi pengingat untuk pengguna tersebut (idempoten lewat unique constraint).

### `GET|POST /api/cron/overdue-reminders`

- **Akses:** header `x-cron-secret: <CRON_SECRET>` (atau `Authorization: Bearer <CRON_SECRET>`), atau sesi `ADMIN`.
- **Respons:** **200** ringkasan dispatch: `{ checkedAt, termsScanned, overdueTerms, remindersCreated, remindersSkipped, projectIds, created }` dan ringkasan tagihan kontrak.
- **Aturan:** pengingat termin PO terlambat ≥ 14 hari, berulang per siklus 14 hari; tagihan kontrak jatuh tempo ≥ 2 hari mengirim notifikasi ke PIC Proyek.

---

## 16. Purchasing: PO Master

Akses baca: `ADMIN`, `DIREKSI`, `PURCHASING`, `KEUANGAN` (non-global discoping keanggotaan). Tulis: `ADMIN`, `PURCHASING`. Keputusan approval: `DIREKSI`.

### `GET /api/purchasing/po`

- **Query (`purchasingPoListQuerySchema`):** `q?` (≤120), `status?` (`DRAFT`/`DIAJUKAN`/`DISETUJUI`/`DITOLAK`), `projectId?`, `page` (default 1), `pageSize`.
- **Respons:** **200** `{ page: PurchasingPoPageDTO }` (`rows: PurchasingPoDTO[]`, `total`, `page`, `pageSize`, `totalPages`).

### `POST /api/purchasing/po`

- **Akses:** `ADMIN`, `PURCHASING`.
- **Body (`purchasingPoCreateSchema`):**
  ```json
  {
    "projectId": "cuid",
    "poType": "PROJECT",
    "poDate": "2026-12-23",
    "supplierName": "PT Supplier",
    "brand": "Merk",
    "note": "opsional",
    "disc1Type": "PERCENTAGE", "disc1Value": "0",
    "disc2Type": "PERCENTAGE", "disc2Value": "0",
    "disc3Type": "PERCENTAGE", "disc3Value": "0",
    "taxMode": "NON_TAX",
    "taxPercent": "11",
    "lines": [ { "materialRequestItemId": "opsional", "materialMasterId": "opsional", "materialName": "...", "specification": "opsional", "uom": "UNIT", "qty": "10", "unitPrice": "1000", "discountAmount": "0", "budgetUnitPrice": "opsional", "budgetKind": "KONTRAK" } ]
  }
  ```
- **Aturan:** `poType` `PROJECT` memakai FPB Utama/Bantu, `NON_PROJECT` memakai FPB Non Project; hanya FPB `DISETUJUI`; qty dibatasi sisa FPB; total (diskon header berurutan, pajak `NON_TAX`/`TAXABLE`/`INCLUDE_TAX`) dihitung server; nomor PO otomatis `{urut}/PO/{kode proyek}/ATI-SBY/{MM-yy}`.
- **Respons:** **201** `{ po: PurchasingPoDTO }`.

### `GET /api/purchasing/po/[id]`

- **Respons:** **200** `{ po: PurchasingPoDTO }`.

### `PATCH /api/purchasing/po/[id]`

- **Akses:** `ADMIN`, `PURCHASING` (hanya PO `DRAFT`/`DITOLAK`).
- **Body:** `purchasingPoUpdateSchema` (sama dengan create).
- **Respons:** **200** `{ po }`.

### `DELETE /api/purchasing/po/[id]`

- **Akses:** `ADMIN`, `PURCHASING`.
- **Respons:** **204** (PO yang sudah tertaut ke F2M tidak dapat dihapus).

### `POST /api/purchasing/po/[id]/action`

- **Body (`purchasingPoActionSchema`):** `{ action: 'submit'|'approve'|'reject', reason? }` (`reason` wajib untuk `reject`).
- **Akses:** `submit`/`reject` oleh `ADMIN`/`PURCHASING`; `approve` oleh `DIREKSI`.
- **Respons:** **200** `{ po }`.

### `GET /api/purchasing/po/options?projectId=`

- **Akses:** role baca PO Purchasing.
- **Respons:** **200** `{ options: ApprovedPurchaseOrderOptionDTO[] }` (`id, poNumber, poDate, supplierName, brand, totalAmount, lineCount`) untuk PO `DISETUJUI` yang belum tertaut.

### `GET /api/purchasing/po/[id]/fpb-source?projectId=&poType=`

- **Respons:** **200** `{ items: FpbSourceItemDTO[] }` (item FPB approved beserta qty approved/terpakai/sisa).

### `GET /api/purchasing/fpb-source?projectId=&poType=`

- **Akses:** role baca PO Purchasing.
- **Respons:** **200** `{ items: FpbSourceItemDTO[] }` tanpa filter PO tertentu.

---

## 17. Pengguna untuk Penugasan

### `GET /api/users`

- **Akses:** `ADMIN`.
- **Respons:** **200** `{ users: AssignableUserDTO[] }` (`id, name, username, email, role`) untuk dipakai dialog anggota/pemilik proyek.

---

## 18. Referensi DTO Ringkas

| DTO | Field tingkat atas |
| --- | --- |
| `ProjectSummaryDTO` | `id, code, name, location, ownerName, status, startDate, cashFlow, contractValue, contractCount, divisionCount, budgetItemCount` |
| `ProjectDetailDTO` | turunan summary + `contracts, divisions, members, purchaseOrderCount, createdAt, updatedAt` |
| `PortfolioSummaryDTO` | `projects, months, totals, generatedAt` |
| `CashFlowDTO` | lihat bagian 6 |
| `PeriodSnapshotSummaryDTO` | `id, snapshotName, periodYear, periodMonth, createdBy, createdAt, validation` |
| `ContractBillingDTO` | lihat bagian 7 |
| `ProcurementMatrixDTO` | `projectId, items, totals, warnings` |
| `PaymentTermDTO` | lihat bagian 8 |
| `FinancePoPageDTO` / `FinanceBillingPageDTO` | lihat bagian 10 |
| `SupplierDTO` / `MaterialDTO` / `SubcontractorDTO` | lihat field di `masterDataService.ts` dan bagian 11 |
| `EstimationBudgetDTO` | `project, headers, totals` |
| `MaterialRequestDTO` | turunan summary + `approvedBy, approvedAt, rejectedBy, rejectedAt, rejectedReason, items, approvals` |
| `BudgetFpbDetailDTO` | turunan summary + `approvedBy, approvedAt, rejectedBy, rejectedAt, rejectedReason, items, approvals` |
| `NotificationDTO` | lihat bagian 15 |
| `PurchasingPoDTO` | `id, projectId, projectCode, projectName, poType, poNumber, poDate, supplierName, brand, note, subtotalAmount, disc1–3Type/Value, discountAmount, taxMode, taxPercent, taxAmount, totalAmount, status, submittedAt, approvedAt, approvedById, rejectedReason, linkedF2mItemId, lineCount, lines, createdAt, updatedAt` |

---

## 19. Invarian Bisnis yang Harus Dijaga API

1. **Rekonsiliasi CQ = 0:** untuk setiap item PO aktif, `SUM(PoPaymentTerm.amount) = poValue`. Nominal seluruh termin wajib sama dengan nilai PO; selisih pembulatan diserap ke termin terakhir.
2. **Zero double-counting:** `pbBudgetValue` dihitung satu kali per item anggaran; beberapa PO pada item yang sama diagregasi, bukan dijumlahkan dua kali.
3. **Satu PO Master Purchasing = satu item PO F2M** (unique `purchaseOrderId`).
4. **Periode tertutup immutable:** mutasi ke periode Snapshot ditolak 409; hanya reopen oleh ADMIN/DIREKSI dengan alasan.
5. **Presisi uang:** seluruh perhitungan di server memakai `decimal.js`; API tidak menerima number untuk nominal.
6. **FPB tanpa harga:** FPB hanya dokumen volume/qty; harga berada di PO.
7. **Approval berjenjang:** hanya tahap aktif yang dapat diputuskan, dan role harus cocok dengan `approverRole` tahap tersebut.

---

## 20. Contoh Error

```json
// 403 dari service RBAC
{ "error": { "code": "FORBIDDEN", "message": "Anda tidak memiliki hak akses untuk operasi ini." } }

// 409 karena periode Snapshot sudah tertutup
{ "error": { "code": "CONFLICT", "message": "Periode ini sudah ditutup oleh Snapshot. Buka kembali periode terlebih dahulu." } }

// 422 dari validasi Zod
{ "error": { "code": "VALIDATION_ERROR", "message": "Data yang dikirim tidak valid. Periksa kembali isian Anda.", "details": { "fieldErrors": { "cashFlowEndMonth": ["Periode akhir cash flow tidak boleh mendahului periode awal."] } } } }
```

---

## 21. Pemeliharaan Dokumen

- Setiap penambahan atau perubahan route wajib memperbarui bagian endpoint terkait.
- Rujukan kode: route (`src/app/api`), skema (`src/server/validation`), DTO (`src/server/services`), RBAC (`src/server/rbac/constants.ts`), dan error (`src/server/errors.ts`).
- Dokumen domain yang lebih rinci: `docs/PO_PAYMENT_TERMS.md`, `docs/FINANCE_SEMUA_PO.md`, `docs/PROJECT_CASH_FLOW_CHART.md`, `docs/BILLING_CASH_IN_TAB.md`, `docs/MASTER_DATA.md`, `docs/ESTIMASI_BUDGET.md`, `docs/OPERASIONAL_KANTOR.md`, `docs/FPB_ADDENDUM_OVERBUDGET.md`, `docs/PURCHASING_PO_MODULE.md`, `docs/PAYMENT_REMINDER_NOTIFICATIONS.md`, dan `docs/PORTFOLIO_CASH_FLOW.md`.
