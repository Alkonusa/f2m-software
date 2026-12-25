# Termin Pembayaran Fleksibel PO (`PoPaymentTerm`) & Arus Kas Berbasis Tanggal Efektif

Ditambahkan: 2026-12-17

> **Diperbarui 2026-12-20:** `PoPaymentTerm` kini satu-satunya sumber Cash Out;
> `CashOutSchedule`, jadwal MOS otomatis, dan milestone PO dihapus. Lihat
> [`TERMIN_PEMBAYARAN_SEBAGAI_SUMBER_CASH_OUT.md`](TERMIN_PEMBAYARAN_SEBAGAI_SUMBER_CASH_OUT.md).

## Ringkasan

> **Diperbarui 2026-12-25:** Dialog Tambah PO dan Ubah PO kini sama: bagian
> termin pembayaran tampil langsung di formulir yang sama dan tersimpan
> atomik bersama PO lewat satu tombol "Simpan PO" (`terms` pada payload
> `purchaseOrderUpsertSchema`, diproses dalam transaksi
> `upsertPurchaseOrderItem`). Endpoint `PUT .../terms` tetap tersedia untuk
> kompatibilitas, tetapi UI tidak lagi memakainya. Bila `terms` tidak
> dikirim (mis. Split PO), server tetap membuat satu termin default 100%.

Setiap `PurchaseOrderItem` kini dapat memiliki 1..20 termin pembayaran
fleksibel (`PoPaymentTerm`) dengan label bebas, persentase **atau** nominal,
tanggal rencana bayar, metode (`TRANSFER` / `GIRO` / `CASH`), serta siklus
status pembayaran (`BELUM_BAYAR` → `GIRO_BEREDAR` → `LUNAS`).

Perubahan bersifat **aditif dan non-destruktif**:

- Model `PoPaymentTerm` (tabel `po_payment_terms`) ditambahkan tanpa mengubah
  tabel `CashOutSchedule`, `Notification`, atau data lama.
- PO lama tanpa baris termin tetap berjalan persis seperti sebelumnya memakai
  jadwal DP/Pelunasan hasil milestone MOS (`CashOutSchedule`).
- Bila sebuah PO memiliki termin fleksibel, jadwal `CashOutSchedule` legacy
  tidak dihapus tetapi **diabaikan** dalam Cash Flow, rekonsiliasi, dan
  ringkasan Finance (mencegah hitung ganda).

## Skema (`prisma/schema.prisma`)

### Enum baru

| Enum | Nilai |
| --- | --- |
| `PoPaymentMethod` | `TRANSFER`, `GIRO`, `CASH` |
| `PoPaymentTermStatus` | `BELUM_BAYAR`, `GIRO_BEREDAR`, `LUNAS` |

Enum lama `PaymentType` (`DP` / `PELUNASAN`) tidak berubah.

### Model `PoPaymentTerm`

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `id` | `String @id` | CUID |
| `purchaseOrderItemId` | `String` | FK cascade ke `PurchaseOrderItem` |
| `sortOrder` | `Int @default(0)` | Urutan tampilan |
| `label` | `String` | Bebas, mis. `DP`, `Pelunasan Produksi`, `On Site / MOS`, `CBD` |
| `percentage` | `Decimal? @db.Decimal(7,4)` | Opsional 0–100; bila diisi, `amount` diturunkan dari persentase |
| `amount` | `Decimal @db.Decimal(18,2)` | Nominal kanonik hasil resolusi/rekonsiliasi |
| `plannedDate` | `DateTime? @db.Date` | Rencana bayar untuk proyeksi sebelum lunas |
| `paymentMethod` | `PoPaymentMethod @default(TRANSFER)` | Metode pembayaran |
| `status` | `PoPaymentTermStatus @default(BELUM_BAYAR)` | Status siklus hidup |
| `giroNumber` | `String?` | Wajib saat `GIRO_BEREDAR` |
| `giroDueDate` | `DateTime? @db.Date` | Tanggal jatuh tempo/cair giro, wajib saat `GIRO_BEREDAR` |
| `paidDate` | `DateTime? @db.Date` | Tanggal efektif uang keluar (transfer/tunai/cair giro) |
| `notes` | `String?` | Catatan opsional (≤ 300 karakter) |
| `createdAt`, `updatedAt` | `DateTime` | Timestamp |

