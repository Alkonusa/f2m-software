# Dokumentasi Sistem & Blueprint Pengembangan Software: Schedule MOS & Cash In / Cash Out

**Studi Kasus:** Proyek Fairfield Hotel - Merauke (PT. Alkonusa Teknik Inti)

**Sumber Referensi:** `F2M FAIRFIELD MERAUKE NOV - DES 26.xlsx`

**Tujuan Dokumen:** Panduan operasional pengguna (*SOP*) sekaligus spesifikasi teknis (*Software Requirements & Blueprint*) untuk transformasi dari Spreadsheet ke Aplikasi Web/Desktop.

## 1. Gambaran Umum Sistem

Sistem **Schedule MOS (Material On Site) & Cash In / Cash Out** adalah alat kendali proyek MEP (*Mechanical, Electrical, Plumbing*) yang mengintegrasikan tiga domain utama dalam satu alur data:

1. **Pengendalian Jadwal Material (MOS Tracking):** Menghitung mundur (*backward scheduling*) batas waktu *Approval Material*, *FPB*, penerbitan *PO*, dan penyiapan *Giro* dari tanggal target material tiba di lokasi (`MOS ONSITE`).

2. **Kontrol Anggaran Pengadaan (Budgeting PB vs PO):** Membandingkan anggaran Permintaan Barang (`NILAI PB`) terhadap realisasi atau prakiraan `NILAI PO` untuk memantau efisiensi dan deviasi biaya.

3. **Proyeksi Arus Kas (Cash Flow Engine):** Memetakan kewajiban bayar ke vendor (`CASH OUT` berupa DP dan Pelunasan) ke dalam kalender bulanan secara otomatis, lalu menyandingkannya dengan proyeksi pemasukan termin proyek (`CASH IN`) untuk memantau *Nett Cash Flow* dan *Saldo Kas Kumulatif*.

## 2. Arsitektur Data Spreadsheet (Acuan Cell-by-Cell)

Workbook asli terdiri dari 7 *snapshot* bulanan (`MAR'26` hingga `NOV-DES 26`) dengan struktur 97 kolom yang identik. Sheet `NOV-DES 26` adalah versi paling mutakhir.

### 2.1 Parameter Global Proyek

| Parameter | Sel Utama | Sel Tambahan (Addendum) | Nilai Default | Keterangan | 
| ----- | ----- | ----- | ----- | ----- | 
| Nama Proyek | `G3` | \- | `FAIRFIELD HOTEL - MERAUKE` | Identitas proyek | 
| Periode Acuan | `G4` | `G381` | `2026-03-30` | Tanggal acuan laporan | 
| Nilai Kontrak | `G5` | `G382` | `68.376.899.600` / `14.600.000.000` | Nilai kontrak (Rp) | 
| Persentase DP | `E6` | `E383` | `20%` | Uang muka dari Owner | 
| Persentase Retensi | `E8` | `D385` | `5%` | Dana tahanan (Retensi) | 
| Buffer `MAX PO` | `O8` | \- | `18` hari | Batas terbit PO sebelum produksi | 
| Buffer `MAX APPROVAL` | `P8` | \- | `20` hari | Batas Approval/FPB sebelum produksi | 
| Buffer `GIRO` | `R8` | \- | `2` hari | Batas siap Giro sebelum MOS | 
| Buffer `JT DP` | `S8` | \- | `15` hari | Batas bayar DP sebelum produksi | 

### 2.2 Klasifikasi 5 Divisi Pekerjaan

Seluruh item material (Baris `15`–`360`) dikelompokkan ke dalam 5 divisi:

* **A (`Baris 15`):** Pekerjaan Mekanikal

* **B (`Baris 99`):** Pekerjaan Elektrikal

* **C (`Baris 219`):** Pekerjaan Elektronik

* **D (`Baris 265`):** Pekerjaan HVAC

* **E (`Baris 311`):** Pekerjaan Lain-lain & Provisional Sum

### 2.3 Pola 2 Baris Berpasangan & Peta Kolom

