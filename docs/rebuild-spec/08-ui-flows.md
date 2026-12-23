# 08 — Alur UI per Halaman

## 1. Kerangka aplikasi

- **AppShell** (`components/layout/app-shell.tsx`): Sidebar + Header + konten. Seluruh halaman terautentikasi memakainya.
- **Sidebar** (`sidebar.tsx`) memakai `NAV_GROUPS` dari `src/lib/app-navigation.ts`:
  - **F2M:** Portfolio Eksekutif, Kelola Anggota, Activity Log.
  - **Finance:** Semua PO, Semua Tagihan, PO Purchasing.
  - **Estimasi:** Budget Proyek.
  - **Operasional:** Permintaan Barang.
  - **Master Data:** Master Data.
- Menu disaring `visibleNavigationFor(role)`; item aktif memakai `aria-current="page"`.
- Desktop: sidebar dapat diciutkan (preferensi `localStorage` kunci `f2m.sidebar.collapsed`). Mobile: drawer dengan backdrop, tombol tutup, `Escape`, dan auto-close saat rute berubah.
- **AppHeader** berisi identitas pengguna dan aksi utilitas: lonceng notifikasi, ganti password, logout. Tidak ada menu navigasi di header.
- **Toast global** (`ToastProvider` di `layout.tsx`): tone `success` (hijau, "Berhasil"), `danger` (merah, "Gagal", `role="alert"`), `warning` (kuning, "Perhatian"), `info` (biru, "Informasi"); auto-dismiss 5–8 detik + tombol **Tutup**.
- Semua panggilan API klien memakai `apiRequest()` dari `src/lib/api.ts`; error ditampilkan via `errorMessage(error)` berbahasa Indonesia.

## 2. Login (`/login`)

- Form username + password; tombol submit.
- Di lingkungan non-produksi tersedia tombol login cepat akun demo (role ditampilkan), memakai Server Action; password tidak pernah dikirim ke browser.
- Redirect ke landing path: `/`, atau `/estimasi/budget` untuk `ESTIMATOR`; `next` internal dihormati.
- Error login ditampilkan sebagai pesan di form.

## 3. Portofolio (`/`)

Komponen: `portfolio-dashboard.tsx`, `portfolio-cash-flow-chart.tsx`, `portfolio-cash-flow-matrix.tsx`.

Urutan blok:

1. **KPI utama (4 kartu, `xl:grid-cols-4`):** Total Nilai Kontrak, Total Anggaran PB, Total Komitmen PO, Status Rekonsiliasi.
2. **Arus Kas Portofolio:** 3 KPI (Cash In, Cash Out, Saldo Kas Akhir), grafik 4 batang (Cash In/Cash Out rencana & realisasi) + 2 garis saldo (proyeksi & realisasi), matriks bulanan dengan baris total.
3. **Daftar Proyek:** tabel dengan kolom ringkasan termasuk Cash Out dan saldo realisasi; klik masuk `/projects/[id]`.

- `ADMIN` melihat tombol menuju master proyek untuk menambah proyek; tombol **Tambah Proyek Baru** tidak ada di dashboard (dipindah ke `/master?tab=proyek`).
- `ESTIMATOR` tidak melihat halaman ini.

## 4. Workspace Proyek (`/projects/[id]`)

`project-workspace.tsx` menampilkan header proyek + 5 tab (step 1–5). Deep link `?tab=master|procurement|cashflow|closing|billing`.

### 4.1 Master Anggota (`master-tab.tsx`)

- Tabel anggota proyek (nama, username, role proyek/global) + tombol **Tambah Anggota** membuka `member-dialog.tsx` (pilih user, pilih `projectRole` termasuk QS).
- Hapus anggota dengan konfirmasi.
- `ADMIN` melihat banner tautan ke Master Proyek (`/master?tab=proyek`) untuk identitas proyek dan kontrak; `ESTIMATOR` juga dapat mengakses Master Proyek.
- Identitas proyek dan kontrak tidak lagi diedit di tab ini.

