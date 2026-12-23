# 01 — Produk: Tujuan, Aktor, Modul, dan Alur

## 1. Tujuan produk

F2M Schedule MOS & Cash Flow menggantikan pengelolaan jadwal material dan arus kas proyek konstruksi yang sebelumnya berbasis Excel menjadi aplikasi web multi-proyek dengan database relasional yang presisi, cepat, dan aman.

Sasaran yang harus dipertahankan saat rebuild:

- **Multi-proyek:** satu master proyek = satu proyek; dashboard portofolio menggabungkan seluruh proyek.
- **Presisi keuangan:** tidak ada pembulatan tersembunyi; seluruh nominal Rupiah dihitung dengan `decimal.js`.
- **Terlacak:** setiap mutasi data tercatat di audit log, periode yang ditutup tidak dapat diubah diam-diam.
- **Terotorisasi:** hak akses ditegakkan di backend per role dan per field, bukan hanya dengan menyembunyikan tombol.
- **Dapat dioperasikan:** berjalan di Docker dengan PostgreSQL, seeder, dan cron pengingat.

## 2. Aktor dan tanggung jawab

| Role | Ringkasan wewenang |
| --- | --- |
| `ADMIN` | Akses penuh seluruh proyek dan modul, manajemen user, master data, FPB, snapshot/reopen |
| `DIREKSI` | Read-only lintas proyek; keputusan approval FPB/Budget FPB/PO Purchasing; reopen periode |
| `ESTIMATOR` | Estimasi Budget; setara ADMIN pada Master Data (supplier/material/subkon/proyek) |
| `QS` | Baca Estimasi Budget; approver tahap pertama FPB Addendum; baca FPB |
| `PIC_PROYEK` | Tim lapangan: ubah `mosTargetDate` item PO di proyeknya; approver FPB Overbudget; terima pengingat tagihan |
| `PM_PROYEK` | Sementara identik dengan PIC Proyek |
| `PURCHASING` | Item anggaran, PO F2M, termin (label, nominal, jadwal), PO Master Purchasing |
| `KEUANGAN` | Progres rencana/realisasi, status pembayaran termin/giro, tagihan, snapshot |

**Dua lapis role:** role global (`SystemRole`) dan role efektif di proyek (`ProjectMember.projectRole`). Non-global hanya dapat mengakses proyek tempat ia menjadi anggota; `ADMIN` dan `DIREKSI` global.

## 3. Modul produk

1. **Portofolio & Proyek** (`/`) — dashboard eksekutif lintas proyek dan daftar proyek.
2. **Workspace proyek** (`/projects/[id]`) dengan lima tab: `Master Anggota`, `Schedule MOS & Pengadaan`, `Matriks Cash Flow & Progres`, `Tutup Periode & Audit`, `Penagihan & Cash In`.
3. **Finance** (`/finance/po`, `/finance/tagihan`) — semua PO dan semua tagihan lintas proyek.
4. **PO Purchasing** (`/purchasing/po`) — PO Master dengan approval Direksi dan penautan ke item PO F2M.
5. **Estimasi** (`/estimasi/budget`, `/estimasi/budget/[idproject]`) — budget material per kode budget.
6. **Operasional** (`/operasional/fpb`) — FPB material, FPB Addendum, FPB Overbudget, ringkasan material.
7. **Master Data** (`/master`) — master proyek, supplier, material, subkon.
8. **Admin** (`/admin/users`, `/admin/activity-logs`) — user dan audit.
9. **Notifikasi** — lonceng in-app untuk pengingat pembayaran, tagihan, dan approval.
10. **Autentikasi** (`/login`) dengan akun demo satu-klik di lingkungan non-produksi.

## 4. Alur end-to-end

### 4.1 Menyiapkan proyek

1. `ADMIN`/`ESTIMATOR` membuat proyek dari Master Proyek (`/master?tab=proyek`) atau API: kode, nama, lokasi, owner, status, rentang cash flow, minimal satu kontrak `UTAMA`, dan anggota.
2. Sistem membuat divisi standar A–E, menyimpan kontrak utama beserta DP/retensi, dan menugaskan anggota.
3. Proyek langsung muncul di dashboard portofolio dan dapat dibuka sebagai workspace.

### 4.2 Menyusun estimasi budget

1. `ESTIMATOR` membuat Kode Budget (`I.A`, `I.B`, …) pada proyek.
2. Material dipilih dari Master Material; qty, UOM, deskripsi tarikan, spesifikasi, dan harga satuan diisi estimator.
3. `QS` membaca; `ADMIN`/`ESTIMATOR` menyimpan per pekerjaan atau seluruh proyek dalam satu transaksi.
4. Total estimasi selalu dihitung ulang dari `qty × hargaSatuan`.

### 4.3 Mengajukan FPB material

1. `ADMIN` membuat FPB bertipe Material Utama (dari item estimasi), Material Bantu, atau Non Project (dari Master Material), memilih proyek, dan mengisi qty.
2. Saat diajukan/disetujui, sistem membekukan snapshot volume (budget, terpakai, sisa, over) dan menyusun rantai approval sesuai budget pool.
3. Approver tahap aktif memutuskan setuju/tolak/klarifikasi; penolakan membatalkan tahap berikutnya.
4. FPB yang disetujui menjadi sumber PO Purchasing.

### 4.4 Membuat PO Purchasing lalu menautkannya ke F2M