Index: `(purchaseOrderItemId, sortOrder)`, `status`, `plannedDate`,
`giroDueDate`. Relasi balik `PurchaseOrderItem.paymentTerms` ditambahkan.

Sinkronisasi database lokal: `npx prisma generate` lalu
`npx prisma db push` (tanpa hapus data).

## Engine Murni (`src/core/engine/`)

Modul `paymentTerms.ts` (diekspor dari `index.ts`) tidak mengimpor React, Next,
Prisma, maupun I/O (`purity.test.ts` menjaga aturan ini):

- `resolvePaymentTerms(poValue, terms)` — menentukan `amount` tiap termin:
  nominal eksplisit dipakai bila ada, selain itu
  `percentage × poValue` (dibulatkan ke 2 desimal).
- `reconcilePaymentTerms(poValue, terms)` — menyerap selisih pembulatan ke
  termin **terakhir** agar `SUM(terms.amount) === poValue` persis
  (rekonsiliasi zero-tolerance `CQ = 0`). Gagal (`RangeError`) bila termin
  terakhir menjadi negatif.
- `buildReconciledPaymentTerms(poValue, terms)` — gabungan resolve + reconcile.
- `effectiveCashOutDate(term)` — tanggal efektif kas keluar:
  - `BELUM_BAYAR` → `plannedDate` (fallback jadwal MOS bila kosong).
  - `LUNAS` + `TRANSFER`/`CASH` → `paidDate`.
  - `GIRO_BEREDAR` → `giroDueDate` (bulan cair giro, **bukan** tanggal serah giro).
  - `LUNAS` + `GIRO` → `paidDate`, fallback `giroDueDate`.
- `paymentTermDueDate(term)` — jatuh tempo tampilan: `paidDate ?? giroDueDate ??
  plannedDate` saat lunas, selain `effectiveCashOutDate`.
- `resolvePoCashOutView(...)` — mengembalikan `{ source: 'TERM', rows }` bila
  PO memiliki termin, atau `{ source: 'SCHEDULE', rows }` dari
  `CashOutSchedule` legacy. Baris skema legacy dipertahankan apa adanya.
- `aggregatePoCashOutRows`, `summarizePaymentTerms`, `formatDateOnly` —
  agregasi bantu dengan `decimal.js` dan `date-fns`.

`financePo.ts` diperluas dengan medan giro (`giroOutstandingAmount`,
`nextDueLabel`, `totalGiroOutstanding`, `giroOutstandingCount`),
`summarizeFinancePoTermKpis`, dan `compareFinancePoTermRows`. Seluruh kalkulasi
nominal/persentase memakai `decimal.js`; tanggal diproses dengan `date-fns` dan
dibaca sebagai tanggal kalender `YYYY-MM-DD` (WIB) agar kolom `@db.Date` tidak
bergeser zona waktu.

## Layanan Server

- `src/server/services/paymentTermService.ts`
  - `mapPaymentTermDto` — serialisasi termin (string desimal & tanggal).
  - `isPaymentTermLocked` — termin `LUNAS` yang tanggal efektifnya (`paidDate`,
    fallback `giroDueDate`, fallback `plannedDate`) berada pada periode yang
    sudah ditutup (Snapshot).
  - `replacePoPaymentTerms(userId, projectId, poId, input)` — mengganti seluruh
    termin satu PO (khusus `ADMIN`/`PURCHASING`), merekonsiliasi `CQ = 0`,
    mempertahankan status pembayaran/giro termin lama yang masih ada, menolak
    perubahan/penghapusan termin terkunci (HTTP 409), dan bila daftar kosong
    meregenerasi jadwal MOS legacy. Setiap mutasi dicatat ke `ActivityLog`.
  - `transitionPaymentTerm(userId, termId, input)` — aksi transisi status
    (khusus `ADMIN`/`KEUANGAN`), dicatat ke `ActivityLog`.
    - `bayar` (`TRANSFER`/`CASH`) → `LUNAS` + `paidDate` (default hari ini WIB).
    - `serahkan-giro` → `GIRO_BEREDAR` + `giroNumber` + `giroDueDate`.
    - `cairkan-giro` → `LUNAS` + `paidDate` (default `giroDueDate`).
    - `batalkan` → `BELUM_BAYAR` (menghapus data giro & tanggal bayar).
  - `listPurchaseOrderPaymentTerms` — daftar termin PO (akses baca proyek).
  - `buildTermPreview` — pratinjau nominal termin.