### 4.2 Schedule MOS & Pengadaan (`procurement-tab.tsx`)

Struktur pohon `po-tree.tsx`: item anggaran → PO → termin.

- **Item anggaran:** buat/ubah/hapus (`budget-item-dialog.tsx`), tampil PB, PN, agregat PO, variance.
- **PO:** dialog `purchase-order-dialog.tsx` berisi nomor PO, brand, supplier (lewat `supplier-picker-modal.tsx`), nilai PO, DP %, MOS, dan pemilih PO Master (khusus buat baru).
- **Termin:** `po-payment-terms-editor.tsx` di dialog PO tersimpan: baris termin, aktivasi termin mengisi DP + sisa, kontrol **Bagi sisa menjadi N termin** dan **Bagi Rata**, tanggal dapat diedit.
- Baris termin anak ditampilkan di bawah PO yang diperluas (chevron `aria-expanded`, default terbuka); kolom: label, %, nominal, rencana bayar, metode, status, nomor/jatuh tempo giro, tanggal bayar, catatan.
- Warna baris: kuning untuk kondisi over/selisih, merah untuk anomali.
- Role: `ADMIN`/`PURCHASING` mengelola; `PIC_PROYEK`/`PM_PROYEK` hanya mengubah MOS.

### 4.3 Matriks Cash Flow & Progres (`cash-flow-tab.tsx`)

- **Dua kartu editor berdampingan:** Rencana Progres Kumulatif (input % per bulan, tombol **Simpan Progres**) dan Realisasi Progres Kumulatif (**Simpan Realisasi**), khusus yang berwenang.
- **Grafik** (`project-cash-flow-chart.tsx`): 4 seri Cash In/Cash Out rencana & realisasi; tombol **Sembunyikan/Tampilkan Grafik** (`type="button"`).
- **Matriks Cash Flow Bulanan (Rencana)** dengan badge **Mode: Rencana (Proyeksi)**; baris Total Cash Out, Nett Cash Flow, dan Cumulative Cash Balance dipin saat scroll.
- **Matriks Cash Flow Bulanan (Realisasi)** (`realization-matrix.tsx`) di bawah matriks rencana.
- **Rincian Cash In per Kontrak:** kolom Periode, Rencana %, Realisasi %, Deviasi, Uang Rencana, Uang Realisasi, Pot. DP, Retensi, Netto, Cash In. Tanpa kolom approval.
- **Cash Out per PO:** baris termin dengan tombol aksi pembayaran (dialog `FinancePoActionDialog`) untuk `ADMIN`/`KEUANGAN`.
- Ringkasan 4 tile: Cash In/Cash Out Rencana & Realisasi. Saldo Kas Akhir tidak ditampilkan di tab ini.

### 4.4 Tutup Periode & Audit (`closing-tab.tsx`)

- Daftar Snapshot periode + tombol buat Snapshot (nama, periode) untuk `KEUANGAN`/`ADMIN`.
- Buka Snapshot menampilkan modal payload beku beserta grafik Snapshot.
- `ADMIN`/`DIREKSI` dapat membuka kembali periode dengan alasan.
- Riwayat Activity Log proyek ditampilkan (ADMIN).
- Setiap aksi di dalam tab dibatasi role (tombol disesuaikan), dan otorisasi ditegakkan ulang oleh API.

### 4.5 Penagihan & Cash In (`billing-tab.tsx`)

- 4 KPI mini, grafik Recharts 4 seri, matriks bergaya Cash Flow (6 baris), dan daftar tagihan.
- Aksi per tagihan: **Ajukan Tagihan** (`billing-dialogs.tsx`), **Catat Pembayaran**, **Hapus** (ADMIN).
- Form tagihan: pilih kontrak + periode → tampil delta realisasi periode, sudah ditagih, sisa siap tagih (%) dan nominal; input `billedProgressPct` default sisa; `amountNetto` dihitung otomatis dari rumus Cash In yang sama.
- Non-ADMIN ditolak bila melebihi sisa (di UI dan service).

## 5. Finance

