# Master Data Global (Proyek, Supplier, Material, Subkon)

Modul referensi global untuk menyimpan data induk proyek, supplier, material, dan
subkontraktor yang dipakai bersama seluruh proyek. Halaman: `/master`
(grup sidebar **Master Data**), khusus role `ADMIN`.

Sejak 2026-12-20 tab **Master Proyek** menjadi pusat daftar proyek (tambah + edit
identitas, lead-time, dan ringkasan kontrak). Tab Master di workspace proyek
(`/projects/[id]?tab=master`) kini hanya mengelola **Anggota Proyek**.

## 1. Ringkasan

- Sebelumnya `supplier` hanya teks bebas pada `PurchaseOrderItem.supplierName`
  dan belum ada master material/subkon.
- Modul ini menambahkan tiga tabel master terpisah tanpa mengubah tabel lama.
- Iterasi ini **master-only**: form PO tetap memakai teks bebas sampai tahap
  integrasi berikutnya.
- Semua mutasi dicatat ke `ActivityLog` (entity `Supplier`, `MaterialMaster`,
  `Subcontractor`) di dalam transaksi yang sama.

## 2. Navigasi & Hak Akses

| Role | Melihat menu | Kelola data |
| --- | --- | --- |
| `ADMIN` | ya | ya (tambah/ubah/aktif-nonaktif/hapus material) |
| `DIREKSI` | tidak | tidak |
| `PIC_PROYEK` | tidak | tidak |
| `PM_PROYEK` | tidak | tidak |
| `PURCHASING` | tidak | tidak |
| `KEUANGAN` | tidak | tidak |

RBAC ditegakkan di backend lewat `assertFieldPermissions` + `authorizeGlobalAccess(..., ['ADMIN'])`.
Menu hanya disembunyikan di UI; API tetap menolak role lain dengan `403`.

## 3. Struktur Data

### `Supplier` (`suppliers`)

| Field | Tipe | Wajib | Catatan |
| --- | --- | --- | --- |
| `code` | string unik | ya (auto) | `SUP-0001` bila kosong |
| `name` | string unik | ya | |
| `category` | enum `SupplierCategory` | ya | `MATERIAL`, `JASA`, `ALAT`, `LAINNYA` |
| `contactPerson`, `phone`, `email` | string? | tidak | email divalidasi |
| `address`, `city` | string? | tidak | |
| `npwp` | string? | tidak | |
| `bankName`, `bankAccountNumber`, `bankAccountName` | string? | tidak | |
| `defaultPaymentTermDays` | int | ya | default 30, maks. 365 |
| `isActive` | boolean | ya | default true; nonaktif tidak perlu dihapus |
| `notes` | string? | tidak | |

### `MaterialMaster` (`material_masters`) — versi umum

| Field | Tipe | Wajib | Catatan |
| --- | --- | --- | --- |
| `code` | string unik | ya (auto) | `MAT-0001` bila kosong |
| `name` | string | ya | duplikat nama + satuan ditolak |
| `category` | enum `MaterialCategory` | ya | `UTAMA` atau `BANTU` |
| `unit` | string | ya | m, m², m³, kg, sak, batang, pcs, lot, unit, dll. |

Versi ini sengaja tanpa harga, stok, merek, atau spesifikasi. Roadmap:
konversi satuan, harga acuan, dokumen/gambar, relasi ke item anggaran & PO,
serta stok.

### `Subcontractor` (`subcontractors`)

| Field | Tipe | Wajib | Catatan |
| --- | --- | --- | --- |
| `code` | string unik | ya (auto) | `SUB-0001` bila kosong |
| `name` | string unik | ya | |
| `workScope` | string | ya | mis. Pondasi, Mekanikal, Finishing |
| `contactPerson`, `phone`, `email` | string? | tidak | |
| `address`, `city` | string? | tidak | |
| `npwp`, `nib` | string? | tidak | |
| `bankName`, `bankAccountNumber`, `bankAccountName` | string? | tidak | |
| `defaultPaymentTermDays` | int | ya | default 30 |
| `isActive` | boolean | ya | default true |
| `notes` | string? | tidak | |