Dalam spreadsheet, setiap 1 item material menggunakan **2 baris berpasangan**:

* **Baris Utama (mis. Baris `18`):** Menyimpan identitas item, durasi, tanggal target, persentase/tempo pembayaran, dan nilai PB/PO.

* **Baris Pasangan (mis. Baris `19`):** Menyimpan hasil kalkulasi nominal Rupiah untuk DP dan Pelunasan.

| Kolom | Nama Field | Tipe Input | Peran | Logika / Rumus | 
| ----- | ----- | ----- | ----- | ----- | 
| `C` | No. | Manual | Umum | Nomor urut / Kode Divisi | 
| `D, E, G` | Description | Manual | Umum | Nama Divisi, Material, & Sub-spesifikasi | 
| `I, J, K` | Merk, Supplier, No. PO | Manual | Purchasing | Identitas vendor & dokumen PO | 
| `L` | TOP - DP | Manual (Atas) / Rumus (Bawah) | Purchasing | Atas: `% DP` | Bawah: `=W18*L18` | 
| `M` | TOP - Pelunasan | Manual (Atas) / Rumus (Bawah) | Purchasing | Atas: `Hari setelah MOS` | Bawah: `=W18-L19` | 
| `N` | Produksi (Hari) | Manual | Purchasing | Durasi fabrikasi + pengiriman | 
| `O` | MAX PO | Sistem | Sistem | `=IF(Q18="","",Q18-N18-$O$8)` | 
| `P` | MAX APPROVAL & FPB | Sistem | Lapangan | `=IF(Q18="","",Q18-N18-$P$8)` | 
| `Q` | MOS ONSITE | Manual (Date) | Lapangan | Tanggal target material tiba di lokasi | 
| `R` | GIRO | Sistem | Sistem | `=IF(Q18="","",Q18-$R$8)` | 
| `S` | JT DP | Sistem | Keuangan | Atas: `=IF(Q18="","",Q18-N18-$S$8)` | Bawah: `=L19` | 
| `T` | JT PELUNASAN | Sistem | Keuangan | Atas: `=IF(Q18="","",Q18+M18)` | Bawah: `=M19` | 
| `U` | NILAI PB (Rp) | Manual | Purchasing | Anggaran / Budget item | 
| `W` | NILAI PO (Rp) | Manual | Purchasing | Nilai PO aktual atau *forecast* | 
| `X` | DEVIASI (Rp) | Sistem | Sistem | `=U18-W18` (atau `=U23-SUM(W23:W31)` untuk Split PO) | 
| `Y` | NILAI PN (Rp) | Manual | Purchasing | Nilai penawaran kontrak item (opsional) | 
| `Z` | BOBOT KONTRAK | Sistem | Sistem | `=Y18/$G$5*100` | 
| `AA:CN` | Matriks Cash Out | Sistem | Sistem | Distribusi otomatis DP & Pelunasan per bulan (`Jan-26`–`Sep-28`) | 
| `CO:CQ` | Kontrol Rekonsiliasi | Sistem | Audit | `CO`: Total terdistribusi, `CP`: Nilai PO, `CQ`: `CO - CP` (Wajib `0`) | 

## 3. Logika Bisnis & Rumus Matematis Inti

Bagian ini merangkum aturan matematis yang wajib diterapkan baik di Spreadsheet maupun di *backend* Software.

### 3.1 Mesin Penjadwalan (Scheduling Engine)

Jika tanggal target tiba adalah $T_{\text{MOS}}$ dan durasi produksi adalah $D_{\text{prod}}$ (dalam hari):

* **Batas Approval & FPB:** $T_{\text{APP}} = T_{\text{MOS}} - D_{\text{prod}} - 20$

* **Batas Terbit PO:** $T_{\text{PO}} = T_{\text{MOS}} - D_{\text{prod}} - 18$

* **Jatuh Tempo DP:** $T_{\text{DP}} = T_{\text{MOS}} - D_{\text{prod}} - 15$

* **Batas Siap Giro:** $T_{\text{GIRO}} = T_{\text{MOS}} - 2$

