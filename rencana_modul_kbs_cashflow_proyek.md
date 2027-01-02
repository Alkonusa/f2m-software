# Rencana Modul Kas Proyek (KBS & Cashflow)

> **Catatan Konteks:** Dokumen ini bersifat agnostik terhadap *framework*, bahasa pemrograman, maupun platform ERP. Sesuaikan penamaan tabel, konvensi API, mekanisme *queue/notification*, dan struktur UI dengan aturan teknis yang berlaku di `agent.md` proyek Anda.

---

## 1. Tujuan & Ruang Lingkup

Mengubah proses manual berbasis form cetak/PDF, koreksi tulisan tangan, persetujuan via WhatsApp, dan rekap banyak file Excel (`CF by Kanal`, `Rekap Pengembalian BKK`, `Kartu KBS`) menjadi **satu modul terintegrasi** dalam ERP dengan prinsip *single source of truth*.

**Sasaran utama:**
1. Menghilangkan duplikasi input dan pemilahan sumber dana berulang.
2. Menyediakan *audit trail* utuh dari pengajuan awal, koreksi, persetujuan, hingga transfer.
3. Menghasilkan Kartu KBS (*running balance* per proyek) dan rekap BKK untuk Accounting secara otomatis tanpa ketik ulang.
4. Mencegah kesalahan umum seperti pengajuan periode ganda (*double claim*) dan tercampurnya saldo antarproyek.

---

## 2. Model Bisnis & Siklus Kas Bergulir (*Revolving Fund*)

Alur utama uang berjalan dalam siklus berulang:
`Rencana CF -> Verifikasi & Klasifikasi Finance -> Approval Berjenjang -> Eksekusi Transfer -> Realisasi (BKK/Bon) -> kembali ke Rencana berikutnya`

### 2.1 Siklus 1 vs. Siklus 2+
* **Siklus 1 (Proyek Baru / Saldo Awal = 0):** Proyek mengajukan `Rencana CF` saja tanpa kewajiban melampirkan realisasi sebelumnya.
* **Siklus 2 dan Seterusnya:** Pengajuan `Rencana CF` baru dan pelaporan `Realisasi (BKK + bon)` periode sebelumnya digabung dalam **satu nomor batch**. Finance memverifikasi bon terlebih dahulu untuk memperoleh **Sisa Saldo Riil KBS**, yang otomatis mengurangi nominal transfer bersih periode baru.

### 2.2 Dua Jalur Pembayaran (`TOPUP_KBS` vs. `DIRECT_PAY`)
Sistem harus membedakan dua tipe item di dalam `Rencana CF`:
* **`TOPUP_KBS` (Kas Proyek):** Dana ditransfer ke rekening/kas proyek untuk dibelanjakan di lapangan. Item ini **wajib** masuk ke Debet Kartu KBS saat dibayar, dan nantinya dipertanggungjawabkan melalui `Realisasi (BKK/Bon)`.
* **`DIRECT_PAY` (Bayar Langsung):** Dana ditransfer langsung dari kantor ke vendor/penerima (mis. sewa tempat, utilitas, *fee*). Item ini **tidak** masuk ke Kartu KBS proyek dan **tidak** memerlukan pelaporan BKK ulang; siklusnya berhenti di unggah bukti transfer.

---

## 3. Aktor & Peran (*Roles & Responsibilities*)

| Peran | Tanggung Jawab Utama |
| :--- | :--- |
| **Admin Project** | Menginput `Realisasi (BKK + bon)` dan `Rencana CF` per periode; mengunggah bukti pengeluaran; menerima ringkasan ACC & bukti transfer. |
| **Project Manager (PM)** | *(Opsional sesuai kebijakan)* Meninjau dan menyetujui pengajuan proyek sebelum masuk ke Finance. |
| **Finance** | Memverifikasi bon realisasi; mencatat nominal final & alasan koreksi; memberi tag **Kanal Bayar** dan **Tipe Bayar** pada tiap item CF; mengelompokkan & mengeksekusi transfer (jadwal rutin mingguan, mis. Selasa); mengunggah bukti transfer. |
| **HRD** | Meninjau dan menyetujui item biaya tertentu yang bertanda `wajib_acc_hrd` (mis. uang hadir/lembur staff, BBM/e-toll staf terkait). |
| **Reviewer / Direksi** | Melakukan *review* akhir, koreksi bila perlu (mis. membatalkan periode ganda), dan memberikan *Approval (ACC)* final. |
| **Accounting** | Mengonsumsi laporan/view `Rekap Pengembalian BKK` yang sudah final per entitas/PT & periode (atau memprosesnya menjadi *draft journal* otomatis). |

---

## 4. Alur Kerja *End-to-End* & *State Machine*