## 4. UI

- Empat sub-tab: **Master Proyek** (default), **Master Supplier**,
  **Master Material**, **Master Subkon**. Hanya tab aktif yang di-query oleh
  server.
- KPI mini (5 kartu): proyek (total + aktif), supplier aktif, jumlah material
  (utama/bantu), subkon aktif, dan total master (proyek + supplier + material +
  subkon). KPI dihitung dengan `COUNT`, bukan dari seluruh baris.
- Tabel maksimal **10 baris per halaman** dengan kontrol **Sebelumnya/Berikutnya**
  dan info rentang (`1–10 dari 1000`).
- Pencarian **debounce 300 ms** dan **multi-filter** (q + status + kategori)
  dikerjakan di server; kombinasi filter memakai `AND`. State filter dan halaman
  tersimpan di URL sehingga tombol back dan tautan langsung berfungsi.
- Badge kategori/status, serta aksi **Ubah** dan **Nonaktifkan/Aktifkan**
  (material: **Ubah** dan **Hapus**).
- Field **Kode** tidak ditampilkan pada dialog tambah/ubah supplier, material,
  maupun subkon; kode dibuat server-side dan hanya tampil di tabel daftar.
- Dialog tambah/ubah memakai `Modal`, `Field`, `Alert` error di dalam modal,
  toast global, tombol `Batal` bertipe `button`, dan guard anti klik ganda
  (state `loading` dilepas di `finally`).

### 4.1 Master Proyek (`/master?tab=proyek`)

- Tabel daftar proyek lintas workspace (kode, nama + status, lokasi/owner, nilai
  kontrak, periode cash flow, jumlah anggota) dengan pencarian (kode/nama/
  lokasi/owner) dan filter status `ProjectStatus` (`PERENCANAAN`, `AKTIF`,
  `DITUNDA`, `SELESAI`, `ARSIP`). Data berasal dari query yang sama dengan
  Daftar Proyek Portfolio Dashboard sehingga proyek baru otomatis muncul di
  dashboard.
- Tombol **Tambah Proyek** (di atas tabel, `type="button"`) membuka
  `NewProjectDialog`. Dialog dipindah dari dashboard ke
  `src/components/master/new-project-dialog.tsx` dan diberi prop opsional
  `onCreated`; saat dipakai di Master Proyek, sukses tambah hanya menutup dialog
  dan `router.refresh()` (tetap di daftar), bukan membuka workspace.
- Tombol **Edit** per baris mengarah ke halaman `/master/proyek/[id]` (ADMIN).
  Halaman ini berisi **Identitas Proyek + Lead-Time** dan **Ringkasan Kontrak**
  yang sebelumnya berada di tab Master workspace:
  - Simpan identitas memakai `PATCH /api/projects/[id]` (payload `project` +
    `leadTimes` yang sama).
  - Ringkasan kontrak memakai `ContractDialog` dan `POST`/`DELETE` endpoint
    kontrak yang sudah ada.
  - Tautan **Kelola Anggota di Workspace** mengarah ke
    `/projects/[id]?tab=master`.
- Tombol **Tambah Proyek Baru** dihapus dari header Portfolio Dashboard; empty
  state ADMIN menautkan ke `/master?tab=proyek`.
- Tab **Master** di workspace proyek diganti label menjadi **Master Anggota** dan
  hanya berisi tabel Anggota Proyek + `MemberDialog` (ditambah banner tautan ke
  Master Proyek untuk ADMIN).

## 5. API

Tab Master Proyek tidak menambah endpoint baru: daftar dimuat oleh Server
Component `/master` (`listProjectMasters`, khusus ADMIN), sedangkan mutasi
memakai endpoint proyek, kontrak, dan anggota yang sudah ada. Pagination dan
filter proyek memakai `projectMasterListQuerySchema` (`q`, `status` enum
`ProjectStatus`, `page`, `pageSize` maks. 10).

