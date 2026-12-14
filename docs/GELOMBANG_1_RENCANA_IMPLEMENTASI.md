# Rencana Implementasi GELOMBANG 1 — Pure Calculation Engine & Unit Testing

**Proyek:** F2M Schedule MOS & Project Cash Flow Management
**Referensi:** `docs/dokumentasi_blueprint_software_schedule_mos_dan_cash_flow_f2m.md`, `AGENTS.md`
**Cakupan:** Skema database relasional, pure calculation engine (`src/core/engine/`), dan unit test `vitest`.
**Di luar cakupan gelombang ini:** API/Server Actions, RBAC enforcement, UI dashboard, export Excel, snapshot periodik.

---

## 1. Tujuan Gelombang 1

1. Menyediakan **satu sumber kebenaran** untuk seluruh rumus finansial (jadwal MOS, Split PO, Cash Out, Cash In, likuiditas) yang bebas dari framework dan ORM.
2. Menjamin **presisi Rupiah** tanpa selisih pembulatan, termasuk pada nilai miliaran Rupiah.
3. Menjamin **rekonsiliasi zero-tolerance** `SUM(CashOutSchedule.amount) - poValue = 0`.
4. Menyiapkan skema PostgreSQL yang lengkap dan tersinkronisasi sebagai fondasi gelombang berikutnya.

## 2. Prinsip Teknis

| Prinsip | Implementasi |
| --- | --- |
| Uang & persentase presisi | `decimal.js` untuk seluruh operasi; pembulatan `ROUND_HALF_UP` 2 desimal |
| Tanggal | `date-fns` (`parseISO`, `subDays`, `addDays`, `getYear`, `getMonth`, `format`) |
| Periode laporan | Pasangan integer `periodYear` + `periodMonth` (1–12), tanpa string nama bulan |
| Isolasi framework | `src/core/engine/` tidak mengimpor `react`, `next`, `@prisma/client`, atau I/O apa pun |
| Zero double counting | `pbBudgetValue` dihitung satu kali per `MaterialBudgetItem`; PO diagregasi terhadapnya |
| Zero rounding leak | Selisih pembulatan diserap ke termin pelunasan terakhir |
| Test-first untuk rumus | Setiap fungsi murni memiliki unit test skenario normal, batas, dan nilai miliaran |

## 3. Langkah Kerja

### Langkah 1 — Skema Database (`prisma/schema.prisma`)

- [x] Enum: `SystemRole` (ADMIN, DIREKSI, LAPANGAN, PURCHASING, KEUANGAN), `ProjectStatus`, `ContractType`, `PaymentType`, `ActivityAction`.
- [x] Model: `User`, `Project`, `ProjectMember`, `Contract`, `Division`, `MaterialBudgetItem`, `PurchaseOrderItem`, `CashOutSchedule`, `MonthlyProgressPlan`, `PeriodSnapshot`, `ActivityLog`.
- [x] Presisi uang `Decimal(18,2)`, persentase `Decimal(5,2)`, progres `Decimal(7,4)`; tanggal `@db.Date`.
- [x] Constraint anti-duplikasi: 1 progres per kontrak/bulan, 1 jadwal per PO/jenis pembayaran, 1 PB per kode item/proyek.
- [x] `prisma format`, `prisma validate`, `prisma generate`, lalu sinkronisasi ke PostgreSQL (`prisma migrate dev` / `prisma db push`).

### Langkah 2 — Pure Calculation Engine (`src/core/engine/`)

- [x] `decimal.ts` + `period.ts`: helper presisi uang, persentase, dan periode integer.
- [x] `scheduler.ts`: 5 milestone mundur dari `mosTargetDate`; `null` aman tanpa error.
- [x] `poSplitter.ts`: `dpAmount` / `settlementAmount`, agregasi Multi-PO, deteksi konflik PB.
- [x] `cashOutDistributor.ts`: distribusi DP & Pelunasan ke `(periodYear, periodMonth)`, matriks bulanan, penyerapan pembulatan.
- [x] `cashInCalculator.ts`: delta `cumulativeProgress`, potongan DP & Retensi proporsional, DP awal, agregasi kontrak + addendum.
- [x] `liquidityEngine.ts`: matriks Nett Cash Flow, saldo kumulatif, `hasDeficitAlert`, rekonsiliasi `CQ = 0`.
- [x] `index.ts`: barrel export agar lapisan API/UI hanya mengonsumsi API publik.

### Langkah 3 — Unit Test (`src/core/engine/__tests__/`)