* **Jatuh Tempo Pelunasan:** $T_{\text{PEL}} = T_{\text{MOS}} + \text{Tempo}_{\text{hari}}$

### 3.2 Mesin Kalkulasi Cash Out (Vendor)

Untuk setiap PO dengan nilai $V_{\text{PO}}$ dan persentase uang muka $p_{\text{DP}}$:

* **Nominal DP:** $V_{\text{DP}} = V_{\text{PO}} \times p_{\text{DP}}$ (jatuh tempo pada bulan $T_{\text{DP}}$)

* **Nominal Pelunasan:** $V_{\text{PEL}} = V_{\text{PO}} - V_{\text{DP}}$ (jatuh tempo pada bulan $T_{\text{PEL}}$)

* **Validasi Integritas:** Total seluruh pembayaran yang terdistribusi ke kalender harus sama persis dengan nilai PO:
  

  $$
  \sum_{m=1}^{n} \text{CashOut}_{i,m} - V_{\text{PO},i} = 0
  $$

### 3.3 Mesin Kalkulasi Cash In (Owner) & Arus Kas

Untuk setiap bulan $m$ dengan rencana progres fisik bulanan $\Delta P_m$ (diperoleh dari $P_{\text{kum},m} - P_{\text{kum},m-1}$):

* **Pemasukan Termin Netto:**
  

  $$
  \text{CashIn}_m = (K \times \Delta P_m) - \left((V_{\text{DP\_Kontrak}} + V_{\text{Retensi}}) \times \Delta P_m\right)
  $$

  
  *(Di mana* $K$ *adalah Nilai Kontrak. Setiap termin dipotong pengembalian DP 20% dan Retensi 5% secara proporsional).*

* **Nett Cash Flow Bulanan:**
  

  $$
  \text{NettCF}_m = \text{CashIn}_m - \text{CashOut}_m
  $$

* **Saldo Kas Kumulatif:**
  

  $$
  \text{Saldo}_m = \text{Saldo}_{m-1} + \text{NettCF}_m
  $$

## 4. Panduan Operasional Step-by-Step (SOP)

### Langkah 1: Pengaturan Awal Proyek

1. Isi Nilai Kontrak Utama (`G5`), `% DP` (`E6`), dan `% Retensi` (`E8`).

2. Pastikan parameter *lead time* (`O8`, `P8`, `R8`, `S8`) sesuai kebijakan perusahaan.

3. Jika ada pekerjaan tambah/addendum, isi blok Kontrak Tambahan (`G382:G385`).

### Langkah 2: Alur Input Lintas Divisi

1. **Tim Lapangan:** Mengisi tanggal target `MOS ONSITE` di kolom `Q` sesuai jadwal konstruksi. Memantau kolom `P` (`MAX APPROVAL & FPB`) agar pengajuan material ke konsultan tidak terlambat.

2. **Tim Purchasing:**

   * Mengisi Merk (`I`), Supplier (`J`), No. PO (`K`), `% DP` (`L`), Tempo Pelunasan (`M`), dan Durasi Produksi (`N`).

   * Mengisi `NILAI PB` (`U`) dan `NILAI PO` (`W`).

   * *Aturan Split PO:* Jika 1 anggaran PB dipecah menjadi beberapa PO, masukkan `NILAI PB` hanya di baris pertama agar tidak terjadi *double counting*, lalu gunakan rumus deviasi kumulatif di kolom `X`.

3. **Tim Keuangan:**

   * Memantau tanggal jatuh tempo di kolom `R`, `S`, `T`.

   * Mengisi rencana progres kumulatif (`Baris 368` dan `388`) dari `0%` hingga `100%`.

   * Memantau baris `400` (*Saldo Kas Berjalan*). Jika muncul nilai negatif, segera koordinasikan penyesuaian *term of payment* vendor atau percepatan penagihan termin.

### Langkah 3: Pembuatan Snapshot & Validasi Bulanan

Setiap akhir bulan, duplikasi sheet aktif menjadi sheet periode baru (jangan menimpa data historis). Sebelum laporan dikirim, pastikan **Checklist Validasi** terpenuhi:

* \[ \] Seluruh nilai di kolom kontrol `CQ` bernilai `0`.

* \[ \] Sel `K370` (selisih Total PO vs Total Cash Out) bernilai `0`.

* \[ \] Total `PROGRESS RENCANA` di `J367` tepat `100%`.

* \[ \] Semua item yang sudah terbit PO resminya telah diubah statusnya dari *Forecast* (biru muda) menjadi *Actual* dengan Nomor PO.

## 5. Temuan Audit & Perbaikan Wajib dari File Asli

Sebelum mengonversi logika ke software atau memperbaiki spreadsheet, perhatikan 3 temuan kritis dari file `NOV-DES 26`:

1. **Bug Range `J370` Terpotong:** Rumus asli `=SUM(AA370:BF370)` berhenti di bulan Maret 2027, sehingga Cash Out sebesar **Rp 5.107.132.793,67** tidak terhitung. **Solusi:** Perluas range hingga kolom terakhir (`CN370`).

2. **Ketidakseimbangan Rekonsiliasi (`CQ ≠ 0`):**

   * *Baris 222 (`EQUIPMENT FIRE ALARM`):* Nilai PO Rp 756.881.000, tetapi yang terdistribusi hanya Rp 92.547. Perlu validasi input tanggal & rumus baris pasangan.

   * *Baris 273, 275, 277 (`UNIT AC`):* Nilai PO penuh Rp 4.475.852.120 hanya ditaruh di baris `273`, sementara pembayarannya dibagi 3 termin. **Solusi:** Pecah nilai PO ke masing-masing baris termin agar `CQ = 0`.

3. **Sensitivitas Regional Setting (`TEXT("mmm-yy")`):** Pencocokan bulan menggunakan teks bahasa Inggris (`May-26`, `Aug-26`, `Oct-26`, `Dec-26`) akan gagal jika dibuka di Excel berbahasa Indonesia (`Mei`, `Agu`, `Okt`, `Des`). **Solusi:** Gunakan tipe data `Date` murni dan bandingkan menggunakan fungsi numerik `YEAR()` dan `MONTH()`.

## 6. Blueprint Pengembangan Software (Technical Specification)

Jika Anda ingin membangun sistem ini menjadi **Aplikasi Web (Web App)** agar tidak lagi rentan terhadap *human error* rumus Excel, berikut adalah rancangan arsitektur dan langkah pembuatannya.

### 6.1 Rekomendasi Tech Stack

* **Frontend:** React / Next.js + Tailwind CSS + TanStack Table (untuk tampilan tabel interaktif mirip Excel) + Recharts/Chart.js (untuk grafik kurva-S dan Cash Flow).

* **Backend:** Node.js (Express/NestJS) atau Python (FastAPI) atau Laravel (PHP).

* **Database:** PostgreSQL (sangat kuat untuk transaksi finansial, tipe data `NUMERIC(18,2)`, dan query agregasi bulanan).

### 6.2 Skema Database Relasional (ERD)

Di dalam software, kita **menghilangkan pola 2 baris berpasangan** dan menggantinya dengan struktur relasional yang bersih:

1. **`projects`**

   * `id`, `name`, `start_date`, `buffer_max_po` (default 18), `buffer_max_approval` (default 20), `buffer_giro` (default 2), `buffer_jt_dp` (default 15).

2. **`contracts`** *(Mendukung Kontrak Utama & Addendum tanpa batas)*

   * `id`, `project_id`, `contract_name` (Utama/Tambahan), `contract_value`, `dp_percentage`, `retention_percentage`.

3. **`divisions`**

   * `id`, `code` (`A`, `B`, `C`, `D`, `E`), `name` (Mekanikal, Elektrikal, dst.).

4. **`budget_items_pb`** *(Menyimpan Anggaran / PB)*

   * `id`, `project_id`, `division_id`, `item_code`, `description`, `pb_value` (Nilai PB), `pn_value` (Nilai PN).