| Metode & path | Kegunaan |
| --- | --- |
| `GET /api/master/suppliers?q=&status=&category=&page=&pageSize=` | daftar supplier |
| `POST /api/master/suppliers` | tambah supplier |
| `PATCH /api/master/suppliers/[id]` | ubah supplier / status aktif |
| `GET /api/master/materials?q=&category=&page=&pageSize=` | daftar material |
| `POST /api/master/materials` | tambah material |
| `PATCH /api/master/materials/[id]` | ubah material |
| `DELETE /api/master/materials/[id]` | hapus material |
| `GET /api/master/subcontractors?q=&status=&page=&pageSize=` | daftar subkon |
| `POST /api/master/subcontractors` | tambah subkon |
| `PATCH /api/master/subcontractors/[id]` | ubah subkon / status aktif |

`GET` daftar mengembalikan `{ page: { items, total, page, pageSize, totalPages } }`
dengan `pageSize` maksimal 10 (default 10). Semua route memakai
`toErrorResponse(error, { route, method, userId })`. Error bisnis:
`404` data tidak ditemukan, `409` kode/nama duplikat, `422` payload tidak valid,
`403` role selain ADMIN.

## 6. Pagination & Optimasi Kinerja

- **Database:** `findMany` dibatasi `take: 10` + `skip`, didahului `count` pada
  `where` yang sama; halaman dijepit ke rentang valid. Index komposit ditambahkan:
  `suppliers(isActive, name)`, `subcontractors(isActive, name)`,
  `material_masters(category, name)`.
- **Backend:** filter `q/status/category` dijalankan di `WHERE` (bukan di
  browser), `pageSize` dibatasi 10. KPI memakai `COUNT` per kategori/status.
- **Frontend:** URL adalah sumber kebenaran (`?tab=&page=&q=&status=&category=`),
  pencarian di-debounce 300 ms, dan `router.refresh()` setelah mutasi hanya
  memuat ulang halaman aktif.
- **Hasil ukur 2026-12-19 (1000 baris per master):** payload supplier turun dari
  **495,2 KB** (1000 baris) menjadi **4,9 KB** (10 baris); material dari
  **185,4 KB** menjadi **1,8 KB**. Waktu query 2,75–17,47 ms
  (count, halaman 1, halaman 100 + q, filter kategori, filter aktif + q).
- **Ditunda:** index trigram (`pg_trgm`) untuk `ILIKE '%kata%'` lintas kolom;
  baru diperlukan saat data tumbuh besar dan hasil ukur menunjukkan perlu.

## 7. Aturan Bisnis

1. Kode dibuat otomatis oleh sistem saat data baru dibuat (prefix + urutan 4
   digit: `SUP-0001`, `MAT-0001`, `SUB-0001`). Tidak ada input atau aksi ubah
   kode di UI maupun API; kode hanya ditampilkan di tabel daftar.
2. Nama supplier/subkon unik. Material dianggap duplikat bila nama (case-insensitive)
   dan satuan sama.
3. Supplier/subkon tidak dihapus permanen: gunakan `isActive = false`.
   Material dihapus permanen karena belum direferensikan entitas lain; bila nanti
   sudah dipakai PO, tambahkan `isActive` dan ubah aksi menjadi nonaktif.
4. Field di luar `ENTITY_FIELDS` ditolak (field-level guard), termasuk `id`,
   `createdAt`, dan `updatedAt`.
5. Activity log menyimpan snapshot lama/baru pada CREATE/UPDATE/DELETE.

## 8. File Terkait

- Skema: `prisma/schema.prisma` (`Supplier`, `MaterialMaster`, `Subcontractor`,
  enum `SupplierCategory`, `MaterialCategory`).
- Validasi: `src/server/validation/masterData.ts`.
- Service: `src/server/services/masterDataService.ts`.
- Helper URL/pagination murni: `src/lib/master.ts`.
- RBAC: `src/server/rbac/constants.ts`.
- Navigasi: `src/lib/app-navigation.ts`, `src/lib/roles.ts`.
- Halaman: `src/app/master/page.tsx`, `src/app/master/proyek/[id]/page.tsx`,
  `src/app/master/loading.tsx`.