- `src/server/services/cashFlowService.ts` — memakai `resolvePoCashOutView`
  untuk baris Cash Out, rekonsiliasi item, dan periode; DTO periode memuat
  metadata termin (`termId`, `label`, `paymentMethod`, `termStatus`).
- `src/server/services/procurementService.ts` — DTO PO memuat `paymentTerms`
  dan `hasPaymentTerms`; perubahan `poValue` lewat PATCH PO ditolak selama PO
  memiliki termin fleksibel (hapus termin dulu atau sesuaikan nominalnya);
  regenerasi jadwal MOS massal melewati PO yang memakai termin.
- `src/server/services/financePoService.ts` — kumpulan data lintas proyek untuk
  mode `po` dan `termin`, filter, KPI, serta scoping `ProjectMember` untuk role
  non-global.

### Aturan Penguncian Snapshot

Periode yang ditutup (`PeriodSnapshot`) tetap mengunci transaksi:

- Termin `LUNAS` dengan tanggal efektif pada periode tertutup tidak dapat
  diubah/dihapus dan tidak dapat dibatalkan (`409`, `LOCKED_PERIOD_MESSAGE`).
- Aksi yang menetapkan `paidDate` atau `giroDueDate` pada periode tertutup
  ditolak `409`.
- Menghapus seluruh termin yang mencakup termin terkunci ditolak `409`.

## Validasi (`zod`)

- `replacePoPaymentTermsSchema` (`src/server/validation/procurement.ts`) —
  array maks. 20 termin; tiap termin wajib `label` (1–80), `percentage` (0–100)
  **atau** `amount` (bukan keduanya), `paymentMethod`, `plannedDate` opsional,
  `notes` ≤ 300, serta `status`/data giro konsisten.
- `paymentTermActionSchema` — discriminated union aksi `bayar`,
  `serahkan-giro` (wajib `giroNumber` & `giroDueDate`), `cairkan-giro`,
  `batalkan`.
- `financePoQuerySchema` (`src/server/validation/finance.ts`) — `projectId`,
  `vendor`, `status`, `view` (`po`/`termin`), `method`
  (`TRANSFER`/`GIRO`/`CASH`), `dateFrom`, `dateTo`, `q`, `page`, `pageSize`.

## API

| Metode & Rute | Akses | Kegunaan |
| --- | --- | --- |
| `GET /api/finance/po` | `ADMIN`, `DIREKSI`, `PURCHASING`, `KEUANGAN` | Daftar lintas proyek; query `view=po\|termin`, `method`, `dateFrom`, `dateTo`, `status`, `projectId`, `vendor`, `q`, `page`, `pageSize`. Respons: `rows`, `terms`, `view`, `kpis`, `filters`, `pagination`, `today`, `generatedAt`. |
| `GET /api/finance/po/export` | idem | Excel `.xlsx` dua sheet (ringkasan Per PO + rincian Per Termin) dengan filter sama. |
| `PATCH /api/finance/po/terms/[termId]` | `ADMIN`, `KEUANGAN` | Aksi termin `bayar` / `serahkan-giro` / `cairkan-giro` / `batalkan`. |
| `GET /api/projects/[id]/procurement/[poId]/terms` | Role proyek (baca) | Daftar termin satu PO. |
| `PUT /api/projects/[id]/procurement/[poId]/terms` | `ADMIN`, `PURCHASING` | Ganti seluruh termin satu PO; `{ terms: [] }` kembali ke jadwal MOS. |

Semua route handler memakai `toErrorResponse(error, { route, method, userId })`
dan mutasi tercatat di `ActivityLog`.

## RBAC Field-Level (`src/server/rbac/constants.ts`)