- [x] `scheduler.test.ts` — default/custom lead time, lintas tahun, `null`, validasi input.
- [x] `poSplitter.test.ts` — DP 0/20/100%, pembulatan ganjil, Split PO 1 PB → banyak PO, over-budget, konflik PB, miliaran Rupiah.
- [x] `cashOutDistributor.test.ts` — distribusi periode, tanggal turunan, bulan kosong, agregasi, rebalancing pembulatan.
- [x] `cashInCalculator.test.ts` — delta progres, DP awal, addendum, default 20%/5%, validasi, konsistensi total.
- [x] `liquidityEngine.test.ts` — nett, saldo kumulatif, defisit, opening balance, rekonsiliasi batch.
- [x] `purity.test.ts` — memastikan tidak ada impor `react`/`next`/`@prisma/client` di engine.
- [x] Skrip `npm test` (`vitest run`) wajib hijau sebelum gelombang berikutnya.

## 4. Kriteria Penerimaan (Definition of Done)

1. `npx prisma validate` dan `npx prisma migrate status` sukses; tabel tersinkronisasi ke PostgreSQL.
2. `npx tsc --noEmit` lulus tanpa error.
3. `npx vitest run` lulus 100%.
4. Tidak ada operasi aritmetika uang memakai `number` di engine (seluruh nominal adalah `Decimal`).
5. Total terdistribusi setiap PO sama persis dengan `poValue` (`variance = 0`).
6. `pbBudgetValue` pada Split PO hanya dihitung satu kali.

## 5. Risiko & Mitigasi

| Risiko | Mitigasi |
| --- | --- |
| Data lama Excel memiliki `CQ ≠ 0` | Validator rekonsiliasi melaporkan item tidak seimbang, bukan menutupinya |
| Pembulatan DP menghasilkan pecahan Rupiah | DP dibulatkan, pelunasan = `poValue - DP`, selisih diserap termin terakhir |
| Progres kumulatif menurun / >100% | Ditolak dengan `RangeError` sebelum masuk perhitungan |
| Perbedaan zona waktu | Tanggal dinormalisasi ke awal hari; periode dihitung dari komponen tahun/bulan |
| Nama bulan regional | Tidak pernah memakai string bulan; selalu integer 1–12 |

## 6. Status Implementasi (Gelombang 1 Selesai)

### 6.1 Skema & Sinkronisasi PostgreSQL

- Migration: `prisma/migrations/20261214063600_gelombang_1_init/migration.sql`.
- `npx prisma migrate deploy` → **All migrations have been successfully applied**.
- `npx prisma migrate status` → **Database schema is up to date!**
- Tabel terpasang: `users`, `projects`, `project_members`, `contracts`, `monthly_progress_plans`, `divisions`, `material_budget_items`, `purchase_order_items`, `cash_out_schedules`, `period_snapshots`, `activity_logs`.

### 6.2 API Publik Engine

| Modul | Fungsi utama |
| --- | --- |
| `scheduler.ts` | `calculateMilestones`, `formatMilestones`, `parseCalendarDate`, `formatIsoDate` |
| `poSplitter.ts` | `splitPurchaseOrder`, `aggregateBudgetVsPo`, `aggregateSplitPoGroups` |
| `cashOutDistributor.ts` | `distributeCashOut`, `aggregateCashOutByPeriod`, `buildCashOutMatrix`, `rebalanceCashOutRows` |
| `cashInCalculator.ts` | `calculateProgressDeltas`, `calculateContractCashIn`, `calculatePortfolioCashIn`, `toCashInPeriodAmounts` |
| `liquidityEngine.ts` | `calculateLiquidityMatrix`, `reconcileCashOut`, `reconcileCashOutBatch` |
| `decimal.ts` / `period.ts` | Helper presisi & periode integer (internal + reusable) |

### 6.3 Verifikasi

- `npx tsc --noEmit` → **0 error**.
- `npx vitest run` → **6 test file, 76 test lulus** (termasuk presisi miliaran Rupiah, Split PO, dan rekonsiliasi `CQ = 0`).
- `npx eslint src/core/engine` → **0 error / 0 warning**.
- `npx prisma validate` → **schema valid**.
- Uji isolasi otomatis (`purity.test.ts`) memastikan engine tidak mengimpor React/Next/Prisma dan tidak memakai nama bulan.

### 6.4 Catatan untuk Gelombang Berikutnya

1. Service layer wajib memanggil engine ini (bukan menghitung ulang dengan `number`) saat membuat/mengubah PO dan progres.
2. Saat menyimpan PO: hitung milestone + `distributeCashOut`, lalu tulis `CashOutSchedule` dalam satu transaksi; jalankan `reconcileCashOut` sebelum commit.
3. `CashOutSchedule.periodYear/periodMonth` bersifat wajib di database; baris tanpa tanggal MOS harus ditahan di service sampai tanggal tersedia (engine menandainya `null` + `unassignedAmount`).
4. RBAC field-level dan `ActivityLog` belum diimplementasikan pada gelombang ini.

