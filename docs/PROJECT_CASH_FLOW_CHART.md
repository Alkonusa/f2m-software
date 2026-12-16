# Grafik Cash Flow Proyek (Live Workspace & Snapshot)

Dokumen ini mencatat implementasi grafik arus kas per proyek pada halaman
`/projects/[id]`, termasuk keterkaitan data Live Workspace dan Snapshot tutup
periode. Tanggal pengerjaan: **2026-12-16**.

## 1. Ringkasan Perubahan

| File | Perubahan | Alasan teknis |
| --- | --- | --- |
| `src/components/projects/project-cash-flow-chart.tsx` | **Baru.** Komponen `ProjectCashFlowChartCard`, `ProjectCashFlowChart`, `buildProjectCashFlowChartData`, dan `buildSnapshotCashFlowChartData`. | Grafik per proyek memakai ulang gaya grafik dashboard (Recharts `ComposedChart`, batang Cash In/Cash Out, garis saldo kumulatif, format Rupiah Miliar/Juta) tanpa menduplikasi perhitungan kas. |
| `src/components/projects/cash-flow-tab.tsx` | Menambahkan kartu grafik di bagian atas tab **Matriks Cash Flow & Progres**, sebelum ringkasan dan matriks bulanan. | Grafik berada pada konteks yang sama dengan tabel input, dapat disembunyikan (`Sembunyikan/Tampilkan Grafik`) agar ruang input tetap lega. |
| `src/components/projects/closing-tab.tsx` | Menambahkan kartu grafik **Snapshot** di dalam modal *Lihat* snapshot. | Snapshot menampilkan kondisi historis yang dibekukan, terpisah dari data live. |
| `src/server/services/cashFlowService.ts` | Payload `PeriodSnapshot` kini juga membekukan `items` dan `closedPeriods`. | Agar grafik Snapshot dapat menampilkan realisasi Cash Out (`isPaid`) dan periode yang sudah ditutup persis seperti saat snapshot dibuat. |
| `src/components/projects/project-cash-flow-chart.tsx` | Grafik progres memakai satu seri `Progres Kumulatif (%)` dari `MonthlyProgressPlan.cumulativeProgress`; seri `Realisasi Approved` dihapus. | Menjaga alur progres kumulatif sederhana tanpa approval/penguncian progres per bulan. |
| `src/components/projects/__tests__/project-cash-flow-chart.test.tsx` | **Baru.** 11 unit/component test. | Menguji data normal, data kosong, defisit, payload snapshot lama/baru, toggle tampil/sembunyi, dan sumber progres kumulatif tunggal. |

## 2. Sumber Data Tunggal (Zero Double-Counting)

Grafik **tidak menghitung ulang** arus kas. Data grafik dibangun dari DTO yang
sama dengan matriks:

- `cashFlow.months` — `CashFlowMonthDTO` (`totalCashIn`, `totalCashOut`,
  `cumulativeCashBalance`, `isCumulativeDeficit`).
- `cashFlow.items[].periods[]` — jadwal PO; hanya `isPaid = true` yang dihitung
  sebagai realisasi Cash Out.
- `cashFlow.closedPeriods` — bulan yang sudah ditutup; dipakai sebagai dasar
  penanda Cash In "Tercatat".
- `cashFlow.hasDeficitAlert` — indikator peringatan defisit pada kartu grafik.

Karena memakai `getProjectCashFlow()` / `computeProjectCashFlow()` yang juga
mengisi matriks, grafik otomatis ikut berubah saat pengguna menyimpan progres,
menandai pembayaran PO, atau melakukan `router.refresh()`. Rekonsiliasi
`CQ = 0` tetap dihitung di lapisan service, bukan di grafik.

### Live Workspace

- **Cash In – Rencana**: termin kontrak/addendum dari matriks.
- **Cash In – Tercatat**: bulan yang sudah ditutup periode (arsip historis).
  Model data belum menyimpan status pembayaran per termin masuk, sehingga
  realisasi Cash In belum dapat diverifikasi per tagihan.
