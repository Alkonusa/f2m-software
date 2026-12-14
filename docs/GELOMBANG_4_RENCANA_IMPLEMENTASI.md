# GELOMBANG 4 — Rencana & Catatan Implementasi

Dokumen ini merangkum eksekusi **GELOMBANG 4**: fitur **Export Laporan Excel
(`.xlsx`)** untuk setiap proyek beserta final polish aplikasi.

Status akhir: `npx tsc --noEmit` bersih, `npx eslint src --max-warnings=0` bersih,
`npx vitest run` **105 test lulus (10 berkas)**, `npx next build` sukses,
`npm run db:verify:export` **14/14 pemeriksaan lulus**, dan smoke test HTTP
produksi route export lulus.

---

## 1. Library & Arsitektur Ekspor

- **`exceljs` ^4.4.0** sudah terpasang di `dependencies` sehingga pembuatan
  workbook berjalan di server (Node runtime) tanpa ketergantungan eksternal.
- Seluruh logika laporan berada di satu modul:
  `src/server/export/projectExcelExporter.ts`, diekspor melalui barrel
  `src/server/export/index.ts`.
- **Satu sumber kebenaran:** generator **hanya** memanggil service layer —
  `getProjectDetail` (`projectService`), `listProcurementMatrix`
  (`procurementService`), dan `getProjectCashFlow` (`cashFlowService`). Tidak ada
  query Prisma maupun duplikasi rumus di layer Excel, sehingga:
  - angka laporan **100% identik** dengan tampilan layar;
  - rekonsiliasi **`CQ = 0`** yang dijaga engine ikut terbawa ke laporan;
  - RBAC service otomatis berlaku saat ekspor (pemanggil harus punya akses baca).
- Semua agregasi nominal memakai **`decimal.js`**; konversi ke `number` hanya
  terjadi pada saat menulis nilai sel Excel. Tanggal diformat dengan `date-fns`,
  dan label bulan dibangun dari pasangan integer `periodYear`/`periodMonth`
  (tidak ada pencocokan string nama bulan).

Fungsi utama:

```ts
buildProjectExcelReport(userId, projectId, { generatedBy })
  → { fileName, buffer, generatedAt }
```

Nama berkas: `F2M_Laporan_<KODE_PROYEK>_<yyyyMMdd-HHmm>.xlsx` (kode proyek
disanitasi agar aman dipakai sebagai nama berkas).

### Struktur Workbook — 3 Sheet

| Sheet | Isi |
| --- | --- |
| **Ringkasan & Kontrak** | Identitas proyek (kode, nama, status, lokasi, owner, tanggal mulai, periode cash flow, lead-time), tabel kontrak utama & addendum (nilai, DP, retensi, bulan pembayaran DP, tanggal tanda tangan), serta KPI: Nilai Kontrak Utama, Nilai Addendum, Total Nilai Kontrak, Total Anggaran PB, Total Komitmen PO (resmi vs forecast), Selisih PB vs PO, jumlah item melebihi anggaran, Total Cash In, Total Cash Out, Nett Cash Flow, **Saldo Kas Akhir**, status `CQ = 0`, kelengkapan progres, dan peringatan likuiditas + catatan metodologi. |
| **Schedule MOS & Pengadaan** | Dikelompokkan per **Divisi A–E** (plus divisi lain bila ada). Baris item anggaran menampilkan `pbBudgetValue` (dihitung **satu kali**), jumlah PO/split serta status resmi/forecast, dan ringkasan total PO + variance. Setiap PO/Split PO ditulis satu baris: nomor PO, status **FORECAST/PO RESMI**, merk, supplier, nilai PO, DP (%), nominal DP, pelunasan, **Target MOS**, **5 milestone** (`maxApprovalDate`, `maxPoDate`, `dpDueDate`, `giroDate`, `settlementDueDate`), serta status `CQ = 0`/ditahan. Ditutup subtotal per divisi dan total seluruh divisi. |
| **Matriks Cash Flow** | Tabel horizontal bulanan (header beku): **Cash In per kontrak**, **Cash Out per item PO**, total masing-masing, **Nett Cash Flow**, **Cumulative Cash Balance** (baris defisit di-highlight merah), kolom Total. Di bawahnya blok **validasi rekonsiliasi zero-tolerance**: nilai PO, nominal terdistribusi, selisih, status per item, dan baris TOTAL dengan `CQ = 0`. |