- Entity `PoPaymentTerm`: baca untuk role yang punya akses proyek;
  tulis (`replacePoPaymentTerms`) hanya `ADMIN` dan `PURCHASING`.
  `amount` adalah field sah entity ini (bukan `SYSTEM_MANAGED_FIELDS` global),
  sehingga termin berbasis nominal dapat disimpan; `CashOutSchedule` tetap
  menolak `amount` karena hanya mengizinkan `isPaid`.
- Transisi status/pembayaran (`transitionPaymentTerm`) hanya `ADMIN` dan
  `KEUANGAN` pada proyek yang ditugaskan (`ProjectMember`); role lain mendapat
  `403 Forbidden`.
- `DIREKSI` tetap read-only (termasuk Export Excel).

## UI

- **`/finance/po`** (`src/components/finance/finance-po-view.tsx`,
  `finance-po-action-dialog.tsx`, `src/app/finance/po/page.tsx`):
  - Toggle mode **Per PO** / **Per Termin** (default Per PO).
  - 5 KPI: Total Nilai PO Aktif, Total Sudah Dibayar, **Giro Beredar**,
    Sisa Hutang, Tagihan Jatuh Tempo/Overdue.
  - Filter proyek, vendor, status (mengikuti mode), metode pembayaran,
    rentang tanggal efektif, pencarian, reset, dan paginasi.
  - Tabel Per PO memuat kolom Giro Beredar dan badge jumlah termin fleksibel;
    tabel Per Termin memuat label, jumlah, tanggal efektif, giro, status
    (termasuk badge Overdue), serta tombol aksi **Bayar** / **Serahkan Giro** /
    **Cairkan Giro** / **Batalkan** hanya untuk `ADMIN`/`KEUANGAN`; role lain
    melihat "Hanya lihat". Termin terkunci menampilkan badge **Terkunci**.
  - Dialog aksi memakai `Button` `type="button"`/`type="submit"`, spinner +
    guard klik ganda, toast sukses/gagal, `Alert` error di dalam modal tanpa
    menutup modal, dan memuat ulang data setelah sukses. Tombol Export Excel
    selalu mengunduh dua sheet (`F2M_Termin_…xlsx` saat mode Per Termin,
    `F2M_Semua_PO_…xlsx` saat mode Per PO).
- **Editor Termin PO** (`src/components/projects/po-payment-terms-editor.tsx`)
  terintegrasi di `purchase-order-dialog.tsx` untuk PO yang sudah tersimpan
  (khusus `ADMIN`/`PURCHASING`): tambah/hapus baris, pilih dasar persentase atau
  nominal, tanggal rencana, metode, catatan, **Simpan Termin**, dan **Hapus
  Semua Termin** (konfirmasi, kembali ke jadwal MOS). Saat termin diaktifkan,
  baris DP diisi `dpPercentage` dan sisanya, dengan tanggal prefill dari MOS
  (`dpDueDate` → `settlementDueDate`). Kontrol **Bagi sisa menjadi N termin**
  (2–10) + **Bagi Rata** membagi sisa merata (pembulatan ke termin terakhir) dan
  menginterpolasi tanggal per bulan dari MOS; semua tanggal tetap bisa diedit.
  Status pembayaran/giro dikelola KEUANGAN/ADMIN di halaman Semua PO.
- **Tab Pengadaan** (`procurement-tab.tsx`) menampilkan badge jumlah termin
  fleksibel per PO dan hirarki **PO → baris termin** (chevron buka/tutup,
  default terbuka). Baris termin memuat label, persentase, nominal, rencana
  bayar, metode, status, giro, tanggal bayar, dan catatan (`po-tree.tsx`:
  `flattenPoTermRows`, `PoTermToggleCell`).
- **Split PO hierarkis dihapus (2026-12-19):** termin fleksibel adalah
  mekanisme utama untuk pembayaran bertahap; kolom `parentId`/`splitOrder`,
  service, API `/split` per PO, dialog, dan badge PO induk/turunan dihapus.
  Endpoint split level item anggaran (`POST /api/projects/[id]/procurement/split`)
  tetap tersedia di backend karena merupakan mekanisme berbeda (1 PB → banyak
  PO sejajar).
