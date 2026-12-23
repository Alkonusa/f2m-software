# 06 — State Machine dan Rantai Approval

Semua transisi divalidasi di service dalam transaksi, memakai row lock (`FOR UPDATE`) agar aksi ganda tidak mungkin terjadi. Setiap transisi menulis `ActivityLog`.

## 1. Proyek (`ProjectStatus`)

```
PERENCANAAN ──► AKTIF ──► SELESAI ──► ARSIP
      │            │
      └──► DITUNDA ◄┘
              │
              └──► AKTIF
```

- Status bebas diubah `ADMIN`/`ESTIMATOR` lewat `ProjectUpdateInput` (tidak ada state machine ketat di service).
- Proyek `ARSIP` dikecualikan dari KPI Finance PO.

## 2. FPB Material (`MaterialRequestStatus`)

Status: `DRAFT`, `DIAJUKAN`, `PERLU_KLARIFIKASI`, `DISETUJUI`, `DITOLAK`, `DIBATALKAN`.

```
DRAFT ──submit(ADMIN)──► DIAJUKAN
DIAJUKAN ──approve(tahap aktif)──► DIAJUKAN (masih ada tahap) / DISETUJUI (tahap final)
DIAJUKAN ──reject(tahap aktif)──► DITOLAK
DIAJUKAN ──clarify(tahap aktif)──► PERLU_KLARIFIKASI
PERLU_KLARIFIKASI ──answer(pengaju/ADMIN)──► DIAJUKAN
{DRAFT|DIAJUKAN|PERLU_KLARIFIKASI|DISETUJUI} ──cancel(ADMIN)──► DIBATALKAN
```

Aturan pasti (dari service):

| Aksi | Siapa | Syarat | Efek |
| --- | --- | --- | --- |
| `submit` | hanya `ADMIN` | status `DRAFT` | Refresh snapshot budget, susun ulang rantai approval, `submittedAt`, status `DIAJUKAN` |
| `approve` | role tahap aktif + keanggotaan proyek | status `DIAJUKAN`, tahap aktif `MENUNGGU` | Tahap `DISETUJUI`; bila tahap final → FPB `DISETUJUI` + `approvedAt` |
| `reject` | role tahap aktif | status `DIAJUKAN` | Tahap `DITOLAK`, tahap berikutnya `DIBATALKAN`, FPB `DITOLAK` + alasan |
| `clarify` | role tahap aktif | status `DIAJUKAN` | Tahap `KLARIFIKASI`, FPB `PERLU_KLARIFIKASI` |
| `answer` | pengaju atau `ADMIN` | status `PERLU_KLARIFIKASI`, tahap aktif `KLARIFIKASI`, alasan wajib | Tahap kembali `MENUNGGU` (catatan jawaban ditambahkan), FPB `DIAJUKAN` |
| `cancel` | hanya `ADMIN` | status salah satu di atas | Tahap `MENUNGGU`/`KLARIFIKASI` → `DIBATALKAN`, FPB `DIBATALKAN` |

Larangan yang diuji:

- Tidak dapat memutuskan tahap yang bukan milik role Anda (`403`).
- Tidak dapat approve bila FPB menunggu klarifikasi (`409`).
- Tidak dapat submit dua kali (`409`).
- Direksi global, tetapi QS/PIC harus anggota proyek dengan `projectRole` yang sama dengan `approverRole`.

### Rantai approval FPB

| Budget pool | Tahap 1 | Tahap 2 |
| --- | --- | --- |
| `KONTRAK` / null | `DIREKSI` | — |
| `ADDENDUM` | `QS` | `DIREKSI` |
| `OVERBUDGET` | `PIC_PROYEK` | `DIREKSI` |
| Material Bantu / Non Project | `DIREKSI` | — |

Setiap tahap disimpan di `MaterialRequestApproval` (`step`, `approverRole`, `status`, `decidedBy`, `note`). Rantai disusun ulang saat submit dan bila FPB lama belum punya tahap.

### Status tahap (`MaterialRequestApprovalStatus`)

`MENUNGGU` → `DISETUJUI` | `DITOLAK` | `KLARIFIKASI` | `DIBATALKAN`; `KLARIFIKASI` → `MENUNGGU` (setelah dijawab).

## 3. FPB Budget Addendum/Overbudget (`BudgetFpb`)

Menggunakan enum status yang sama (`MaterialRequestStatus`) dan alur aksi yang sama (`submit`, `approve`, `reject`, `clarify`, `answer`, `cancel`) dengan rantai:

| Jenis | Tahap 1 | Tahap 2 |
| --- | --- | --- |
| `ADDENDUM` | `QS` | `DIREKSI` |
| `OVERBUDGET` | `PIC_PROYEK` | `DIREKSI` |

Baca halaman: `ADMIN`, `DIREKSI`, `QS`, `PIC_PROYEK`. Buat/ajukan/batalkan: `ADMIN`. Keputusan: approver tahap aktif.

## 4. Termin Pembayaran PO (`PoPaymentTermStatus`)

```
BELUM_BAYAR ──serahkan-giro (GIRO)──► GIRO_BEREDAR ──cairkan-giro──► LUNAS
BELUM_BAYAR ──bayar (TRANSFER/CASH)──► LUNAS
GIRO_BEREDAR ──batalkan──► BELUM_BAYAR
LUNAS ──batalkan──► BELUM_BAYAR
```

Aksi yang ditawarkan harus konsisten dengan status **dan** metode:

| Status | Metode | Aksi yang tersedia |
| --- | --- | --- |
| `BELUM_BAYAR` | `GIRO` | Serahkan Giro |
| `BELUM_BAYAR` | `TRANSFER`/`CASH`/null | Bayar Termin |
| `GIRO_BEREDAR` | `GIRO` | Cairkan Giro, Batalkan Status Pembayaran |
| `LUNAS` | apa pun | Batalkan Status Pembayaran |

Aksi `bayar` menetapkan metode menjadi `TRANSFER`/`CASH` di server; aksi `serahkan-giro` wajib `giroNumber` + `giroDueDate`.

Pelaku: `KEUANGAN`/`ADMIN` untuk transisi status; `PURCHASING`/`ADMIN` untuk menyusun termin. Termin `LUNAS` pada periode tertutup ditolak `409`.

## 5. PO Purchasing (`PurchaseOrderApprovalStatus`)

```
DRAFT ──submit──► DIAJUKAN ──approve(DIREKSI)──► DISETUJUI
                     │
                     └──reject(DIREKSI, alasan wajib)──► DITOLAK
DITOLAK ──revisi──► DRAFT/DIAJUKAN (PO yang sama)
```

- Buat/ubah/ajukan: `ADMIN`, `PURCHASING`.
- Keputusan: `DIREKSI`.
- PO `DISETUJUI` menjadi pilihan `options` untuk ditautkan ke item PO F2M, dan tidak dapat diubah/dihapus setelah tertaut.

## 6. Tagihan Kontrak (`ContractBillingStatus`)

```
DRAFT ──► DIAJUKAN ──► LUNAS
```

- `DIAJUKAN` dipakai saat tagihan diserahkan; `LUNAS` saat `paidDate` dicatat.
- Aksi `create-billing` (status awal sesuai input/default `DIAJUKAN`), `mark-billing-paid`, `delete-billing`.
- Tagihan lewat jatuh tempo dan belum lunas ditampilkan `OVERDUE` (status turunan, bukan nilai database).

## 7. Snapshot dan Penguncian Periode

```
Periode terbuka ──create-snapshot──► Periode tertutup (immutable)
Periode tertutup ──reopen-period (ADMIN/DIREKSI, alasan)──► Periode terbuka
```

- Selama tertutup, seluruh mutasi yang menyentuh periode (progres, termin lunas, tagihan, FPB terkait) ditolak `409`.
- Snapshot tidak dapat diubah/dihapus oleh role mana pun.
- Reopen tercatat di `PeriodReopen` (alasan, pelaku, waktu) dan `ActivityLog`.

## 8. Notifikasi

```
dibuat (isRead=false) ──klik/tandai dibaca──► isRead=true
notifikasi FPB ──tahap diputuskan──► ditandai dibaca
notifikasi FPB ──klarifikasi dijawab──► diaktifkan kembali
```

Notifikasi FPB hanya tampil selama FPB `DIAJUKAN` dan masih ada tahap `MENUNGGU`. Idempotensi dijamin unique constraint `(userId, paymentTermId, overdueCycle)`, `(userId, contractBillingId, billingCycle)`, dan `(userId, budgetFpbId, approvalStep)`.

## 9. Master Data

Supplier dan Subkon memakai siklus lunak `isActive = true ↔ false` (tidak dihapus permanen). Material dapat diubah/dihapus permanen. Relasi yang masih direferensikan menolak penghapusan (`409`).

## 10. Ringkasan Matriks Transisi

| Entitas | Status awal | Status akhir | Pemicu | Otoritas |
| --- | --- | --- | --- | --- |
| Proyek | `PERENCANAAN` | `AKTIF`/`DITUNDA`/`SELESAI`/`ARSIP` | Update proyek | ADMIN, ESTIMATOR |
| FPB | `DRAFT` | `DIAJUKAN` | submit | ADMIN |
| FPB | `DIAJUKAN` | `DISETUJUI` | approve final | tahap aktif |
| FPB | `DIAJUKAN` | `DITOLAK` | reject | tahap aktif |
| FPB | `DIAJUKAN` | `PERLU_KLARIFIKASI` | clarify | tahap aktif |
| FPB | `PERLU_KLARIFIKASI` | `DIAJUKAN` | answer | pengaju/ADMIN |
| FPB | aktif | `DIBATALKAN` | cancel | ADMIN |
| Termin | `BELUM_BAYAR` | `LUNAS` | bayar | KEUANGAN/ADMIN |
| Termin | `BELUM_BAYAR` | `GIRO_BEREDAR` | serahkan-giro | KEUANGAN/ADMIN |
| Termin | `GIRO_BEREDAR` | `LUNAS` | cairkan-giro | KEUANGAN/ADMIN |
| Termin | `GIRO_BEREDAR`/`LUNAS` | `BELUM_BAYAR` | batalkan | KEUANGAN/ADMIN |
| PO Purchasing | `DRAFT` | `DIAJUKAN` | submit | ADMIN/PURCHASING |
| PO Purchasing | `DIAJUKAN` | `DISETUJUI`/`DITOLAK` | approve/reject | DIREKSI |
| Tagihan | `DIAJUKAN` | `LUNAS` | mark-billing-paid | KEUANGAN/ADMIN |
| Periode | terbuka | tertutup | create-snapshot | KEUANGAN/ADMIN |
| Periode | tertutup | terbuka | reopen-period | ADMIN/DIREKSI |