- **Cash Out – Rencana**: seluruh jadwal DP/Pelunasan.
- **Cash Out – Realisasi**: jadwal PO dengan `isPaid = true`.
- **Saldo Kas Kumulatif**: garis indigo; bulan `isCumulativeDeficit` diberi
  titik merah dan kartu menampilkan `Badge` **Defisit kas** + `Alert`
  peringatan.

### Snapshot Tutup Periode

- Grafik dirender di dalam modal **Lihat** snapshot dengan badge **Snapshot**.
- Data berasal dari `payload.months`, `payload.items`, dan
  `payload.closedPeriods` yang dibekukan saat tutup periode.
- Snapshot lama yang belum memiliki `items`/`closedPeriods` tetap dapat
  digambarkan memakai nilai rencana dan saldo kumulatif beku; deret realisasi
  bernilai nol (tidak mengarang angka).
- Perubahan data live **tidak** mengubah grafik snapshot.

### Grafik Progres Kumulatif

- Grafik kurva-S proyek (`buildProjectProgressChartData` / `buildSnapshotProgressChartData`)
  memakai **satu sumber progres kumulatif** per kontrak (`cumulativeProgress` dari
  `MonthlyProgressPlan`, tertimbang nilai kontrak).
- Tidak ada lagi seri `Realisasi Approved`, status `isApproved`, atau aksi approval
  progres per bulan. Pengguna berwenang mengisi persentase kumulatif 0–100 per bulan
  lalu menekan **Simpan Progres**.
- Penguncian berbasis **Tutup Periode / Snapshot** tetap berlaku untuk periode yang
  sudah ditutup, sesuai aturan snapshot yang sudah ada.

## 3. Tampilan & Format

- Sum bu Y memakai singkatan Rupiah: `M` untuk miliar dan `jt` untuk juta,
  konsisten dengan grafik Portfolio Dashboard.
- Tooltip menampilkan nilai Rupiah penuh via `formatCurrency`.
- Warna konsisten: Cash In hijau (`#10b981` / `#6ee7b7`), Cash Out merah
  (`#fb7185` / `#be123c`), saldo kumulatif indigo (`#4f46e5`), garis nol dan
  titik defisit merah (`#e11d48`).
- Kartu grafik responsif (`ResponsiveContainer`) dan memiliki `role="img"`
  dengan `aria-label` yang menyebut jumlah bulan serta status defisit.

## 4. Pengujian

File: `src/components/projects/__tests__/project-cash-flow-chart.test.tsx`

1. Data normal: pemetaan bulan, rencana, realisasi Cash Out, dan Cash In
   tercatat sesuai `closedPeriods`.
2. Data kosong: `months = []` menghasilkan array kosong dan `EmptyState`
   (pesan status) pada grafik.
3. Defisit: `isCumulativeDeficit` menghasilkan `data-deficit="true"`, badge
   **Defisit kas**, dan `Alert` **Proyeksi defisit kas**.
4. Snapshot: pembacaan payload baru (`items`/`closedPeriods`) dan fallback
   snapshot lama.
5. Toggle: tombol `Sembunyikan Grafik`/`Tampilkan Grafik` bertipe `button`,
   mengatur `aria-expanded`, dan melepas/memasang grafik dari DOM.
6. Progres: `buildProjectProgressChartData`/`buildSnapshotProgressChartData` hanya
   memiliki `planProgress` dari progres kumulatif tunggal (tanpa `realizedProgress`
   atau `hasApproved`).

## 5. Status Verifikasi 2026-12-16

| Perintah | Hasil |
| --- | --- |
| `npx prisma db push --accept-data-loss` + `npx prisma generate` | Sukses; kolom approval (`isApproved`, `approvedAt`, `approvedById`) dihapus dari `monthly_progress_plans`. |
| `npx tsc --noEmit` | Lulus, tanpa error. |
| `npx vitest run` | **29 file / 281 test lulus**. |
| `npx next build` | Sukses (exit 0). Log `[api-error]` `cookies()` saat prerender route dinamis tetap muncul seperti baseline dan tidak menggagalkan build. |
