# Preview Workspace Purchase Order (Purchasing)

Dokumen ini mencatat prototipe UI **Opsi A** untuk workspace Purchase Order: tampilan
master-detail dengan data dummy, tanpa perubahan schema dan tanpa penyimpanan ke database.

## Tujuan

Memvalidasi tampilan, aturan kalkulasi budget, dan alur aksi PO sebelum memutuskan apakah
model data `PurchaseOrder` header (Opsi C) perlu dibuat. Prototipe tidak mengubah modul
pengadaan, termin, Cash Flow, Finance PO, maupun notifikasi yang sudah berjalan.

## Lokasi

- Route: `/purchasing/po-preview`
- Menu: grup **Finance** → **Preview PO** (role `FINANCE_PO_ROLES`: ADMIN, DIREKSI, KEUANGAN, PURCHASING)
- `DIREKSI` masuk mode baca-saja; role lain dapat mengubah draft dummy.

## Berkas

| Berkas | Fungsi |
| --- | --- |
| `src/core/engine/poTotals.ts` | Kalkulasi murni baris & header PO (`calculatePoLine`, `calculatePoSummary`). |
| `src/core/engine/__tests__/poTotals.test.ts` | 9 unit test kalkulasi diskon, pajak, budget, pembulatan. |
| `src/components/purchasing/po/po-types.ts` | Tipe header/baris prototipe, label status, factory draft baru. |
| `src/components/purchasing/po/dummy-data.ts` | 3 PO dummy realistis (kabel ladder, elbow, tee, cover, hanger, dll.). |
| `src/components/purchasing/po/po-list-panel.tsx` | Panel kiri: filter dan tabel daftar PO. |
| `src/components/purchasing/po/po-header-form.tsx` | Form header, diskon bertingkat, ringkasan nilai, aksi PO. |
| `src/components/purchasing/po/po-detail-grid.tsx` | Grid detail editable dengan kontrol budget dan highlight. |
| `src/components/purchasing/po/po-confirm-dialog.tsx` | Modal konfirmasi aksi destruktif (hapus, cancel, unlock). |
| `src/components/purchasing/po/po-preview-workspace.tsx` | Orkestrator state prototipe. |
| `src/components/purchasing/po/__tests__/po-detail-grid.test.tsx` | 5 test komponen (highlight, edit, aksi, read-only). |
| `src/app/purchasing/po-preview/page.tsx` | Halaman App Router + guard role dan `AppShell`. |
| `src/lib/app-navigation.ts` | Item menu **Preview PO** pada grup Finance. |

## Aturan Kalkulasi

Semua nominal memakai `decimal.js` dan dibulatkan ke 2 desimal (`ROUND_HALF_UP`).

- **Baris:** `bruto = qty × harga`; `diskon/unit = harga × disc% / 100` atau nominal diskon;
  `netto/unit = harga − diskon/unit`; `netto total = netto/unit × qty`.
- **Budget baris:** `budget max = qty × harga budget`; `selisih = budget max − netto total`.
  Selisih negatif menandai baris **over budget**.
- **Diskon header 1–3** diterapkan berurutan terhadap netto baris. Diskon dibatasi agar tidak
  melebihi dasar tersisa sehingga nilai PO tidak pernah negatif.
- **Pajak:** `NON_TAX` = 0; `TAXABLE` = dasar × % (ditambahkan); `INCLUDE_TAX` = dasar × % / (100 + %)
  (diektrak dari nilai akhir).
- **Sika Budget:** saldo pool dikurangi netto baris secara kumulatif. Saldo negatif ditampilkan
  minus (tidak di-clamp ke nol) dan ditandai merah.
- **Validasi baris:** `OVER_BUDGET`, `ZERO_QTY`, `ZERO_PRICE`, `INVALID_DISCOUNT`.

## Aturan Visual

- Baris **kuning**: over budget harga atau saldo budget pool minus.
- Baris **merah**: anomali qty/harga/diskon tidak valid.
- Sel `Selisih` hijau bila positif, merah bila negatif.
- `thead` grid detail dan daftar PO memakai `position: sticky`; grid dapat digulir horizontal.
- Tombol aksi memakai guard role; aksi hapus/cancel/unlock melalui modal konfirmasi, bukan
  `window.confirm`.

## Batasan Prototipe

- Data hanya di memori browser; refresh mengembalikan data dummy.
- Field header legacy (PO Type, flag YDA/GN1/DASA, diskon header, revisi, approval, print) belum
  dipersistenkan ke database.
- Supplier memakai `datalist` dummy, bukan picker Master Data.
- Cetak PO dan approval workflow belum diimplementasikan (hanya toast prototipe).
- Belum ada panggilan API atau audit `ActivityLog`; aturan RBAC nyata tetap di backend modul lama.

## Langkah Berikutnya

1. Kumpulkan masukan UX dari prototipe ini.
2. Putuskan apakah field header legacy perlu dipersistenkan (Opsi C) atau cukup master-detail
   di atas model `PurchaseOrderItem` sekarang (Opsi B).
3. Bila disetujui, sambungkan ke service/API dengan RBAC field-level, rekonsiliasi CQ = 0, dan
   audit trail.

## Verifikasi 2026-12-23

- `npx tsc --noEmit` lulus.
- `npx vitest run` 65 file / 566 test lulus.
- `npx next build` sukses (exit 0), route `/purchasing/po-preview` terdaftar dinamis.