### 5.1 Semua PO (`/finance/po`, `finance-po-view.tsx`)

- Toggle **Per PO** / **Per Termin**.
- 5 KPI termasuk **Giro Beredar**.
- Filter: proyek, vendor, status, metode, rentang tanggal efektif, pencarian, paginasi.
- Tabel Per PO: No PO, Proyek, Vendor, Total Nilai, Sudah Dibayar, Sisa, Jatuh Tempo, Status. Tabel Per Termin: label, metode, status, nominal, tanggal efektif, jatuh tempo.
- Aksi pembayaran pada baris termin membuka `finance-po-action-dialog.tsx` (aksi sesuai status × metode).
- Tombol Export Excel (dua sheet), `type="button"`, loading guard, toast sukses/gagal.

### 5.2 Semua Tagihan (`/finance/tagihan`, `finance-billing-view.tsx`)

- KPI tagihan, filter proyek/status/rentang tanggal/pencarian, tabel tagihan (invoice, kontrak, periode, ajuan, jatuh tempo, bayar, nominal, status, keterlambatan), Export Excel.
- Read-only lintas proyek; aksi tulis ada di workspace proyek.

## 6. Purchasing PO (`/purchasing/po`)

Komponen `purchasing-po-workspace.tsx`, `purchasing-po-list.tsx`, `purchasing-po-editor.tsx`, `purchasing-po-fpb-modal.tsx`, `purchasing-po-draft.ts`.

- Daftar PO dengan filter proyek/status/pencarian.
- Editor PO: header (proyek, tipe PO, tanggal, supplier, brand, catatan, diskon 1–3, mode pajak & PPN) + grid baris material (dari FPB lewat modal sumber).
- Aksi: simpan draft, ajukan, setujui/tolak (DIREKSI dengan alasan), hapus.
- Total dihitung server; UI hanya menampilkan.
- `DIREKSI` read-only kecuali keputusan approval.
- Halaman `/purchasing/po-preview` adalah prototipe workspace master-detail dengan data dummy (tanpa database) dan tetap ada.

## 7. Estimasi Budget (`/estimasi/budget`, `/estimasi/budget/[idproject]`)

- Daftar proyek estimasi dengan KPI jumlah proyek/header/item/total estimasi.
- Workspace (`estimation-workspace.tsx`):
  - Tabel HEADER Kode Budget (scroll `max-h-[200px]`, baris terpilih ter-highlight, auto-select baris pertama) dengan tambah/hapus header.
  - Tabel CONTENT (`max-h-[360px]`, `thead` sticky) 8 kolom: No, Material/Spesifikasi, Tarikan, QTY, UOM, Harga Satuan, Total Harga (readonly), Hapus.
  - Material hanya dari Master Material via `material-picker-modal.tsx` (pencarian debounce, maksimal 15 hasil, checkbox multi-pilih).
  - Footer total pekerjaan aktif + total keseluruhan.
  - Tombol **Simpan Pekerjaan**, **Simpan Semua**, dan **Cancel** (kembali ke snapshot terakhir).
- `QS` melihat read-only; `ESTIMATOR`/`ADMIN` mengedit.

## 8. Operasional

### 8.1 FPB (`/operasional/fpb`, `material-request-page.tsx`)

- KPI status FPB, filter tipe/status/proyek, pencarian (nomor, catatan, proyek, pemohon, material), paginasi 10 baris.
- Tabel memuat kolom **Catatan**; baris menampilkan badge status, tipe, ringkasan qty per UOM, dan penanda **Perlu keputusan Anda** bila tahap aktif milik role pengguna.
- Tombol buat FPB (`material-request-dialog.tsx`) dengan pemilih sumber (estimasi/material), dialog detail (`material-request-detail-dialog.tsx`) untuk aksi workflow dan riwayat approval.
- Tombol ke halaman FPB Addendum dan FPB Overbudget membawa badge jumlah approval menunggu; tombol **Kembali** di halaman tersebut kembali ke `/operasional/fpb`.