Sentuhan visual: judul/subjudul berwarna, baris header disorot, format Rupiah
`Rp #,##0.00` (negatif merah), format persen `0.00%`, border tipis, panel beku,
`print setup` *fit to width*, serta footer `Kode — Nama Sheet — Halaman X dari Y`.

---

## 2. Route Handler `GET /api/projects/[id]/export`

- Berkas: `src/app/api/projects/[id]/export/route.ts` (route dinamis `ƒ`).
- Alur: `requireAuth` → `buildProjectExcelReport(user.id, id)` →
  `toErrorResponse` untuk kegagalan.
- Header respons:

  ```
  Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
  Content-Disposition: attachment; filename="F2M_Laporan_<kode>_<stamp>.xlsx"
  Content-Length: <byteLength>
  Cache-Control: no-store
  ```

- **Hak akses:** seluruh role yang memiliki akses baca proyek, termasuk
  **DIREKSI** (read-only), LAPANGAN, PURCHASING, KEUANGAN, dan ADMIN. Penolakan
  memakai error baku: `401` tanpa sesi, `403` tanpa wewenang, `404` proyek tidak
  ditemukan.

---

## 3. Tombol Export di Workspace Proyek

`src/components/projects/project-workspace.tsx` menambahkan tombol
**“Export Excel (.xlsx)”** pada header workspace (sebelah badge peran/CQ),
berupa tautan unduh langsung ke `/api/projects/[id]/export`:

- memicu unduhan seketika lewat `Content-Disposition: attachment`;
- tersedia untuk **semua role** yang dapat membuka proyek (termasuk DIREKSI);
- tidak memerlukan state tambahan sehingga tetap sederhana dan andal.

---

## 4. Verifikasi

### Statis

```
npx tsc --noEmit                  # 0 error
npx eslint src --max-warnings=0   # 0 error / 0 warning
npx vitest run                    # 10 berkas, 105 test lulus
npx next build                    # sukses; /api/projects/[id]/export = ƒ dinamis
```

### Verifikasi data & workbook — `npm run db:verify:export`

| Pemeriksaan | Hasil |
| --- | --- |
| Export ADMIN / DIREKSI / LAPANGAN / PURCHASING / KEUANGAN | 5/5 lulus (±20 KB per berkas) |
| Struktur 3 sheet & urutannya | lulus |
| Ringkasan — identitas proyek & saldo kas akhir | sel = `70.315.253.610` = service |
| Ringkasan — status `CQ = 0` | lulus |
| Pengadaan — total PB (9.250.000.000) & PO (8.512.801.010) vs service | lulus |
| Pengadaan — Target MOS + 5 milestone | lulus |
| Cash flow — header 24 bulan + kolom Total | lulus |
| Cash flow — Cumulative Cash Balance = saldo akhir | lulus |
| Cash flow — blok validasi CQ: selisih `0` & status `CQ = 0` | lulus |
| Service — rekonsiliasi zero tolerance | lulus |

### Smoke test HTTP produksi (`next start -p 3215`)

| Skenario | Hasil |
| --- | --- |
| Login DIREKSI → daftar proyek | `200` |
| `GET /api/projects/[id]/export` (DIREKSI) | `200`, `Content-Type` xlsx, `Content-Disposition attachment; filename="F2M_Laporan_F2M-FMR-001_<stamp>.xlsx"` |
| Validasi berkas | ±20 KB, signature `PK` (zip/xlsx valid) |
| Baca ulang workbook | 3 sheet sesuai urutan |
| Ringkasan | `CQ = 0 — seimbang` |
| Matriks | saldo kas akhir sel = `70.315.253.610`; blok validasi TOTAL ada |
| Tanpa sesi | `401` JSON |
| Proyek tidak ditemukan | `404` |

---

## 5. Berkas Utama GELOMBANG 4

```
src/server/export/projectExcelExporter.ts   # generator workbook 3 sheet
src/server/export/index.ts                  # barrel export
src/app/api/projects/[id]/export/route.ts   # GET unduhan .xlsx
src/components/projects/project-workspace.tsx # tombol Export Excel
scripts/verify-gelombang4.ts                # verifikasi data & workbook
package.json                                # exceljs + skrip db:verify:export
```

GELOMBANG 4 selesai dan terverifikasi.
