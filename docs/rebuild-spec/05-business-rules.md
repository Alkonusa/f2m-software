# 05 — Aturan Bisnis dan Rumus Perhitungan

Semua fungsi di sini berada di `src/core/engine/` (murni, teruji Vitest). Nominal memakai `decimal.js`; tanggal memakai `date-fns` dan pasangan `periodYear`/`periodMonth`. Pembulatan uang 2 desimal dan persentase 4 desimal memakai `roundMoney`/`roundPercent` (`ROUND_HALF_UP`, default decimal.js).

Setiap rumus di bawah memiliki test vector di `src/core/engine/__tests__/`. **Test vector tersebut adalah bagian dari acceptance contract**: hasil rebuild harus lulus test yang sama.

## 1. Cash In dari Progres Kontrak (`cashInCalculator.ts`)

Input: `contractValue`, `dpPercentage` (default 20), `retentionPercentage` (default 5), `dpPaymentPeriod?`, dan daftar progres kumulatif bulanan.

Untuk setiap bulan, dengan `delta = cumulativeProgress(bulan) − cumulativeProgress(bulan sebelumnya)` (bulan pertama dihitung dari 0):

```
grossProgressAmount = contractValue × delta / 100
dpRecoveryAmount    = grossProgressAmount × dpPercentage / 100
retentionAmount     = grossProgressAmount × retentionPercentage / 100
netProgressAmount   = grossProgressAmount − dpRecoveryAmount − retentionAmount
dpInitialAmount     = contractValue × dpPercentage / 100   (hanya pada bulan dpPaymentPeriod)
totalCashIn         = netProgressAmount + dpInitialAmount
```

- `delta` tidak boleh negatif (progres kumulatif wajib monoton).
- `dpPercentage + retentionPercentage ≤ 100`; jika melebihi → error.
- Bila `dpPaymentPeriod` tidak diisi, DP awal tidak dibayarkan pada bulan mana pun (`pendingDpInitial`).
- **Realisasi** (`calculateContractCashInRealization`) memakai rumus yang sama untuk bruto/DP/retensi/neto, tetapi **tanpa DP awal** agar DP tidak dihitung dua kali.
- Total per kontrak: `totalCashIn`, `totalGrossProgress`, `totalDpRecovery`, `totalRetention`, `totalNetProgress`.

## 2. Termin Pembayaran PO (`paymentTerms.ts`)

### 2.1 Tanggal efektif Cash Out

| Status | Metode | Tanggal efektif |
| --- | --- | --- |
| `BELUM_BAYAR` | apa pun | `plannedDate` |
| `GIRO_BEREDAR` | `GIRO` | `giroDueDate`, fallback `plannedDate` |
| `LUNAS` | `TRANSFER`/`CASH` | `paidDate` |
| `LUNAS` | `GIRO` | `paidDate`, fallback `giroDueDate`, lalu `plannedDate` |

`paymentTermDueDate` sama dengan tanggal efektif, kecuali `LUNAS` → `paidDate ?? giroDueDate ?? plannedDate`.

Termin tanpa tanggal efektif masuk kategori *unassigned*: tidak digeser ke MOS dan tidak masuk kurva arus kas, tetapi muncul sebagai peringatan.

### 2.2 Rekonsiliasi CQ = 0

```
total      = Σ amount(termin)
difference = poValue − total
```

Bila `difference ≠ 0`, selisih diserap ke **termin terakhir**:

```
amount(terakhir) = amount(terakhir) + difference
```

Bila hasilnya negatif → error. `differenceAbsorbed` dan `adjustedIndex` dikembalikan untuk audit. Invarian: `Σ amount = poValue` persis.

## 3. Split PO dan Agregasi Multi-PO (`poSplitter.ts`)

```
dpAmount         = ROUND(poValue × dpPercentage / 100, 2)
settlementAmount = poValue − dpAmount
```