5. **`purchase_orders`** *(Mendukung Split PO secara natural: 1 PB bisa punya banyak PO)*

   * `id`, `budget_item_id`, `po_number`, `status` (`FORECAST` | `ACTUAL`), `brand`, `supplier_name`, `po_value`, `dp_percentage`, `credit_term_days` (Tempo Pelunasan), `production_days`, `mos_target_date`.

   * *Computed/Cached Dates:* `max_approval_date`, `max_po_date`, `giro_date`, `dp_due_date`, `pelunasan_due_date`.

6. **`cash_out_schedules`** *(Otomatis di-generate setiap kali PO disimpan/diubah)*

   * `id`, `purchase_order_id`, `payment_type` (`DP` | `PELUNASAN`), `due_date`, `year_month` (`2026-12`), `amount`.

7. **`monthly_progress`** *(Untuk menghitung Cash In)*

   * `id`, `contract_id`, `year_month`, `cumulative_progress_pct`, `monthly_progress_pct`, `cash_in_amount`.

8. **`snapshots`** *(Pengganti duplikasi tab bulanan di Excel)*

   * `id`, `project_id`, `snapshot_name` (mis. `NOV-DES 26`), `created_at`, `payload_json` (menyimpan *freeze* data pada saat tutup buku bulanan).

### 6.3 Fitur Utama & Role-Based Access Control (RBAC)

* **Role Lapangan:** Hanya bisa mengedit `mos_target_date` dan melihat *alert* merah jika `max_approval_date` sudah dekat/terlewat.

* **Role Purchasing:** Bisa CRUD data `budget_items_pb` dan `purchase_orders`, mengubah status `FORECAST` ke `ACTUAL`, serta melihat laporan Deviasi PB vs PO.

* **Role Keuangan:** Bisa menginput `monthly_progress`, melihat *Dashboard Cash Flow* (Grafik Cash In vs Cash Out vs Saldo Kas Kumulatif), dan mengekspor jadwal pembayaran mingguan/bulanan.

* **Role Manajemen / Admin:** Akses penuh, fitur *Lock Snapshot* bulanan, dan perbandingan historis antar *snapshot*.

### 6.4 Roadmap Pembuatan Software (Step-by-Step)

#### Fase 1: MVP — Core Data & Scheduling Engine (Minggu 1–3)

1. Inisialisasi proyek & setup database PostgreSQL sesuai skema di atas.

2. Buat modul Master Proyek, Kontrak, dan Divisi.

3. Buat fitur CRUD **Budget PB** dan **Purchase Order (PO)** (termasuk dukungan *Split PO*).

4. Implementasikan *Scheduling Engine* di backend: setiap kali `mos_target_date`, `production_days`, atau `credit_term_days` berubah, sistem otomatis menghitung 5 tanggal *deadline* dan membuat baris di tabel `cash_out_schedules`.

#### Fase 2: Cash Flow Engine & Dashboard (Minggu 4–6)

1. Buat modul input **Progress Bulanan** per kontrak yang otomatis menghitung `Cash In Netto`.

2. Buat *API Agregasi Matriks Bulanan* yang menggabungkan `cash_out_schedules` (di-`GROUP BY year_month`) dengan `monthly_progress`.

3. Bangun halaman **Dashboard Cash Flow** (Tabel Matriks bulanan + Grafik Bar Cash In/Out + Grafik Garis Saldo Kas Kumulatif dengan indikator merah jika saldo negatif).

#### Fase 3: Kontrol, Snapshot & Ekspor (Minggu 7–8)

1. Implementasikan **RBAC** (Lapangan, Purchasing, Keuangan, Admin).

2. Tambahkan fitur **Notifikasi / Alert** untuk item yang melewati `MAX APPROVAL` atau `MAX PO`.

3. Buat fitur **Tutup Buku (Snapshot Bulanan)** agar manajemen bisa membandingkan perubahan jadwal/biaya dari bulan ke bulan.

4. Tambahkan fitur **Export ke Excel (`.xlsx`)** dengan format laporan standar manajemen jika sewaktu-waktu masih dibutuhkan dalam bentuk spreadsheet.