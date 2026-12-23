# Cetak Dokumen FPB, PO, dan TTM

Dokumen cetak dibuat agar menyerupai hasil print software legacy:

- **FPB** `FPB_0178_FPB-P_KT_SPF_ATI-SBY_11-26.pdf`
- **PO** `PO_0187_SPF_ATI-SBY_02-26.doc` (RTF hasil Crystal Reports)
- **TTM** `TTM_No_3145220.pdf`

Pendekatan yang dipilih: **HTML/CSS + browser print** (A4), tanpa dependency PDF baru.
Tombol **Cetak** membuka halaman cetak di jendela baru, lalu pengguna menekan
**Cetak / Simpan PDF** pada toolbar (atau `Ctrl+P`).

## Route

| Dokumen | Route | Sumber data |
|---|---|---|
| FPB utama | `/print/fpb/[id]` | `MaterialRequest` (`getMaterialRequest`) |
| FPB Addendum/Overbudget | `/print/fpb/[id]?source=budget` | `BudgetFpb` (`getBudgetFpb`) |
| PO Purchasing | `/print/po/[id]` | `PurchaseOrder` (`getPurchasingPo`) |
| TTM | `/print/ttm/[projectId]/[receiptId]` | `MaterialReceipt` (`getMaterialReceipt`) |

Semua route memakai `requireAuth()` dan service yang sudah menegakkan RBAC;
role yang tidak berhak mendapat pesan error, bukan dokumen.

## Berkas

```
src/lib/print/
  types.ts            model tampilan FPB/PO/TTM
  format.ts           format nominal/qty/tanggal/footer gaya legacy + alamat perusahaan
  pagination.ts       paginate(items, perPage)
  fpb-print.ts        buildFpbPrintModel, buildBudgetFpbPrintModel
  po-print.ts         buildPoPrintModel
  ttm-print.ts        buildTtmPrintModel
  __tests__/print-models.test.ts
src/components/print/
  print.css           kertas A4, margin mm, page-break, gaya tabel & tanda tangan
  print-parts.tsx     PrintFooter, PrintSignatures
  print-fpb.tsx
  print-po.tsx
  print-ttm.tsx
  print-toolbar.tsx   toolbar layar (disembunyikan saat print) + auto print opsional
  print-button.tsx    tombol pembuka jendela cetak di UI aplikasi
src/app/(print)/
  layout.tsx
  print/fpb/[id]/page.tsx
  print/po/[id]/page.tsx
  print/ttm/[projectId]/[receiptId]/page.tsx
```

Mapper murni (tanpa React/Next/Prisma) sehingga dapat diuji dengan vitest. Nominal
memakai `decimal.js`; tanggal memakai `date-fns`; nominal cetak memakai gaya
`en-US` dua desimal (`1,937,000.00`) seperti dokumen asli.

## Pemetaan utama

- **FPB**: nomor formulir + nomor internal, tanggal, proyek, lokasi, item
  (uraian, qty, UOM, estimasi harga bila ada), catatan, tanggal approved, dan
  4 kolom tanda tangan (Purchasing, SM, PM, Logistik Proyek). `STATUS` mencetak
  `POSTX` bila FPB sudah `DISETUJUI`, selain itu status apa adanya. `REV` selalu
  `0` karena skema belum menyimpan revisi.
- **PO**: kepala surat NPWP Jakarta, supplier, proyek, alamat kirim, item
  (vol, sat, harga, diskon baris, jumlah), DISC1/2/3 AMT hasil hitung berurutan
  dari diskon header, PPN, dan TOTAL. `Tgl Posting` = tanggal dibuat,
  `Tgl Approve` = tanggal approval.
- **TTM**: nomor formulir kiri, nomor sistem (segmen urut nomor internal) kanan,
  proyek, supplier, no PO, item qty/UOM, dan 4 kolom tanda tangan
  (Logistik, SM/PM, Pengirim, Penerima).

Field legacy yang belum ada di database (REV, pengiriman, jadwal masuk site,
no pol kendaraan, jam diterima, no kontrak, UP supplier) **dibiarkan kosong
seperti blanko asli**; tidak ada perubahan skema.

## Halaman banyak

Browser tidak menyediakan nomor halaman total pada CSS print, jadi item dipecah
per halaman oleh `paginate` (FPB 14 baris, PO 10 baris, TTM 12 baris). Setiap
halaman mengulang kepala surat dan footer `Print Date/Time` + `Hal. x dari y`;
blok catatan dan tanda tangan hanya muncul di halaman terakhir.

## Batasan

- Selisih posisi cetak 1–2 mm masih mungkin antar browser/printer; hasil paling
  mirip didapat dengan mencetak ke PDF dari Chrome/Edge.
- Referensi FPB pada PO, kontak/UP supplier, dan nomor kontrak belum tersimpan
  di skema PO sehingga tercetak kosong.
- Nama penanda tangan PO diisi dari pembuat & approver; kolom supplier memakai
  nama supplier.

## Verifikasi 2026-12-23

- `npx tsc --noEmit` lulus.
- `npx vitest run` 70 file / 614 test lulus.
- `npx next build` sukses (exit 0), termasuk ketiga route `/print/...`.
- 2 test lama di `material-request-buttons.test.tsx` diselaraskan dengan label
  formulir terbaru (`Nomor FPB Manual`, bukan `Nomor Formulir`).