Pelunasan menyerap seluruh selisih pembulatan sehingga `dpAmount + settlementAmount = poValue` selalu tepat.

Agregasi terhadap satu item anggaran:

```
SUM(poValue) dihitung dari seluruh PO pada budgetItemId
variance     = pbBudgetValue − SUM(poValue)
pbBudgetValue dihitung SATU KALI per budgetItemId
```

Baris PO yang berulang tidak boleh menggandakan total anggaran. `aggregateSplitPoGroups` melakukan hal yang sama untuk baris laporan Split PO.

## 4. Matriks Likuiditas (`liquidityEngine.ts`)

Per bulan:

```
nettCashFlow          = totalCashIn − totalCashOut
cumulativeCashBalance = cumulativeCashBalance(bulan sebelumnya) + nettCashFlow
```

Bulan pertama dimulai dari `openingBalance` proyek (default 0). Ditandai:

- `hasNegativeNett` bila nett bulan itu negatif,
- `isCumulativeDeficit` bila saldo kumulatif negatif.

Rekonsiliasi per item PO: `variance = distributedTotal − poValue`; `isBalanced = variance = 0`. Batch menggabungkan hasil per item.

## 5. Arus Kas Portofolio (`portfolioCashFlow.ts`)

Untuk setiap bulan gabungan lintas proyek (bulan kosong diisi nol):

```
nettProyeksi(t)  = cashInRencana(t) − (cashOutRencana(t) + cashOutRealisasi(t))
nettRealisasi(t) = cashInRealisasi(t) − cashOutRealisasi(t)
saldoProyeksi(t)  = saldoProyeksi(t−1) + nettProyeksi(t)
saldoRealisasi(t) = saldoRealisasi(t−1) + nettRealisasi(t)
```

Dengan saldo awal 0:

```
Saldo Kas Akhir Proyeksi = Σ Cash In Rencana − Σ Cash Out Total
Saldo Kas Akhir Realisasi = Σ Cash In Realisasi − Σ Cash Out Realisasi
```

Identitas yang harus berlaku: `Saldo Proyeksi − Saldo Realisasi = sisa piutang − sisa kewajiban`.

Cash Out total = rencana + realisasi yang sudah bertanggal. Termin tanpa tanggal tidak masuk kurva dan dilaporkan sebagai `undatedCashOut`.

## 6. Empat Seri Grafik Arus Kas (`cashFlowChart.ts`)

| Seri | Sumber |
| --- | --- |
| `cashInRencana` | `CashFlowContractMonthDTO.totalCashIn` (rencana) |
| `cashInRealisasi` | `realizedCashIn` (neto progres realisasi; `null` bila belum ada) |
| `cashOutRencana` | Baris termin yang **belum** `LUNAS` pada tanggal efektifnya |
| `cashOutRealisasi` | Baris termin `LUNAS` pada tanggal bayar/jatuh tempo giro |

- Perhitungan per **baris termin**, bukan per PO: DP lunas dan pelunasan belum bayar pada PO yang sama masuk seri berbeda.
- `buildCashFlowSeriesAmounts` mengagregasi empat seri memakai `Decimal` dan menjadi sumber tunggal grafik proyek maupun portofolio; `buildCashFlowChartSeries` hanya membungkusnya menjadi `number` untuk Recharts.
- Fallback: PO tanpa termin dibaca dari jadwal legacy (`isPaid`); snapshot lama tanpa `contracts`/`items` memakai `totalCashIn`/`totalCashOut` beku dengan realisasi 0 (tidak mengarang angka).
- Tidak ada seri saldo kas akhir; `isDeficit` hanya dipakai untuk badge/alert.

## 7. Penagihan / Billing (`billingKpi.ts`, `billingMatrix.ts`)

### 7.1 Hak tagih per periode

```
deltaRealisasi(periode) = realizationProgress(periode) − realizationProgress(periode sebelumnya)
sudahDitagih(periode)   = Σ billedProgressPct seluruh tagihan kontrak pada periode yang sama (semua status)
sisaSiapTagih           = max(deltaRealisasi − sudahDitagih, 0)
```