- Komponen: `src/components/master/` (`master-data-page.tsx`, `master-query.ts`,
  `master-pagination.tsx`, `project-tab.tsx`, `project-master-detail.tsx`,
  `project-identity-form.tsx`, `project-contract-summary.tsx`,
  `new-project-dialog.tsx`, tab & dialog supplier/material/subkon).
- Service daftar proyek: `src/server/services/projectMasterService.ts`
  (`listProjectMasters`, `MasterProjectDTO`).
- API: `src/app/api/master/` (supplier/material/subkon); proyek memakai
  `/api/projects*` yang sudah ada. Pemilih supplier PO memakai
  `GET /api/master/suppliers/options?q=`.
- Komponen pemilih supplier: `src/components/projects/supplier-picker-modal.tsx`
  (dipakai `purchase-order-dialog.tsx`).
- Tes: `src/server/__tests__/masterDataValidation.test.ts`,
  `src/lib/__tests__/master.test.ts`,
  `src/components/master/__tests__/master-data-buttons.test.tsx`,
  `src/components/master/__tests__/project-master.test.tsx`,
  `src/components/dashboard/__tests__/portfolio-dashboard.test.tsx`,
  `src/components/dashboard/__tests__/project-member-buttons.test.tsx`.

## 9. Verifikasi

Tanggal 2026-12-19:

- `npx prisma db push` sukses (index komposit tersinkron).
- `npx vitest run` 51 file / 460 test lulus.
- `npx tsc --noEmit` lulus.
- `npx next build` sukses (`/master` dan seluruh route `/api/master/*` terdaftar).

Tanggal 2026-12-20 (Master Proyek & pemindahan form ke `/master`):

- `npx tsc --noEmit` lulus.
- `npx vitest run` 52 file / 473 test lulus.
- `npx next build` sukses (termasuk `/master/proyek/[id]`).

Tanggal 2026-12-20 (Pemilih supplier pada dialog PO):

- `npx next typegen` sukses (tipe route lama `/api/master/suppliers/quick`
  dihapus dari `.next/types`).
- `npx tsc --noEmit` lulus.
- `npx vitest run` 53 file / 480 test lulus.
- `npx next build` sukses (termasuk `/api/master/suppliers/options`).

Tanggal 2026-12-20 (Kode otomatis tanpa UI input/ubah):

- `npx tsc --noEmit` lulus.
- `npx vitest run` 53 file / 480 test lulus.
- `npx next build` sukses.

## 10. Pemilih Supplier pada Dialog PO (Ditambahkan 2026-12-20)

- **Field Supplier PO:** di `purchase-order-dialog.tsx` input teks bebas diganti
  tombol `type="button"` (`aria-haspopup="dialog"`) yang membuka
  `SupplierPickerModal`. Saat PO belum punya supplier tombol menampilkan
  **Tambah**; bila sudah ada menampilkan nama supplier + **Edit** (membuka modal
  yang sama untuk mengganti atau mengosongkan). Nilai tetap disimpan ke kolom
  teks `PurchaseOrderItem.supplierName` (tanpa perubahan skema).
- **Isi modal:** search bar di atas; daftar supplier muncul setelah user
  mengetik (debounce 300 ms), **maksimal 5 hasil** (`SUPPLIER_OPTION_LIMIT`),
  hanya supplier aktif, urut nama. Tiap baris hanya berisi **nama supplier +
  tombol Tambah** (baris terpilih ditandai "Dipilih" dan nonaktif). Tidak ada
  paginasi maupun pemuatan seluruh master. Supplier hanya dipilih dari master
  supplier yang sudah ada; **tidak ada form tambah supplier baru** di modal ini
  (supplier baru tetap dibuat lewat `/master?tab=supplier` oleh ADMIN).
- **API & RBAC:** `GET /api/master/suppliers/options?q=` (maks. 5 hasil
  `{ id, name }`; `q` kosong → `[]`) boleh diakses **ADMIN** dan
  **PURCHASING** melalui `listSupplierOptions` di `masterDataService.ts`.
  Endpoint & izin master supplier penuh tetap ADMIN-only.
- **Tumpukan modal:** `Escape` saat modal pemilih terbuka hanya menutup modal
  pemilih (modal PO mengabaikan `onClose` selama pemilih terbuka); modal pemilih
  dirender di luar `<form>` PO.
