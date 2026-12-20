# Operasional Kantor — Form Permintaan Barang (FPB)

Status: **Iterasi 1 (FPB saja)**. Purchase Order (PO) dan Tanda Terima Material (TTM)
belum diimplementasikan dan akan direncanakan terpisah agar alur tidak bercampur.

---

## 1. Ruang Lingkup

Modul Operasional Kantor berdiri sendiri dan **tidak dikoneksikan ke F2M** (cash flow,
PO F2M, termin pembayaran, atau snapshot periode). Iterasi ini hanya mencakup:

- Form Permintaan Barang (FPB) dengan tiga tipe.
- Alur draft → diajukan → disetujui/ditolak.
- Validasi sisa budget untuk FPB Material Utama.
- Nomor dokumen otomatis dan terkunci.
- Audit trail untuk setiap mutasi.

Di luar cakupan: PO, Tanda Terima Material, gudang/kartu stok, pembayaran, dan export Excel.

## 2. Tiga Tipe FPB

| Tipe | Kode | Proyek | Sumber item | Budgeting |
|---|---|---|---|---|
| Material Utama | `FPB-P` | Wajib | `EstimationBudgetItem` proyek | Ada; qty dibatasi sisa budget |
| Material Bantu | `FPB-MB` | Wajib | `MaterialMaster` kategori `BANTU` | Tidak ada |
| Non Project | `FPB-NP` | Wajib | `MaterialMaster` semua kategori (UTAMA & BANTU) | Tidak ada |

## 3. Skema Data

Aditif, tanpa mengubah tabel lama:

- `MaterialRequest` (`material_requests`) — header FPB: `requestNumber` unik, `type`,
  `status`, `projectId?`, `requestedById`, `submittedAt`, `approvedById/At`,
  `rejectedById/At`, `rejectedReason`, `notes`.
- `MaterialRequestItem` (`material_request_items`) — baris material dengan snapshot
  `materialName`, `specification`, `deskripsiTarikan`, `uom`, `qtyRequested`,
  `estimatedUnitPrice?`, serta referensi opsional ke `EstimationBudgetItem` atau
  `MaterialMaster`.
- `OperationalDocumentCounter` (`operational_document_counters`) — counter nomor dokumen
  (`key = FPB`) yang di-increment dalam transaksi yang sama.

Enum baru: `MaterialRequestType`, `MaterialRequestStatus`.

## 4. Nomor Dokumen

Pola:

```
{urut 4 digit}/{jenis}/{kode proyek atau nama ADMIN}/{branch}/{MM-yy}
```

Contoh:

```
0222/FPB-P/RSPK/ATI-SBY/01-22
0163/FPB-MB/SPF/ATI-SBY/12-26
0349/FPB-NP/RSPK/FARHAN/ATI-SBY/12-26
```

Aturan:

- Segmen ketiga = `Project.code` (wajib untuk semua tipe, termasuk Non Project);
  FPB-NP menambahkan segmen keempat = nama ADMIN pembuat
  (huruf besar, spasi/karakter khusus menjadi `-`).
- `ATI-SBY` adalah konstanta branch aplikasi.
- `MM-yy` dihitung dari tanggal pembuatan dokumen menurut kalender **WIB**.
- Satu seri berjalan untuk semua tipe FPB, mulai `0001`, tanpa reset tahunan/bulanan.
- Nomor dibuat server dan **terkunci** (tidak dapat diedit pengguna).
- Fungsi murni: `buildMaterialRequestNumber` di `src/core/engine/operational.ts`.

## 5. Aturan Bisnis & Status

Status iterasi ini:

```
DRAFT → DIAJUKAN → DISETUJUI
                 ↘ DITOLAK
DRAFT / DIAJUKAN / DISETUJUI → DIBATALKAN
```

- Hanya `DRAFT` yang dapat diubah atau dihapus.
- Approval bersifat **penuh atau tolak**; tidak ada qty parsial.
- `DIPROSES_PO` dan `SELESAI` sengaja belum dimasukkan ke enum sampai modul PO dibuat.
- FPB Material Utama divalidasi terhadap
  `qty budget − Σ qty FPB aktif lain (DIAJUKAN/DISETUJUI)`.
  Baris budget dikunci dengan `SELECT … FOR UPDATE` saat validasi agar dua pengajuan
  bersamaan tidak melebihi budget.