Tagihan parsial sah (mis. 4% lalu 2% dari delta 6%). Nominal netto tagihan dihitung dari rumus Cash In yang sama:

```
netto = bruto − potonganDP − retensi
```

`calculateBillingNettoAmount` dan `resolveRealizationDeltaForPeriod` dipakai server dan UI agar angkanya identik.

### 7.2 KPI

`buildBillingKpi` menghasilkan: `unbilledAmount`, `billingRate`, `collectionRate`, `avgDsoDays`, jumlah/nominal jatuh tempo, ringkasan per kontrak, dan matriks 6 baris:

1. `rencanaTagihan`
2. `siapTagih`
3. `diajukan` (memakai `submittedDate`)
4. `cair` (memakai `paidDate`)
5. `unbilledWork` (saldo kumulatif)
6. `outstandingTagihan` (saldo kumulatif)

Baris 1–4 berbasis periode; baris 5–6 berbasis saldo kumulatif. Tidak ada baris saldo kumulatif kas.

### 7.3 Status tagihan

`DRAFT` → `DIAJUKAN` → `LUNAS`. Jatuh tempo = `submittedDate + billingTopDays` (default 30) bila `dueDate` tidak diisi. Tagihan lewat jatuh tempo dan belum lunas ditampilkan `OVERDUE`.

## 8. PO Purchasing (`purchasingPo.ts`)

### 8.1 Baris

```
lineGross = qty × unitPrice
lineTotal = lineGross − discountAmount
```

### 8.2 Header

```
subtotal       = Σ lineTotal
setelah disc1  = subtotal − diskon1(subtotal)
setelah disc2  = setelah disc1 − diskon2(setelah disc1)
setelah disc3  = setelah disc2 − diskon3(setelah disc2)
```

Diskon `PERCENTAGE` dihitung dari nilai berjalan; diskon `AMOUNT` dikurangkan langsung. Lalu pajak:

| `taxMode` | `taxAmount` | `totalAmount` |
| --- | --- | --- |
| `NON_TAX` | 0 | setelah diskon |
| `TAXABLE` | nilai setelah diskon × `taxPercent`/100 | setelah diskon + pajak |
| `INCLUDE_TAX` | nilai setelah diskon × p/(100+p) | nilai setelah diskon (pajak diekstrak) |

`taxPercent` default 11 (pilihan 10/11/12). Peringatan budget:

- `KONTRAK`: `PRICE_OVER_BUDGET` bila harga PO > harga budget.
- `OVERBUDGET`: `QTY_OVERBUDGET` bila qty PO melebihi sisa qty FPB.
- `ADDENDUM`: tanpa peringatan (kerja tambah).

### 8.3 Sisa qty FPB

```
remainingQty = approvedQty − usedQty
qty PO valid bila 0 < qty ≤ remainingQty
```

## 9. Perbandingan Progres (`progressComparison.ts`)

Menggabungkan entri rencana dan realisasi per periode (entri terpisah boleh berasal dari sumber berbeda):

```
deviasi = realisasi − rencana
```

- Nilai kosong dianggap belum ada; bila keduanya kosong, deviasi `null`.
- Rencana/realisasi diformat 2 desimal, deviasi dengan tanda (`+`/`−`) dan 2 desimal.
- Periode tidak valid diabaikan; hasil diurutkan kronologis.

## 10. Penomoran Estimasi (`estimation.ts`)

- `nextBudgetCode`: urutan grup `I.A … I.Z → II.A …`. Grup memakai angka Romawi, huruf A–Z berulang per 26.
- `nextItemNo`: `{kodeBudget}.{urut}` (contoh `I.A.3`), urut maksimal + 1 per kode budget.

## 11. Penomoran Dokumen Operasional (`operational.ts`)