1. `PURCHASING`/`ADMIN` membuat PO Master dari FPB yang disetujui: pilih proyek, tipe PO, tanggal, supplier, brand, baris material, harga, diskon header, dan mode pajak.
2. Sistem menghitung subtotal, diskon berurutan, pajak, dan grand total; nomor PO otomatis.
3. PO diajukan lalu disetujui atau ditolak `DIREKSI`.
4. Item PO F2M dibuat dari PO Master (`Tambah PO` → pilih master) atau ditautkan lewat endpoint `link-master`; relasi 1:1 mengunci nomor, supplier, brand, dan nilai PO.
5. PO F2M otomatis mendapat termin 100% dengan nominal = nilai PO (CQ = 0).

### 4.5 Mengelola termin pembayaran

1. `PURCHASING`/`ADMIN` menyusun 1–20 termin: label, persentase atau nominal, tanggal rencana, metode.
2. `KEUANGAN`/`ADMIN` menandai pembayaran: bayar transfer/cash, serahkan giro, cairkan giro, atau batalkan.
3. Tanggal efektif termin menentukan Cash Out: rencana bila belum dibayar; tanggal bayar/jatuh tempo giro bila sudah.
4. Periode yang sudah ditutup Snapshot tidak dapat diubah (409).

### 4.6 Mengisi progres dan melihat Cash Flow

1. `KEUANGAN` mengisi progres rencana dan realisasi kumulatif per kontrak per bulan.
2. Engine menghitung delta progres, nilai bruto, potongan DP proporsional, retensi, neto, dan Cash In (termasuk DP awal pada bulan pembayaran DP).
3. Cash Out berasal dari termin PO (rencana/realisasi).
4. Matriks bulanan menampilkan Cash In, Cash Out, Nett, dan saldo kumulatif; grafik menampilkan empat seri data.
5. Rekonsiliasi menandai PO yang tidak seimbang (CQ ≠ 0) dan bulan yang berpotensi defisit.

### 4.7 Menagihkan pekerjaan (billing)

1. `KEUANGAN`/`ADMIN` membuat tagihan untuk kontrak + periode dengan memilih delta realisasi periode, nomor invoice, tanggal ajuan, jatuh tempo, dan nominal.
2. Sistem membatasi progres yang ditagih agar tidak melebihi delta realisasi (ADMIN dapat override).
3. Tagihan berstatus `DRAFT` → `DIAJUKAN` → `LUNAS`; jatuh tempo dihitung dari TOP kontrak.
4. Tagihan lintas proyek dipantau di `/finance/tagihan`; PIC Proyek menerima pengingat H+2.

### 4.8 Menutup periode

1. `KEUANGAN`/`ADMIN` membuat Snapshot dengan nama dan periode.
2. Payload Cash Flow dibekukan; seluruh mutasi ke periode itu ditolak.
3. `ADMIN`/`DIREKSI` dapat membuka kembali periode dengan alasan; jejaknya tercatat.
4. Snapshot lama tetap dapat dibuka dan menampilkan nilai beku (rencana), tanpa mengarang realisasi.

### 4.9 Memantau portofolio

Dashboard menampilkan KPI kontrak, anggaran PB, komitmen PO, status rekonsiliasi, serta blok Arus Kas Portofolio: Cash In, Cash Out, Saldo Kas Akhir (proyeksi dan realisasi), grafik, matriks bulanan, dan tabel proyek.

### 4.10 Notifikasi

- Pengingat termin PO terlambat ≥ 14 hari, berulang per siklus 14 hari.
- Pengingat tagihan kontrak H+2.
- Inbox approval FPB/Budget FPB untuk approver tahap aktif, dengan badge angka di sidebar dan lonceng.

## 5. Aturan yang tidak boleh berubah

Detail lengkap ada di `05-business-rules.md`, tetapi ringkasnya:

1. Uang selalu string desimal di API dan `Decimal` di database; tidak ada `number`/`float`.
2. `SUM(PoPaymentTerm.amount) = poValue` untuk setiap PO aktif (CQ = 0).
3. `pbBudgetValue` dihitung sekali per item anggaran; multi-PO diagregasi.
4. Satu PO Master Purchasing tertaut ke maksimal satu item PO F2M.
5. Periode yang ditutup Snapshot bersifat immutable sampai dibuka kembali.
6. FPB adalah dokumen volume; harga berada di PO.
7. Approval berjenjang: hanya tahap aktif, oleh role yang sesuai.

## 6. Glosarium

| Istilah | Arti |
| --- | --- |
| PB | Pagu Budget / nilai anggaran material (`pbBudgetValue`) |
| PO | Purchase Order |
| CQ | Cash Quality/rekonsiliasi: selisih distribusi pembayaran terhadap nilai PO |
| DP | Uang muka kontrak atau termin pertama PO |
| Retensi | Potongan jaminan pemeliharaan dari pembayaran progres |
| Termin | Cicilan pembayaran PO (`PoPaymentTerm`) |
| MOS | Marker of Shipment: tanggal target material tiba (hanya penanda) |
| FPB | Form Permintaan Barang |
| BAPP | Berita Acara Pembayaran/Pekerjaan (dipakai sebagai nomor invoice) |
| Snapshot | Pembekuan payload Cash Flow pada periode tertentu |
| WIB | Waktu Indonesia Barat (UTC+7), acuan perhitungan hari keterlambatan |
