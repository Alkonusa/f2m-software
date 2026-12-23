# Operasional Kantor — Form Permintaan Barang (FPB)

Status: **Iterasi 2 (FPB berbasis volume, budget pool, dan approval berjenjang)**.
Purchase Order (PO) dan Tanda Terima Material (TTM) belum diimplementasikan.

---

## 1. Ruang Lingkup

Modul Operasional Kantor berdiri sendiri dan belum mengoneksikan FPB ke PO F2M,
termin pembayaran, atau snapshot periode. Iterasi ini mencakup:

- Form Permintaan Barang (FPB) dengan tiga tipe.
- Budget pool Kontrak, Addendum (KT), dan Overbudget.
- FPB berbasis **volume/qty**, tanpa harga.
- Approval berjenjang berakhir di Direksi.
- Nomor dokumen otomatis dan terkunci.
- Audit trail untuk setiap mutasi.

Di luar cakupan: PO, Tanda Terima Material, gudang/kartu stok, pembayaran, dan
export Excel FPB.

## 2. Tiga Tipe FPB

| Tipe | Kode | Proyek | Sumber item | Budgeting |
|---|---|---|---|---|
| Material Utama | `FPB-P` | Wajib | `EstimationBudgetItem` proyek | Ada; memakai pool budget header |
| Material Bantu | `FPB-MB` | Wajib | `MaterialMaster` kategori `BANTU` | Tidak ada pool |
| Non Project | `FPB-NP` | Wajib | `MaterialMaster` semua kategori | Tidak ada pool |

`FPB-P` hanya boleh memakai item estimasi yang sudah terhubung ke Master Material.
Material dan UOM FPB mengikuti item estimasi; satu FPB tidak boleh mencampur item
dari pool budget yang berbeda.

## 3. FPB Berbasis Volume

FPB adalah dokumen qty, bukan dokumen uang:

- Harga tidak diinput dan tidak ditampilkan di FPB.
- Ringkasan memakai **qty per UOM**, mis. `120 sak · 30 m3 · 8 unit`.
- Kelebihan qty ditampilkan sebagai minus per baris, bukan nominal Rupiah.
- Harga nantinya berada di PO.

Kolom `MaterialRequestItem.estimatedUnitPrice` dipertahankan nullable agar data
lama tidak rusak, tetapi tidak ditulis atau ditampilkan lagi oleh flow FPB.

## 4. Skema Data

Perubahan aditif:

- `EstimationBudgetHeader` — tambah `budgetKind`
  (`KONTRAK`/`ADDENDUM`/`OVERBUDGET`) dan `sourceReference?`.
  Enum baru: `EstimationBudgetKind`.
- `MaterialRequest` — tambah `budgetPool?` (jenis pool untuk FPB-P) dan status
  baru `PERLU_KLARIFIKASI`.
- `MaterialRequestItem` — tambah snapshot volume:
  `budgetQtySnapshot?`, `budgetUsedSnapshot?`, `remainingQtySnapshot?`,
  `overQty` (default 0).
- `MaterialRequestApproval` (`material_request_approvals`) — tahap approval:
  `step`, `approverRole`, `status`, `decidedById?`, `decidedAt?`, `note?`.
  Enum baru: `MaterialRequestApprovalStatus`
  (`MENUNGGU`/`DISETUJUI`/`DITOLAK`/`KLARIFIKASI`/`DIBATALKAN`).
- Role sistem baru `QS` pada enum `SystemRole`.
- `BudgetPool` (`budget_pools`, 2026-12-21) — registry identitas pool per
  proyek: `projectId`, `kind` (`EstimationBudgetKind`), `code`,
  `sourceReference?`, `notes?`. Unique `[projectId, kind, code]`; banyak pool
  per jenis diperbolehkan (`KT-01`, `KT-02`, dst.). Belum terhubung ke FPB,
  header Estimasi, atau item budget.

## 5. Nomor Dokumen

Pola umum:

```
{urut 4 digit}/{jenis}/{kode proyek atau nama ADMIN}/{branch}/{MM-yy}
```

Addendum (KT) menyisipkan segmen `KT` setelah jenis:

```
0222/FPB-P/RSPK/ATI-SBY/01-22
0002/FPB-P/KT/MTM/ATI-SBY/12-26
0163/FPB-MB/SPF/ATI-SBY/12-26
0349/FPB-NP/RSPK/FARHAN/ATI-SBY/12-26
```

Aturan:

- Segmen proyek = `Project.code`; FPB-NP menambahkan nama ADMIN pembuat.
- `ATI-SBY` adalah konstanta branch aplikasi.
- `MM-yy` dihitung menurut kalender **WIB**.
- Satu seri berjalan lintas tipe dan pool, tanpa reset tahunan/bulanan.
- Nomor dibuat server dan **terkunci** saat FPB dibuat.
- Fungsi murni: `buildMaterialRequestNumber` di `src/core/engine/operational.ts`.