- **Tab Cash Flow** (`cash-flow-tab.tsx`) menampilkan baris termin dengan
  label/metode/status serta tombol aksi pembayaran untuk `ADMIN`/`KEUANGAN`
  (**Bayar Termin**, **Serahkan Giro**, **Cairkan Giro**, **Batalkan Status
  Pembayaran**) melalui dialog bersama `FinancePoActionDialog`
  (`PATCH /api/finance/po/terms/[termId]`). Baris termin **tidak** memanggil
  `set-paid` legacy (`termId`); baris `CashOutSchedule` legacy tetap memakai
  tombol **Tandai Lunas** seperti sebelumnya. Termin terkunci Snapshot tidak
  menampilkan aksi. DTO periode memuat `giroNumber`/`giroDueDate` agar dialog
  memiliki konteks giro.

### Konsistensi Aksi Termin dengan Metode Pembayaran (2026-12-20)

`availableTermActions()` di `finance-po-action-dialog.tsx` (dipakai tab Cash
Flow dan halaman Semua PO) menentukan aksi dari **status + metode**:

| Status | Metode | Aksi yang tampil |
| --- | --- | --- |
| `BELUM_BAYAR` | `GIRO` | **Serahkan Giro** |
| `BELUM_BAYAR` | `TRANSFER` / `CASH` / null | **Bayar Termin** |
| `GIRO_BEREDAR` | `GIRO` | **Cairkan Giro**, **Batalkan Status Pembayaran** |
| `LUNAS` | apa pun | **Batalkan Status Pembayaran** |

Dengan aturan ini tombol **Serahkan Giro** tidak lagi muncul pada termin
ber-metode transfer (dan tombol **Bayar Termin** tidak muncul pada termin
giro yang belum diserahkan, karena aksi `bayar` mengubah metode menjadi
TRANSFER/CASH). Bila giro batal, alurnya: **Batalkan Status Pembayaran** →
ubah metode di editor termin (`ADMIN`/`PURCHASING`) → **Bayar Termin**.

## Pengujian

- `src/core/engine/__tests__/paymentTerms.test.ts` (12 test) — resolusi,
  rekonsiliasi `CQ = 0`, tanggal efektif (termasuk giro beredar), view
  termin vs fallback legacy, agregasi, format tanggal.
- `src/core/engine/__tests__/financePo.test.ts` — KPI giro dan urutan baris
  termin.
- `src/server/__tests__/financePoValidation.test.ts` — filter view/metode/
  tanggal, skema penggantian termin, aksi termin.
- `src/components/finance/__tests__/finance-po-view.test.tsx` — KPI, toggle
  Per Termin, visibilitas aksi per role, export Excel, empty state.
- `src/components/finance/__tests__/finance-po-action-dialog.test.ts` —
  `availableTermActions` per kombinasi status × metode (TRANSFER, CASH, GIRO).
- `src/components/projects/__tests__/finance-closing-buttons.test.tsx` —
  tombol aksi termin di tab Cash Flow: termin TRANSFER tanpa **Serahkan Giro**,
  termin GIRO hanya **Serahkan Giro**, serta GIRO_BEREDAR/terkunci.

## Catatan & Tindak Lanjut

- `src/server/services/reminderService.ts` sengaja tidak diubah pada iterasi
  ini: pengingat jatuh tempo 2 mingguan masih memindai `CashOutSchedule`.
  Tindak lanjut: perluas pemindaian ke `PoPaymentTerm` berstatus `BELUM_BAYAR` /
  `GIRO_BEREDAR` agar pengingat mencakup termin fleksibel.
- Kunci unik anti-duplikasi notifikasi saat ini `(userId, purchaseOrderId,
  installmentType, overdueCycle)`; penyesuaian diperlukan bila reminder
  diperluas ke termin.

## Status verifikasi 2026-12-17

- `npx prisma validate` & `npx prisma generate` sukses; `npx prisma db push`
  menyinkronkan tabel `po_payment_terms` tanpa kehilangan data.
- `npx tsc --noEmit` lulus.
- `npx vitest run` 34 file / 334 test lulus.
- `npx next build` sukses.

## Status verifikasi 2026-12-20 (konsistensi aksi termin)

- `npx tsc --noEmit` lulus.
- `npx vitest run` 51 file / 455 test lulus.
- `npx next build` sukses.