```
FPB     = {urut 4 digit}/{FPB-P|FPB-MB|FPB-NP}/{kode proyek}[/{nama ADMIN khusus FPB-NP}]/ATI-SBY/{MM-yy}
Budget  = {urut}/{FPB-P}/{KT|OVER}/{kode proyek}/ATI-SBY/{MM-yy}
```

- Periode memakai kalender **WIB**: `wibPeriodParts = tanggal + 7 jam, dibaca UTC`.
- Segmen dinormalkan: huruf besar, tanpa aksen, hanya huruf/angka/tanda hubung (`PT. Maju Jaya` → `PT-MAJU-JAYA`); kosong → `TANPA-KODE`.
- Nomor urut berasal dari `OperationalDocumentCounter` dan dibuat dalam transaksi, tidak dapat diubah pengguna.
- Satu seri berjalan untuk semua tipe FPB.

## 12. Budget FPB dan Volume (`fpbBudget.ts`, `budgetFpb.ts`)

```
remainingQty = budgetQty − usedQty        (boleh negatif; tidak dijepit)
overQty      = max(requestedQty − remainingQty, 0)
isOver       = overQty > 0
```

- Kelebihan qty **tidak diblokir**; ditandai (kuning) dan disimpan sebagai snapshot agar approver melihat kondisi saat pengajuan.
- `summarizeQtyByUom`: UOM di-uppercase (kosong → `TANPA-UOM`), qty dijumlah per UOM, baris qty 0 dibuang, diurutkan alfabetis.
- Ringkasan material FPB Budget (`summarizeBudgetFpbMaterials`): grup per `materialMasterId` (atau nama lowercase bila null) + UOM, total qty dijumlah, `fpbCount` = jumlah nomor FPB unik, diurutkan per kode material lalu UOM.

### 12.1 Rantai approval

| Pool FPB | Rantai |
| --- | --- |
| `KONTRAK` (atau null) | Direksi |
| `ADDENDUM` | QS → Direksi |
| `OVERBUDGET` | PIC Proyek → Direksi |
| FPB Material Bantu/Non Project | Direksi |

Hanya tahap aktif (`MENUNGGU`) yang dapat diputuskan. Penolakan membatalkan tahap berikutnya; klarifikasi menahan FPB sampai dijawab.

## 13. Invarian Uang yang Wajib Lulus Test

1. `Σ termin = poValue` (CQ = 0), termasuk setelah pembulatan.
2. `dpAmount + settlementAmount = poValue`.
3. `pbBudgetValue` dihitung sekali per item anggaran.
4. Total header PO = hasil berurutan diskon lalu pajak, bukan diskon dijumlahkan mentah.
5. Saldo portofolio = akumulasi nett bulanan, bukan penjumlahan ulang yang berbeda.
6. Tidak ada agregasi Rupiah memakai `number` JavaScript.

## 14. Peta Engine → Test (Acceptance)

| Engine | Test |
| --- | --- |
| `cashInCalculator` | `cashInCalculator.test.ts` |
| `paymentTerms` | `paymentTerms.test.ts` |
| `poSplitter` | `poSplitter.test.ts` |
| `liquidityEngine` | `liquidityEngine.test.ts` |
| `portfolioCashFlow` | `portfolioCashFlow.test.ts` |
| `cashFlowChart` | `cashFlowChart.test.ts` |
| `billingKpi` / `billingMatrix` | `billingKpi.test.ts`, `billingMatrix.test.ts` |
| `financePo` / `financeBilling` | `financePo.test.ts`, `financeBilling.test.ts` |
| `budgetFpb` / `fpbBudget` | `budgetFpb.test.ts`, `fpbBudget.test.ts` |
| `estimation` | `estimation.test.ts` |
| `operational` | `operational.test.ts` |
| `progressComparison` | `progressComparison.test.ts` |
| `purchasingPo` | `purchasingPo.test.ts` |
| `poTotals` | `poTotals.test.ts` |
| Kemurnian engine | `purity.test.ts` |