## 6. Budget Pool & Rekonsiliasi Volume

Tiga jenis pool pada `EstimationBudgetHeader`:

| Pool | Sumber | Pemakaian |
|---|---|---|
| `KONTRAK` | Budget awal proyek | FPB-P |
| `ADDENDUM` | Addendum/VO/kerja tambah (KT) | FPB-P dengan segmen KT |
| `OVERBUDGET` | Plafon tambahan yang diinput ADMIN | FPB-P |

Aturan:

- Satu FPB hanya memakai satu pool; header budget dan item sumber harus sejenis.
- Saat submit dan approve, baris `EstimationBudgetItem` dikunci
  `SELECT … FOR UPDATE`, lalu sisa dan kelebihan dihitung.
- Qty FPB aktif lain (`DIAJUKAN`, `PERLU_KLARIFIKASI`, `DISETUJUI`)
  mengurangi sisa.
- Kelebihan qty **tidak diblokir**. FPB tetap dapat diajukan, tetapi baris
  ditandai kuning dan `overQty` disimpan sebagai snapshot untuk approver.
- Sisa negatif tetap ditampilkan negatif (tidak dijepit ke nol).
- KT tidak disubsidi silang dengan pool lain.
- Perbandingan budget vs PO, subsidi silang, dan laporan selisih akan menyusul
  saat modul PO Operasional tersedia.

Engine murni: `calculateFpbBudgetLines`, `summarizeQtyByUom`,
`fpbApprovalChainFor`, `activeApprovalStep`, dan `isFinalApproval` di
`src/core/engine/fpbBudget.ts`.

## 7. Approval Berjenjang

| Pool | Tahap 1 | Tahap akhir |
|---|---|---|
| `KONTRAK` | — | Direksi |
| `ADDENDUM` | QS | Direksi |
| `OVERBUDGET` | PIC Proyek | Direksi |
| Tanpa pool (MB/NP) | — | Direksi |

Alur status:

```
DRAFT → DIAJUKAN → (tahap approval) → DISETUJUI
                 ↘ PERLU_KLARIFIKASI → DIAJUKAN
                 ↘ DITOLAK
DRAFT / DIAJUKAN / PERLU_KLARIFIKASI / DISETUJUI → DIBATALKAN
```

- Tahap approval dibuat saat FPB diajukan.
- Hanya tahap aktif (`MENUNGGU`/`KLARIFIKASI`) yang dapat diputuskan.
- QS dan PIC harus anggota proyek dengan `projectRole` yang sama; Direksi
  bersifat global.
- Klarifikasi menghentikan FPB sampai pengaju menjawab.
- Penolakan membatalkan tahap berikutnya.
- ADMIN mengajukan, membatalkan, dan menjawab klarifikasi; ADMIN bukan approver.
- Direksi tetap read-only kecuali keputusan approval (pengecualian workflow).

## 8. RBAC

| Aksi | ADMIN | QS | PIC Proyek | DIREKSI |
|---|---|---|---|---|
| Lihat FPB | ✓ (semua) | ✓ (proyeknya) | ✓ (proyeknya) | ✓ (semua) |
| Buat / ubah / hapus draft | ✓ | – | – | – |
| Ajukan FPB | ✓ | – | – | – |
| Setujui / tolak / klarifikasi | – | tahap KT | tahap overbudget | tahap akhir |
| Jawab klarifikasi | ✓ | – | sebagai pengaju | – |
| Batalkan | ✓ | – | – | – |

Role lain ditolak `403` di backend. Persetujuan tidak memakai policy field
generik karena status adalah field sistem; otorisasinya ditegakkan eksplisit di
service.