- Nama/UOM item bersumber tidak dipercaya dari klien; server mengambil snapshot dari
  Estimation Budget atau Master Material. FPB-NP memakai Master Material tanpa filter
  kategori; proyek wajib dipilih untuk atribusi, tetapi tanpa budgeting.
- FPB yang sudah diajukan tidak dapat diedit; ADMIN dapat membatalkannya.

## 6. RBAC

| Aksi | ADMIN | DIREKSI |
|---|---|---|
| Lihat FPB | ✓ | ✓ |
| Buat / ubah / hapus draft | ✓ | – |
| Ajukan FPB | ✓ | – |
| Setujui / tolak | ✓ | ✓ |
| Batalkan | ✓ | – |

Role lain tidak melihat menu dan ditolak `403` di backend. Approval DIREKSI adalah
pengecualian workflow yang sah (status adalah field sistem, bukan field bisnis), sehingga
tidak memakai policy field generik; otorisasinya ditegakkan eksplisit di service.

## 7. API

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/api/operasional/fpb` | Daftar + KPI (filter q/type/status/project/page) |
| POST | `/api/operasional/fpb` | Buat FPB draft |
| GET | `/api/operasional/fpb/[id]` | Detail FPB |
| PATCH | `/api/operasional/fpb/[id]` | Ubah item/catatan FPB draft |
| DELETE | `/api/operasional/fpb/[id]` | Hapus FPB draft |
| POST | `/api/operasional/fpb/[id]/action` | `submit`, `approve`, `reject`, `cancel` |
| GET | `/api/operasional/fpb/source/estimation?projectId=&q=` | Item budget + sisa qty |
| GET | `/api/operasional/fpb/source/materials?q=&scope=BANTU\|ALL` | Master Material (maks. 15); `BANTU` untuk FPB-MB, `ALL` untuk FPB-NP |

Semua route memakai `toErrorResponse(error, { route, method, userId })`.

## 8. UI

- Sidebar grup **Operasional** → **Permintaan Barang** (`/operasional/fpb`), khusus
  ADMIN & DIREKSI.
- Halaman daftar: KPI status, filter server-side (10 baris/halaman), tabel, pagination.
- Dialog buat/ubah: pemilihan tipe, proyek, item sumber, qty, catatan; nomor FPB
  dipratinjau sebagai pola dan dibuat server saat disimpan.
- Dialog detail: rincian item, status, dan aksi sesuai role.
- Kolom **Catatan** tampil di tabel daftar. Pencarian `q` mencakup nomor FPB, catatan,
  kode/nama proyek, pemohon, dan nama material. Pola kebiasaan manual seperti `*pipa*`
  atau `FPB *3192419*` dinormalkan menjadi pencarian contains (`pipa`, `FPB 3192419`).
- Standar umpan balik: `Alert` di modal + toast, tombol `loading`/`aria-busy`,
  guard klik ganda, dan `finally` melepas loading.

## 9. Pengujian

- `src/core/engine/__tests__/operational.test.ts` — format nomor (termasuk tiga contoh
  pengguna), padding, branch, normalisasi segmen, periode WIB, sisa budget, dan
  penjumlahan desimal.
- `src/components/operasional/__tests__/material-request-buttons.test.tsx` — KPI, tombol
  dialog, tipe Non Project, pemuatan detail, dan aksi approve.

## 10. Batasan & Tindak Lanjut

- PO Operasional dan Tanda Terima Material belum ada.
- Belum ada kartu stok/gudang.
- Belum ada export Excel FPB.
- FPB Material Utama masih memakai `Project.code` apa adanya; bila kode proyek kosong
  atau berisi karakter khusus, engine menormalkannya.

## 11. Status Verifikasi (2026-12-20)

- `npx prisma generate` + `npx prisma db push` sukses (skema aditif).
- `npx tsc --noEmit` lulus.
- `npx vitest run` 58 file / 517 test lulus.
- `npx next build` sukses.