### 4.1 Status Batch (`kbs_batch`)
1. `DRAFT`: Admin Project sedang mengisi tab Realisasi (jika Siklus 2+) dan tab Rencana CF.
2. `SUBMITTED`: Pengajuan dikirim ke Finance; Admin tidak lagi bisa mengubah angka.
3. `IN_REVIEW`: Finance sedang memverifikasi bon, memberi tag kanal/tipe bayar, dan (secara paralel bila ada item terkait) menunggu review HRD.
4. `PENDING_APPROVAL`: Semua verifikasi Finance/HRD selesai; menunggu persetujuan Reviewer/Direksi.
5. `REVISION`: *(Opsional)* Dikembalikan ke Admin atau Finance dengan catatan perbaikan.
6. `APPROVED`: Nominal final BKK & CF telah dikunci; item siap masuk antrean transfer.
7. `PAID`: Seluruh item pada batch telah ditransfer dengan bukti bayar terunggah; sistem otomatis mem-posting ke Kartu KBS dan Rekap Accounting.
8. `REJECTED` / `CANCELLED`: Batch dibatalkan tanpa efek ke saldo.

### 4.2 Rumus Kalkulasi Utama (Otomatis oleh Sistem)
* **Total BKK Final** = Jumlah `nominal_final` seluruh item realisasi pada batch.
* **Sisa Saldo Riil KBS** = `saldo_awal_kbs` (diambil dari `running_balance` terakhir di Kartu KBS) − `Total BKK Final`.
* **Total CF Disetujui (`TOPUP_KBS`)** = Jumlah `nominal_acc` seluruh item CF bertipe `TOPUP_KBS`.
* **Transfer Bersih KBS** = `Total CF Disetujui (TOPUP_KBS)` − `Sisa Saldo Riil KBS` *(jika negatif, berarti saldo proyek masih berlebih dan tidak perlu top-up).*
* **Total Antrean Transfer per Kanal** = Akumulasi `Transfer Bersih KBS` + seluruh item `DIRECT_PAY` yang dikelompokkan berdasarkan `(Entitas/PT, Kanal Bayar)`.

---

## 5. Model Data Konseptual (Entitas Inti)

Integrasikan dengan master `Proyek`, `Entitas/PT`, `User/Role`, dan `COA` yang sudah ada di ERP.

### 5.1 `master_coa_kbs` (Pemetaan Pos Biaya Kas Proyek)
* `id`, `kode_akun` (mis. `521`, `541`, `551`, `571`, `581`, `591`, `5111`), `nama_akun`
* `wajib_acc_hrd` (boolean)
* `default_tipe_bayar` (`TOPUP_KBS` | `DIRECT_PAY`)
* `default_kanal_bayar` (referensi ke kanal, mis. `SMEP`, `BU_REGINA`, `BU_LULUK`)
* `aktif` (boolean)

### 5.2 `kbs_batch` (Header Siklus)
* `id`, `no_batch` (unik)
* `proyek_id`, `entitas_id` (PT/unit bisnis)
* `siklus_ke` (integer; `1` = boleh tanpa realisasi)
* `periode_mulai`, `periode_selesai`
* `status` (lihat bagian 4.1)
* `saldo_awal_kbs`, `total_bkk_klaim`, `total_bkk_final`, `sisa_saldo_riil`
* `total_cf_diajukan`, `total_cf_acc`, `nominal_transfer_bersih`
* Metadata audit: `submitted_by/at`, `reviewed_by/at`, `approved_by/at`, `paid_at`

### 5.3 `kbs_realisasi_item` (Pengembalian BKK / LK)
* `id`, `batch_id`, `coa_id`, `uraian`
* `nominal_klaim` *(nilai asli proyek, tidak boleh ditimpa)*
* `nominal_final` *(nilai setelah koreksi Finance/HRD)*
* `alasan_koreksi` (wajib diisi jika `nominal_final != nominal_klaim`)
* `status_hrd` (`NOT_REQUIRED` | `PENDING` | `APPROVED` | `REVISED`)
* `file_bon` (lampiran digital)
* `ref_cf_item_lalu_id` *(nullable — untuk analitik Rencana vs. Realisasi)*

### 5.4 `kbs_cashflow_item` (Rencana Pengajuan CF)
* `id`, `batch_id`, `coa_id`, `uraian`
* `periode_beban_mulai`, `periode_beban_selesai` *(untuk validasi anti-dobel)*
* `nominal_diajukan` *(nilai asli proyek, tidak boleh ditimpa)*
* `nominal_acc` *(nilai setelah koreksi Finance/Direksi)*
* `catatan_koreksi` (wajib diisi jika `nominal_acc != nominal_diajukan`)
* `tipe_bayar` (`TOPUP_KBS` | `DIRECT_PAY`)
* `kanal_bayar` (`SMEP` | `BU_REGINA` | `BU_LULUK` — atau master dinamis)
* `status_transfer` (`PENDING` | `PAID`)
* `tanggal_transfer`, `bukti_transfer_file`, `penerima_nama/rekening` *(opsional untuk `DIRECT_PAY`)*