## 9. API

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/api/operasional/fpb` | Daftar + KPI (filter q/type/status/project/page) |
| POST | `/api/operasional/fpb` | Buat FPB draft |
| GET | `/api/operasional/fpb/[id]` | Detail FPB |
| PATCH | `/api/operasional/fpb/[id]` | Ubah item/catatan FPB draft |
| DELETE | `/api/operasional/fpb/[id]` | Hapus FPB draft |
| POST | `/api/operasional/fpb/[id]/action` | `submit`, `approve`, `reject`, `clarify`, `answer`, `cancel` |
| GET | `/api/operasional/fpb/source/estimation?projectId=&q=` | Item budget + pool + sisa qty |
| GET | `/api/operasional/fpb/source/materials?q=&scope=BANTU\|ALL` | Master Material (maks. 15) |

Semua route memakai `toErrorResponse(error, { route, method, userId })`.

## 10. UI

- Sidebar grup **Operasional** → **Permintaan Barang** (`/operasional/fpb`)
  untuk ADMIN, DIREKSI, QS, dan PIC Proyek.
- Halaman daftar: KPI status, filter server-side (10 baris/halaman), badge pool,
  ringkasan volume per UOM, indikator baris over.
- Dialog buat/ubah: pemilihan tipe, proyek, item sumber, qty, catatan; harga
  tidak ditampilkan; peringatan kuning bila qty melebihi sisa.
- Dialog detail: rincian volume, snapshot sisa/kelebihan, riwayat approval, dan
  aksi sesuai tahap aktif.
- Mockup `/operasional/fpb/mockup` sudah dihapus; FPB Addendum/Overbudget kini
  punya halaman database sendiri di `/operasional/fpb/addendum` dan
  `/operasional/fpb/overbudget` (lihat `docs/FPB_ADDENDUM_OVERBUDGET.md`).

## 11. Pengujian

- `src/core/engine/__tests__/fpbBudget.test.ts` — rantai approval per pool,
  perhitungan sisa/kelebihan, sisa negatif, presisi desimal, ringkasan qty per
  UOM, dan tahap approval aktif/final.
- `src/server/__tests__/operationalValidation.test.ts` — validasi FPB dan aksi
  `reject`/`clarify`/`answer`.
- `src/components/operasional/__tests__/material-request-buttons.test.tsx` —
  KPI, tombol dialog, pemilih material, detail, approval Direksi, dan reject.

## 12. Batasan & Tindak Lanjut

- PO Operasional dan Tanda Terima Material belum ada.
- Belum ada notifikasi approval (model `Notification` masih khusus pembayaran/tagihan).
- Subsidi silang volume baru bisa dihitung per UOM yang sama; belum ada laporan.
- Budget pool baru berlaku untuk FPB-P; FPB-MB/NP tetap tanpa pool.
- Mockup lama belum diperbarui ke aturan qty-only.
- Seeder belum mengisi contoh pool Addendum/Overbudget dan rantai approval.
- Harga masih ada di modul Estimasi sampai PO Operasional menjadi sumber harga.
- Tabel `BudgetPool` baru berupa registry; belum ada service/API/UI, backfill,
  atau relasi ke FPB sehingga posisi sisa/over masih dihitung dari
  `EstimationBudgetItem` seperti sebelumnya.

## 13. Status Verifikasi (2026-12-21)

- `npx prisma validate` + `npx prisma db push` sukses (tabel `budget_pools`).
- `npx prisma generate` sukses (hentikan dev server dulu bila `EPERM` pada
  `query_engine-windows.dll.node`).
- `npx tsc --noEmit` lulus.
- `npx vitest run` 60 file / 541 test lulus.
- `npx next build` sukses.

## 14. Nomor Formulir Manual FPB (Ditambahkan 2026-12-23)

- **Latar belakang:** nomor FPB asli tertulis pada formulir kertas, sehingga pengguna harus mengisinya manual. Nomor internal sistem (`requestNumber`) tetap dibuat otomatis sebagai identitas internal.
- **Field baru:** `MaterialRequest.formNumber` dan `BudgetFpb.formNumber` (nullable di database, wajib untuk dokumen baru) dengan `@@unique([projectId, formNumber])`. Baris lama di-backfill dengan nomor internalnya.
- **Input & validasi:** `formNumberSchema` di `src/server/validation/common.ts` menormalisasi nomor (trim, spasi dirapatkan, uppercase) dan membatasi 3–80 karakter. FPB utama dan FPB Addendum/Overbudget wajib mengirim `formNumber` saat dibuat.
- **Kunci:** FPB utama hanya dapat mengubah nomor selama `DRAFT`; setelah diajukan nomor terkunci. FPB Addendum/Overbudget terkunci sejak dibuat karena tidak ada endpoint ubah.
- **Duplikat:** service menolak nomor yang sudah dipakai pada proyek yang sama dengan `409 ConflictError`; unique constraint database menjadi pengaman terakhir.
- **Tampilan:** daftar dan detail menampilkan nomor formulir sebagai nomor utama, nomor sistem sebagai teks kecil. Pencarian `q` mencakup `formNumber`.
- **Berkas utama:** `src/core/engine/documentNumber.ts`, `src/server/validation/common.ts`, `src/server/validation/operational.ts`, `src/server/services/materialRequestService.ts`, `src/server/services/budgetFpbService.ts`, dialog/daftar FPB di `src/components/operasional/`.

## 15. Verifikasi 2026-12-23

- `npx prisma validate`, `npx prisma db push --accept-data-loss`, dan `npx prisma generate` sukses.
- `npx tsc --noEmit` lulus.
- `npx vitest run` lulus.
- `npx next build` sukses.