- **Tes:** `src/components/projects/__tests__/supplier-picker.test.tsx`,
  `procurement-buttons.test.tsx` (alur pilih supplier), dan
  `src/server/__tests__/masterDataValidation.test.ts` (query opsi).

## 11. Seed Master Data Demo (Ditambahkan 2026-12-20)

- `prisma/seed.ts` mengisi master data global pada mode demo (bukan
  `NODE_ENV=production`) hingga **1000 baris per jenis**: supplier, material,
  dan subkon.
- Nomor kode melanjutkan urutan `SUP-####`, `MAT-####`, `SUB-####` yang sudah
  tersimpan dan `createMany({ skipDuplicates: true })` membuat proses idempoten
  (dijalankan ulang tidak menggandakan data).
- Supplier/subkon dibuat bervariasi (kategori, kota, bank, termin pembayaran,
  status aktif) dan material memakai nama material umum dengan satuan
  bergilir, sehingga pencarian, filter, pagination 10 baris, dan KPI dapat
  diuji dengan dataset besar.
- Verifikasi 2026-12-20: `npx prisma db seed` dua kali sukses
  (supplier/material/subkon = 1000/1000/1000; run kedua tidak menambah baris)
  dan `npx tsc --noEmit` lulus.

## 12. Tindak Lanjut

- Prefill material pada item anggaran.
- Pemakaian subkon pada modul penugasan/termin subkontraktor.
- Status aktif material saat sudah direferensikan entitas lain.

## 13. Akses Estimator ke Master Data (Ditambahkan 2026-12-22)

- `MASTER_DATA_ROLES` kini `['ADMIN', 'ESTIMATOR']`, sehingga menu Master Data tampil untuk Estimator.
- Guard halaman `/master` dan `/master/proyek/[id]` menerima ADMIN dan ESTIMATOR.
- `masterDataService` memakai `MASTER_ACCESS_ROLES = ['ADMIN', 'ESTIMATOR']` untuk seluruh operasi baca/tulis supplier, material, subkon, proyek, dan opsi material.
- Kebijakan RBAC Estimator mencakup field/aksi `Project`, `Contract`, `Supplier`, `MaterialMaster`, dan `Subcontractor`, setara ADMIN pada modul ini.
- Estimator tetap dapat mengisi Budget Proyek di modul Estimasi.
- Akun demo `estimator` dan `qs` tersedia; password default demo `f2m12345` (dapat diganti lewat `DEMO_ACCOUNT_PASSWORD`).

## 14. Impor Massal Material dari Daftar Markdown (Ditambahkan 2026-12-23)

- Script `scripts/import-material-master.ts` membaca empat file daftar material di root proyek lalu mengisi Master Material:
  - `Download Daftar Material Kabel (.md).md` -> `UTAMA`
  - `Download daftar_material_pipa_bs.md` -> `UTAMA`
  - `Download Daftar Material Pipa PVC & PPR (.md).md` -> `UTAMA`
  - `Download Daftar Material Fitting BS (.md).md` -> `BANTU`
- Aturan: nama dinormalisasi (uppercase, spasi dirapikan, kutip tipografis menjadi `"`), satuan dibaca dari kolom `SATUAN` tiap baris, duplikat per (nama, satuan) dilewati, dan kode dibuat otomatis `MAT-####` berurutan.
- Idempoten: material dengan nama + satuan yang sudah ada di database tidak ditambahkan lagi.
- Jalankan dengan `npx tsx --env-file=.env scripts/import-material-master.ts`.
- Hasil 2026-12-23: gelombang pertama (Kabel + Pipa BS) 392 baris -> 377 unik, diimpor `MAT-1001` - `MAT-1377`. Gelombang kedua (Pipa PVC & PPR + Fitting BS) 538 baris -> 529 unik, diimpor `MAT-1378` - `MAT-1906` (108 pipa PVC/PPR `UTAMA`, 421 fitting `BANTU`). Total Master Material 1906 baris; run ulang mengimpor 0 baris dan tidak ada duplikat nama + satuan.