### 8.2 FPB Addendum / Overbudget (`/operasional/fpb/addendum`, `/overbudget`)

- `budget-fpb-page.tsx` + `budget-fpb-screens.tsx`: daftar FPB, filter status/pencarian, buat FPB (ADMIN: pilih proyek + material + qty), detail dengan aksi approval.
- Halaman material: ringkasan volume per material + UOM dari FPB aktif.
- Approval: Addendum QS → Direksi; Overbudget PIC → Direksi. QS dapat melihat Overbudget tetapi tidak dapat meng-approve.

## 9. Master Data (`/master`)

`master-data-page.tsx` dengan sub-tab: **Proyek** (default), **Supplier**, **Material**, **Subkon**; KPI mini 5 kartu (Proyek, Supplier Aktif, Material, Subkon Aktif, Total Master).

- State di URL: `?tab=&page=&q=&status=&category=`.
- Tabel maksimal 10 baris/halaman + `master-pagination.tsx`; pencarian debounce 300 ms.
- Proyek: tombol **Tambah Proyek** (`new-project-dialog.tsx`, sukses → toast + refresh) dan **Edit** per baris menuju `/master/proyek/[id]`.
- Supplier/Material/Subkon: dialog tambah/ubah (`supplier-dialog.tsx`, `material-dialog.tsx`, `subcontractor-dialog.tsx`); kode dibuat server dan tidak dapat diisi; material punya aksi hapus permanen; supplier/subkon diaktifkan/nonaktifkan.
- Halaman detail proyek (`/master/proyek/[id]`, ADMIN/ESTIMATOR): `project-identity-form.tsx` (kode, nama, lokasi, owner, status, rentang cash flow) dan `project-contract-summary.tsx` (daftar kontrak + dialog tambah/ubah/hapus kontrak).

## 10. Admin

- **Kelola Anggota** (`/admin/users`, `user-management.tsx`): tabel user + proyek yang diikuti, tambah/ubah user (`user-dialog.tsx`), reset password (`temporary-password-dialog.tsx`), role dan status aktif.
- **Activity Log** (`/admin/activity-logs`, `activity-log-viewer.tsx`): filter proyek/user/role/aksi/rentang tanggal + paginasi.
- Keduanya hanya untuk `ADMIN`.

## 11. Notifikasi

`notification-bell.tsx` di header (untuk role yang diizinkan):

- Badge jumlah belum dibaca.
- Panel berisi item notifikasi: proyek, PO/termin atau tagihan/FPB, jatuh tempo, lama terlambat, nominal.
- Klik item → tandai dibaca + navigasi ke `/projects/[id]` (tagihan ke `?tab=billing`; FPB ke halaman Addendum/Overbudget).
- Tombol **Tandai Semua Dibaca**.
- Sync otomatis maksimal 1× per hari per sesi (sessionStorage, tanggal WIB) khusus `KEUANGAN`; `ADMIN` read-only monitoring.
- Toast sukses/gagal dan badge diperbarui lewat event `f2m:approvals-changed`.

## 12. Konvensi komponen

- **Button:** default `type="button"`; `type="submit"` hanya di dalam form; state loading → `disabled`, spinner, `aria-busy="true"`, tanpa leading icon, klik ganda diabaikan; guard anti klik ganda dan reset di `finally`.
- **Aksi async:** sukses → toast spesifik; gagal → toast error Indonesia dan, di dalam modal, `Alert` error tanpa menutup modal.
- **Modal:** fokus dikelola `onCloseRef`; `Escape` hanya menutup modal teratas (penting untuk modal bertumpuk seperti supplier picker di dalam dialog PO).
- **Field:** label terhubung ke kontrol via `useId`; untuk field dengan beberapa kontrol berikan `htmlFor`/`id` eksplisit.
- **Format:** Rupiah `id-ID`, persentase dengan desimal seperlunya, tanggal `dd/MM/yyyy` pada tampilan (data tetap `YYYY-MM-DD`).
- **Tabel:** `thead` sticky pada tabel panjang; kolom aksi tetap di kanan; empty state informatif.
