# Arus Kas Portofolio: Cash In, Cash Out & Saldo Kas Akhir

Terakhir diperbarui: 2026-12-19

## 1. Tujuan

Dashboard Portofolio (`/`) menampilkan ringkasan gabungan seluruh proyek yang dapat diakses pengguna:

- **Cash In** (rencana & realisasi)
- **Cash Out** (rencana & realisasi)
- **Saldo Kas Akhir** (proyeksi & realisasi)
- Grafik 4 seri arus kas + 2 garis saldo
- Matriks bulanan lengkap dengan baris total
- Kolom Cash Out dan saldo realisasi pada tabel Daftar Proyek

## 2. Rumus

Notasi per periode `t` (tahun, bulan) dan kontrak `i`:

- `K` = nilai kontrak, `P` = progres kumulatif rencana (%), `R` = progres kumulatif realisasi (%)
- `dp` = % DP, `ret` = % retensi, `ΔP = P(t) − P(t−1)` (bulan pertama `P(t−1) = 0`)

### Cash In (per kontrak per bulan)

```
Bruto(t)    = K × ΔP / 100
Pot. DP(t)  = K × dp% × ΔP / 100
Neto(t)     = K × ΔP / 100 × (100 − dp − ret) / 100
Retensi(t)  = Bruto − Pot. DP − Neto            (penyerap pembulatan)

Cash In Rencana(t)   = Neto(t) + DP Awal(t)     // DP Awal = K × dp% pada bulan dpPaymentPeriod
Cash In Realisasi(t) = NetoRealisasi(t)         // tanpa DP awal agar tidak dobel hitung
```

### Cash Out (per baris termin PO / jadwal MOS)

```
Status LUNAS      → Cash Out Realisasi pada tanggal kas efektif (paidDate / giro cair)
Status selainnya  → Cash Out Rencana pada plannedDate / jadwal MOS
Cash Out Total(t) = Cash Out Rencana(t) + Cash Out Realisasi(t)
```

Baris termin tanpa tanggal efektif tidak masuk kurva; nilai totalnya dikirim DTO sebagai
`totals.undatedCashOut` dan ditampilkan sebagai catatan di dashboard.

### Saldo (akumulatif, saldo awal 0)

```
Nett Proyeksi(t)   = Cash In Rencana(t) − Cash Out Total(t)
Saldo Proyeksi(t)  = Saldo Proyeksi(t−1) + Nett Proyeksi(t)

Nett Realisasi(t)  = Cash In Realisasi(t) − Cash Out Realisasi(t)
Saldo Realisasi(t) = Saldo Realisasi(t−1) + Nett Realisasi(t)
```

### Total / KPI

```
Total Cash In Rencana      = Σ Cash In Rencana
Total Cash In Realisasi    = Σ Cash In Realisasi
Total Cash Out Rencana     = Σ Cash Out Rencana
Total Cash Out Realisasi   = Σ Cash Out Realisasi

Saldo Kas Akhir Proyeksi   = Total Cash In Rencana − (Cash Out Rencana + Cash Out Realisasi)
Saldo Kas Akhir Realisasi  = Total Cash In Realisasi − Cash Out Realisasi
```

Identitas rekonsiliasi:

```
Saldo Proyeksi (bulan terakhir) = closingCashBalance lama
Saldo Proyeksi − Saldo Realisasi = (Cash In Rencana − Cash In Realisasi) − Cash Out Rencana
                                = sisa piutang − sisa kewajiban
```

## 3. Sumber Data & DTO

`getPortfolioSummary` (`src/server/services/cashFlowService.ts`) memanggil `computeProjectCashFlow`
per proyek, lalu mengagregasi 4 seri dengan `buildCashFlowSeriesAmounts` dan
`buildPortfolioCashFlowMatrix` (keduanya di `src/core/engine/`).

Field baru:

| Tipe | Field |
|---|---|
| `PortfolioMonthDTO` | `cashInRealized`, `cashOutPlanned`, `cashOutRealized`, `nettCashFlowRealized`, `cumulativeCashBalanceRealized`, `isRealizedDeficit` |
| `PortfolioProjectSummaryDTO` | `totalCashInRealized`, `totalCashOutPlanned`, `totalCashOutRealized`, `closingCashBalanceRealized` |
| `PortfolioSummaryDTO.totals` | `totalCashInRealized`, `totalCashOutPlanned`, `totalCashOutRealized`, `nettCashFlowRealized`, `closingCashBalanceRealized`, `undatedCashOut` |

