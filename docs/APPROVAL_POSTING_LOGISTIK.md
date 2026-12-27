# Approval Direksi, Posting TTM/FPMP, dan Pengembalian ke Draft oleh Admin

Status: diterapkan untuk modul di luar F2M (Budget Estimasi, FPB, FPB
Addendum/Overbudget, PO Purchasing, TTM, FPMP). Modul F2M tidak berubah.

## Alur status

Budget Estimasi, FPB, FPB Addendum/Overbudget, dan PO memakai status yang
sudah ada: `DRAFT`/`DITOLAK` dapat direvisi, `DIAJUKAN` terkunci menunggu
keputusan, `DISETUJUI` final dan terkunci.

TTM dan FPMP memakai siklus:

```text
DRAFT → DIAJUKAN → DISETUJUI → DIPOSTING
   ↑          └── ditolak ──→ DITOLAK ──→ revisi
   └────────────── dikembalikan Admin ──────────┘
```

- Draft TTM/FPMP tidak mengubah stok dan tidak mereservasi qty PO.
- TTM hanya dapat dibuat dari PO `DISETUJUI`. Validasi qty PO dilakukan
  saat posting terhadap total TTM yang sudah `DIPOSTING`.
- FPMP memvalidasi kecukupan stok saat posting, bukan saat draft dibuat.
- Posting TTM/FPMP dilakukan role pemilik dokumen (`PIC_PROYEK`/`PM_PROYEK`),
  bukan Admin dan bukan Direksi.
- Direksi hanya menyetujui/menolak; Direksi tidak mengedit isi dokumen.

## Pengembalian ke draft oleh Admin

Admin dapat mengembalikan dokumen `DISETUJUI` (dan TTM/FPMP `DIPOSTING`)
ke `DRAFT` dengan alasan wajib. Admin tidak mengedit isi dokumen; setelah
dikembalikan, role pemilik merevisi lalu dokumen wajib diajukan dan
disetujui Direksi lagi. Seluruh aksi tercatat di `ActivityLog` dalam
transaksi yang sama.

Guard dokumen hilir (reset ditolak dengan `409`, tanpa efek samping):

| Dokumen | Penghalang |
|---|---|
| Budget Estimasi | Masih ada FPB/FPB Addendum non-batal pada proyek. |
| FPB utama & Addendum/Overbudget | Sudah dipakai baris PO. |
| PO | Sudah tertaut F2M atau sudah memiliki TTM. |
| TTM | Sudah memiliki Nota Beli aktif, atau pembalikan stok membuat saldo negatif. |
| FPMP | Tidak ada penghalang; stok dikembalikan. |

Urutan pembongkaran: FPMP → TTM → PO → FPB → Budget Estimasi.

## Unpost dan stok

- Unpost FPMP menambah kembali saldo dan membuat mutasi balik.
- Unpost TTM mengurangi saldo dan membuat mutasi balik, hanya jika saldo
  material per UOM tidak menjadi negatif. Jika stok sudah terpakai FPMP,
  FPMP terkait harus dikembalikan lebih dulu.
- Ledger lama tidak dihapus; mutasi balik tertaut lewat `reversalOfId`
  dengan `postingVersion` yang sama. Posting ulang menaikkan versi.
- Status, stok, ledger, dan audit berubah dalam satu transaksi.

## Nota Beli minimal

`PurchaseInvoice` kini dicatat di database (nomor invoice, tanggal,
payment deadline, status `AKTIF`/`DIBATALKAN`, daftar TTM). TTM yang sudah
tertaut Nota Beli aktif tidak dapat dikembalikan ke draft; koreksinya harus
melalui revisi Nota Beli. Alur revisi Nota Beli belum dibuat dan merupakan
tahap lanjutan; untuk sementara jalur revisi TTM ber-nota ditutup.

Data TTM/FPMP lama di-backfill sebagai `DIPOSTING` karena stoknya sudah
bergerak sejak dokumen dibuat.

## Endpoint baru

- `PUT /api/lapangan/ttm/[projectId]/[receiptId]` — revisi draft TTM.
- `POST /api/lapangan/ttm/[projectId]/[receiptId]` — submit/approve/reject/post/resetDraft.
- `PUT|POST /api/lapangan/fpmp/[projectId]/[issueId]` — sama untuk FPMP.
- `PUT /api/operasional/budget-fpb/[id]` — revisi FPB Addendum/Overbudget.
- `resetDraft` pada action endpoint Budget Estimasi, FPB, FPB
  Addendum/Overbudget, dan PO (khusus ADMIN, alasan wajib).
- `POST /api/accounting/nota-beli/[projectId]` — catat Nota Beli minimal.