### 5.5 `kbs_ledger` (Kartu KBS / *Read-Only*)
* Dibentuk **hanya oleh sistem** saat batch mencapai status `PAID`.
* `id`, `tanggal`, `proyek_id`, `batch_id`
* `tipe_transaksi` (`CF` = Debet, `LK` = Kredit)
* `keterangan`, `debet`, `kredit`, `running_balance`

### 5.6 `kbs_audit_log` (Jejak Perubahan)
* Mencatat setiap perubahan status, revisi nominal (`before` / `after`), aktor, waktu, dan catatan.

---

## 6. Aturan Bisnis & Validasi Wajib

1. **Larangan Menimpa Angka Asli:** Kolom `nominal_klaim` dan `nominal_diajukan` bersifat *immutable* setelah `SUBMITTED`. Semua koreksi disimpan pada `nominal_final` / `nominal_acc` disertai alasan.
2. **Validasi Anti-Dobel Periode:** Sistem memberi peringatan atau memblokir jika ada item `kbs_cashflow_item` pada `proyek_id` dan `coa_id` yang sama dengan `periode_beban` yang tumpang tindih dengan batch aktif/terbayar sebelumnya.
3. **Gate HRD:** Batch tidak dapat berpindah ke `PENDING_APPROVAL` apabila masih terdapat item dengan `wajib_acc_hrd = true` yang berstatus `PENDING`.
4. **Isolasi Saldo & Transaksi `PAID`:** Hanya item `TOPUP_KBS` yang masuk ke Debet `kbs_ledger`. Setiap `batch_id` yang sudah `PAID` bersifat terkunci (*read-only*) dan hanya boleh dikoreksi melalui mekanisme penyesuaian/jurnal balik, bukan edit langsung.
5. **Konsistensi Antrean Transfer:** Total nominal pada antrean transfer per `(Entitas, Kanal Bayar)` wajib sama persis dengan total `APPROVED` pada batch yang dipilih.

---

## 7. Antarmuka & Output Utama

1. **Form Pengajuan Batch (Admin Project):** Satu layar dengan dua tab (`Realisasi BKK` & `Rencana CF`), saldo awal otomatis terbaca dari `kbs_ledger`.
2. **Layar Verifikasi Finance & HRD:** Tampilan berdampingan nominal klaim vs. nominal final, pratinjau foto/PDF bon langsung di halaman, serta pilihan tag `Kanal Bayar` & `Tipe Bayar`.
3. **Layar Approval Direksi:** Ringkasan eksekutif (Saldo Awal, BKK Final, Sisa Saldo, Total CF, Transfer Bersih) beserta penanda visual item yang dikoreksi, lengkap dengan tombol Approve/Revisi.
4. **Menu Antrean Transfer (Batch Mingguan):** Pengelompokan otomatis per `Entitas/PT` dan `Kanal Bayar` dengan fitur unggah bukti transfer massal/per item.
5. **Output Otomatis:**
   * **Kartu KBS per Proyek:** Buku besar kas proyek (*real-time running balance*).
   * **Rekap Pengembalian BKK (Accounting):** Filter berdasarkan entitas/PT, proyek, dan periode; siap ekspor (Excel/CSV) atau dipetakan ke *draft journal* ERP.
   * **Ringkasan ACC & Bukti Transfer (PDF/Email):** Dikirim otomatis ke Admin Project dan PM saat batch selesai.

---

## 8. Tahapan Implementasi yang Disarankan

* **Fase 1 — Inti Modul (MVP):** Master COA KBS, `kbs_batch` (Siklus 1 & 2+), form Realisasi & CF, verifikasi Finance + HRD, approval Direksi, antrean transfer per kanal, dan generasi otomatis `kbs_ledger` (Kartu KBS).
* **Fase 2 — Integrasi Accounting & Otomasi Dokumen:** Ekspor/auto-posting `Rekap Pengembalian BKK` ke modul Accounting, notifikasi otomatis (email/in-app), dan cetak PDF ringkasan ACC.
* **Fase 3 — Kontrol & Analitik Lanjutan:** Relasi `ref_cf_item_lalu_id` untuk laporan deviasi *Rencana vs. Realisasi* per pos biaya, serta dasbor SLA waktu persetujuan dan *aging* pengembalian BKK per proyek.