Field lama (`totalCashIn`, `totalCashOut`, `closingCashBalance`, `cumulativeCashBalance`) tidak
berubah makna: Cash In rencana, Cash Out total, dan saldo proyeksi.

## 4. File Terkait

- `src/core/engine/cashFlowChart.ts` — `buildCashFlowSeriesAmounts` (agregasi Decimal) + wrapper grafik lama.
- `src/core/engine/portfolioCashFlow.ts` — `buildPortfolioCashFlowMatrix` (gabung periode, isi bulan kosong, saldo proyeksi/realisasi, flag defisit).
- `src/server/services/cashFlowService.ts` — DTO & agregasi `getPortfolioSummary`.
- `src/components/dashboard/portfolio-dashboard.tsx` — blok KPI arus kas, tabel proyek.
- `src/components/dashboard/portfolio-cash-flow-chart.tsx` — 4 batang + 2 garis saldo.
- `src/components/dashboard/portfolio-cash-flow-matrix.tsx` — matriks bulanan + total.
- `src/test/fixtures.ts` — `makePortfolio` dengan field baru.

## 5. Batasan yang Diketahui

- **DP awal realisasi** belum memiliki tabel tersendiri; `Cash In Realisasi` mengikuti
  `calculateContractCashInRealization` (tanpa DP awal) sehingga saldo realisasi belum memuat DP
  yang benar-benar diterima. Seri rencana tetap memuat DP awal terjadwal.
- **Termin tanpa tanggal** tidak dapat dipetakan ke bulan; nilainya tampil sebagai catatan
  (`undatedCashOut`), bukan bagian kurva.
- Saldo memakai **saldo awal 0** karena proyek belum menyimpan saldo kas awal.
- Flag defisit pada Alert dashboard memakai `hasDeficitAlert` per proyek (`deficitProjectCount`),
  sedangkan baris matriks memakai saldo gabungan portofolio. Keduanya bisa berbeda karena surplus
  satu proyek dapat menutup defisit proyek lain pada bulan yang sama.
- Modul `cashFlowChart.ts` untuk grafik proyek tetap tidak mengeluarkan saldo kas akhir; saldo
  portofolio dihitung oleh modul terpisah `portfolioCashFlow.ts`.

## 6. Pengujian

- `src/core/engine/__tests__/portfolioCashFlow.test.ts` — agregasi multi-proyek, pengisian bulan
  kosong, presisi desimal, flag defisit proyeksi/realisasi, periode tidak valid.
- `src/core/engine/__tests__/cashFlowChart.test.ts` — `buildCashFlowSeriesAmounts` mengembalikan
  nominal Decimal per seri.
- `src/components/dashboard/__tests__/portfolio-cash-flow-matrix.test.tsx` — render matriks dan
  pesan kosong.
- `src/components/dashboard/__tests__/portfolio-dashboard.test.tsx` — KPI arus kas, matriks, dan
  kolom Cash Out/Saldo Proyeksi pada tabel proyek.

## 7. Halaman Daftar Proyek (2026-12-24)

Tabel Daftar Proyek dipindah dari Portfolio Eksekutif (`/`) ke halaman tersendiri
`/daftar_proyek` (menu **Daftar Proyek** di sidebar grup F2M, role `PORTFOLIO_ROLES`;
`ESTIMATOR` diarahkan ke `/estimasi/budget`). Komponen: `PortfolioProjectList`
(`src/components/dashboard/portfolio-project-list.tsx`), menerima `role`, `projects`, dan
`projectCount`. Sumber data tidak berubah: `getPortfolioSummary(user.id)` di server component
`src/app/daftar_proyek/page.tsx`. Dashboard tetap menautkan ke halaman ini lewat tombol
**Buka Daftar Proyek**. Tes tabel: `portfolio-project-list.test.tsx`.

## 8. Status Verifikasi 2026-12-19

| Perintah | Hasil |
|---|---|
| `npx tsc --noEmit` | lulus |
| `npx vitest run` | 48 file / 437 test lulus |
| `npx next build` | sukses |
