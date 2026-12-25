# Modul Purchasing: Purchase Order (PO Master + PO Detail)

Dokumen ini mencatat implementasi modul PO Purchasing berbasis database: header PO
(`po_master`), detail material (`po_detail`), approval Direksi, dan penautan 1:1 ke item PO F2M.

## Ringkasan

- PO dibuat per proyek oleh `PURCHASING`/`ADMIN`, nomor PO dibuat otomatis server.
- PO memiliki dua jenis: **PO Project** (sumber FPB Utama + Bantu) dan **PO Non Project**
  (sumber FPB Non Project).
- PO diajukan lalu disetujui/ditolak oleh `DIREKSI`.
- Hanya PO berstatus `DISETUJUI` dan belum tertaut yang dapat dipilih di F2M.
- Saat ditautkan: `poValue` disalin penuh dan terkunci; MOS dan termin tetap di F2M.
- **1 PO Master = 1 item PO F2M** ditegakkan oleh unique constraint.

## Skema

Enum baru:

- `PurchaseOrderType`: `PROJECT`, `NON_PROJECT`
- `PurchaseOrderApprovalStatus`: `DRAFT`, `DIAJUKAN`, `DISETUJUI`, `DITOLAK`

Model baru:

- `PurchaseOrder` (`po_master`): proyek, jenis PO, nomor unik, tanggal, supplier, brand header,
  catatan, subtotal, diskon header 1–3, total diskon, mode pajak, persen pajak, nominal pajak,
  grand total, status approval, jejak submit/approve/reject, pembuat.
- `PurchaseOrderLine` (`po_detail`): FK `purchaseOrderId`, referensi item FPB, material, UOM,
  qty, harga, diskon, harga budget, pool budget, total baris.
- Enum tambahan: `PurchaseOrderTaxMode` (`NON_TAX`/`TAXABLE`/`INCLUDE_TAX`) dan
  `PoDiscountType` (`PERCENTAGE`/`AMOUNT`).

Perubahan aditif pada model lama:

- `PurchaseOrderItem.purchaseOrderId String? @unique` dengan relasi `onDelete: Restrict`.
- `Project.purchaseOrders PurchaseOrder[]`.

## Nomor PO otomatis

`{urut 4 digit}/PO/{kode proyek}/ATI-SBY/{MM-yy}`

Contoh: `0001/PO/CTR/ATI-SBY/12-26`.

Counter per proyek memakai `OperationalDocumentCounter` dengan key `PO:{projectId}` dan periode
WIB. Nomor dibuat dalam transaksi yang sama dengan PO dan tidak dapat diubah.

## Alur approval

```
DRAFT ──ajukan──> DIAJUKAN ──setuju──> DISETUJUI (terkunci, muncul di picker F2M)
                        └──tolak──> DITOLAK ──revisi PO yang sama──> DIAJUKAN
```

- Buat/ubah/ajukan/hapus: `PURCHASING` atau `ADMIN`.
- Setuju/tolak: `DIREKSI` (semua user Direksi).
- Penolakan wajib menyertakan alasan dan dapat direvisi pada PO yang sama.
- Setiap mutasi dicatat ke `ActivityLog` (`PurchaseOrder`).

## Add From FPB

Sumber hanya FPB berstatus `DISETUJUI`:

| Jenis PO | Tipe FPB |
| --- | --- |
| `PROJECT` | `MATERIAL_UTAMA` + `MATERIAL_BANTU` |
| `NON_PROJECT` | `NON_PROJECT` |

- Material, spesifikasi, UOM, dan qty diambil dari snapshot FPB; harga diisi Purchasing.
- Qty PO tidak boleh melebihi sisa qty FPB (`qty disetujui − qty terpakai PO aktif`),
  divalidasi di server.
- Harga budget dari item Estimasi dilampirkan bila ada.

## Diskon header & pajak

`calculatePurchasingHeaderTotals` di `purchasingPo.ts` menghitung:

1. `subtotal = Σ lineTotal`.
2. Diskon header 1–3 diterapkan berurutan (persentase atau nominal), masing-masing dibatasi
   agar tidak melebihi dasar tersisa.
3. `dasar pajak = subtotal − total diskon header`.
4. `NON_TAX` → pajak 0, grand total = dasar.
5. `TAXABLE` → pajak = dasar × persen / 100, grand total = dasar + pajak.
6. `INCLUDE_TAX` → pajak = dasar × persen / (100 + persen), grand total = dasar.
7. Persentase PPN default 11% dan dapat dipilih 10/11/12% di UI.

Seluruh nilai dihitung ulang di server saat simpan; klien tidak boleh mengirim total. Grand total
setelah pajak menjadi `totalAmount` yang disalin ke `poValue` item PO F2M.

## Aturan peringatan budget

| Pool material | Peringatan |
| --- | --- |
| `KONTRAK` | Harga PO > harga budget → peringatan di harga |
| `ADDENDUM` | Tidak ada peringatan |
| `OVERBUDGET` | Peringatan di qty |
| FPB Bantu / Non Project | Tidak ada peringatan |

Engine murni: `src/core/engine/purchasingPo.ts` (`calculatePurchasingLine`,
`calculatePurchasingTotal`, `resolveBudgetWarning`, `fpbRemainingQty`, `isQtyWithinFpb`).
Semua nominal memakai `decimal.js`.

## Penautan ke F2M

Ada dua alur penautan PO Master Purchasing ke item PO F2M.

### A. Saat membuat PO (Pendekatan A, utama)

Dialog **Tambah PO** F2M menampilkan pemilih PO Master (khusus `ADMIN`/`PURCHASING` yang boleh mengisi detail). Saat master dipilih:

- `poNumber`, `supplierName`, `brand`, `poValue`, dan `isForecast` (dipaksa `false`) di-prefill lalu terkunci di UI; ada Alert info bahwa field mengikuti master.
- Mengosongkan pilihan mengembalikan field ke default mode buat.
- Payload `POST /api/projects/[id]/procurement` (entity `purchaseOrder`) menyertakan `purchaseOrderId`.
- Server memuat master (`PurchaseOrder` + `f2mItem`), memvalidasi proyek sama, status `DISETUJUI`, belum tertaut, lalu **menimpa** nilai dari master (nilai klien tidak dipercaya) dan membuat item PO + tautan 1:1 dalam satu transaksi.
- Termin awal 100% otomatis dibuat dengan `amount = totalAmount` master (CQ = 0), tanpa termin ganda.
- Pelanggaran unique `purchaseOrderId` (race dua request) dikembalikan sebagai `409 ConflictError` berpesan Indonesia.
- `purchaseOrderId` dicatat di `newValue` ActivityLog.
- Kontrak validasi `purchaseOrderUpsertSchema`: `purchaseOrderId` hanya boleh saat create (tanpa `id`); `budgetItemId` wajib; `poValue` wajib hanya bila `purchaseOrderId` tidak dikirim.

### B. Saat mengubah PO yang sudah ada

Endpoint: `POST /api/projects/[id]/procurement/[poId]/link-master`.

- Validasi proyek sama, PO Master `DISETUJUI`, belum tertaut, dan item PO belum tertaut.
- Menyalin `poNumber`, `supplierName`, `brand`, `poValue = totalAmount`, `isForecast = false`.
- Membuat termin awal 100% bila item belum punya termin.
- Setelah tertaut:
  - field tersebut ditolak server bila diubah (kecuali MOS dan termin),
  - item PO tidak dapat dihapus,
  - PO Master tidak dapat diubah/dihapus.
- Pilihan PO Master diambil dari `GET /api/purchasing/po/options?projectId=`.

## RBAC

- Baca: `ADMIN`, `DIREKSI`, `PURCHASING`, `KEUANGAN` (discoping keanggotaan proyek untuk non-global).
- Tulis: `ADMIN`, `PURCHASING`.
- Keputusan approval: `DIREKSI`.
- `DIREKSI` read-only pada data PO; aksi approve/reject adalah alur approval khusus.

## API

- `GET/POST /api/purchasing/po` — tambah `?view=summary` untuk daftar ringan tanpa array `lines` (`lineCount` dari `_count`).
- `GET/PATCH/DELETE /api/purchasing/po/[id]`
- `GET /api/purchasing/po/[id]/lines?page=1&pageSize=10` — baris material terpaginasi, maksimal 10 baris per request, respons berisi `total`, `totalPages`, dan `hasMore`.
- `POST /api/purchasing/po/[id]/action` (`submit`, `approve`, `reject`) — tambah `?view=summary` untuk respons aksi ringan tanpa `lines`.
- `GET /api/purchasing/po/[id]/fpb-source`
- `GET /api/purchasing/fpb-source?projectId=&poType=`
- `GET /api/purchasing/po/options?projectId=`
- `POST /api/projects/[id]/procurement/[poId]/link-master`

Semua route memakai `toErrorResponse(error, { route, method, userId })`.

## UI

- Halaman `/purchasing/po`: daftar PO + filter + editor master-detail.
- Komponen di `src/components/purchasing/po/`: `purchasing-po-workspace.tsx`,
  `purchasing-po-list.tsx`, `purchasing-po-editor.tsx`, `purchasing-po-fpb-modal.tsx`,
  `purchasing-po-draft.ts`.

## Tampilan Direksi

- `DIREKSI` membuka halaman yang sama, tetapi hanya melihat daftar PO ringan, tanpa editor dan tanpa tombol PO Baru.
- Setiap baris memiliki tombol **Lihat**; PO berstatus `DIAJUKAN` juga memiliki tombol **Setujui** dan **Tolak** di baris daftar dan di footer modal.
- Modal **Lihat** menampilkan header PO dan material yang dimuat per 10 baris melalui endpoint lines, dengan skeleton saat memuat awal dan saat scroll mendekati bawah (infinite scroll, berhenti saat `hasMore=false`).
- Approve meminta konfirmasi; penolakan wajib menyertakan alasan. Setelah berhasil, daftar direfresh dan event `f2m:approvals-changed` dikirim.
- Komponen Direksi: `direksi-po-workspace.tsx`, `direksi-po-list.tsx`, `direksi-po-detail-modal.tsx`, `po-reject-dialog.tsx`.
- ADMIN dan PURCHASING tetap memakai workspace editor lama tanpa perubahan perilaku.
- Dialog item PO F2M (`purchase-order-dialog.tsx`) mendapat pemilih PO Master pada mode buat
  maupun ubah. Mode buat: master dipilih, field dinomori/terkunci, dan tautan dibuat bersama
  item PO saat Simpan. Mode ubah: tombol **Tautkan** memanggil endpoint link-master; setelah
  tertaut status ditampilkan dan input supplier/brand/nilai/DP disembunyikan.
- Menu sidebar Finance → **PO Purchasing**.

## Verifikasi 2026-12-23

- `npx prisma db push --accept-data-loss` + `npx prisma generate` sukses.
- `npx tsc --noEmit` lulus.
- `npx vitest run` 67 file / 586 test lulus.
- `npx next build` sukses (exit 0), route `/purchasing/po` dan API terkait terdaftar.
- Baris `po_master` lama di-backfill: `subtotalAmount = totalAmount` agar rincian pajak konsisten.
- Penautan saat create (Pendekatan A) diuji lewat `purchase-order-dialog` (payload `purchaseOrderId`, field terkunci) dan `purchaseOrderUpsertSchema`.
