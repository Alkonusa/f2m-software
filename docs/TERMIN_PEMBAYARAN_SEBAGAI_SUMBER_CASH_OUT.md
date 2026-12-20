# Termin Pembayaran sebagai Satu-Satunya Sumber Cash Out

Diperbarui: 2026-12-20

## Ringkasan

Mulai iterasi ini, **Cash Out proyek hanya dibaca dari `PoPaymentTerm`**.
`mosTargetDate` tetap ada dan tampil sebagai **penanda** target material tiba,
tetapi tidak lagi menjadi acuan rumus lead-time mundur (5 milestone) maupun
jadwal pembayaran otomatis.

Cash In tidak berubah: tetap dihitung dari progres kontrak dan addendum
(`MonthlyProgressPlan` / `MonthlyProgressRealization`).

## Keputusan yang Disepakati

1. **Rencana vs realisasi bayar dipisahkan.** PURCHASING mengisi `plannedDate`
   (rencana bayar). KEUANGAN/ADMIN mengelola status termin, `paidDate`,
   dan data giro (realisasi bayar).
2. **Minimal satu termin per PO**, maksimal 20. Label bebas: `DP`,
   `Pelunasan`, `CBD`, `Termin 1`, dst.
3. **`CashOutSchedule` dihapus total** beserta fallback legacy-nya.
4. **MOS tetap penanda.** Kolom milestone PO dan konfigurasi lead-time proyek
   dihapus dari skema.
5. **`dpPercentage` dipertahankan** sebagai shortcut pengisian baris DP.
6. **Pengingat jatuh tempo tetap berjalan** seperti sebelumnya, tetapi sumber
   datanya berpindah ke termin.
7. Database di-reset dan diisi seeder baru.

## Skema (`prisma/schema.prisma`)

Dihapus:

- Model `CashOutSchedule` (tabel `cash_out_schedules`) dan enum `PaymentType`.
- `Project.approvalLeadDays`, `poLeadDays`, `dpLeadDays`, `giroLeadDays`.
- `PurchaseOrderItem.productionLeadDays`, `settlementTermDays`,
  `maxApprovalDate`, `maxPoDate`, `dpDueDate`, `giroDate`, `settlementDueDate`.
- Relasi `PurchaseOrderItem.cashOutSchedules`.

Diubah:

- `Notification.paymentTermId` ditambahkan; `installmentType` menjadi label
  teks. Unique pembayaran: `[userId, paymentTermId, overdueCycle]`.
- `PurchaseOrderItem.mosTargetDate` tetap ada sebagai penanda.

## Engine

- `scheduler.ts` dan `cashOutDistributor.ts` dipensiunkan.
- Helper tanggal murni dipindah ke `src/core/engine/dates.ts`
  (`parseCalendarDate`, `formatIsoDate`).
- `resolvePoCashOutView` hanya menghasilkan baris termin. Termin tanpa tanggal
  efektif dikembalikan dengan periode `null` (unassigned), tidak digeser ke MOS.
- `effectiveCashOutDate` tetap: `BELUM_BAYAR` → `plannedDate`;
  `GIRO_BEREDAR` → `giroDueDate`; `LUNAS` → `paidDate` (giro: `giroDueDate`).

## Server & API

- `procurementService`: tanpa distribution plan, milestone, atau jadwal legacy.
  PO baru otomatis mendapat satu termin `Pelunasan` 100% tanpa tanggal.
  Perubahan nilai PO saat termin ada hanya diizinkan bila seluruh termin
  `BELUM_BAYAR`; nominal termin direkonsiliasi ulang ke nilai PO baru (CQ = 0).
- `regenerateProjectCashOut` dan endpoint regenerasi dihapus.
- `cashFlowService`: matriks Cash Out dari termin; tidak ada lagi fallback
  `CashOutSchedule`.
- `financePoService`: ringkasan dan tabel termin hanya dari `PoPaymentTerm`.
- `reminderService`: memindai termin belum lunas dengan tanggal efektif,
  siklus pengingat 14 hari tetap sama.
- Aksi `set-paid` pada `POST /api/projects/[id]/cashflow` dihapus.

## UI

- Master Proyek: input lead-time dihapus.
- Dialog PO: tanpa kartu milestone, `productionLeadDays`, atau
  `settlementTermDays`; hint MOS menjelaskan bahwa MOS hanya penanda.
- Editor termin: tanpa prefill tanggal dari MOS. "Bagi Rata" hanya membagi
  nominal; tanggal diisi manual oleh Purchasing.
- Tabel pengadaan: kolom milestone dihapus, kolom Target MOS tetap.
- Tab Cash Flow: hanya baris termin; tombol **Tandai Lunas** legacy diganti
  aksi termin (`Bayar Termin`, `Serahkan Giro`, `Cairkan Giro`, `Batalkan`).

## RBAC & Governance

Tidak berubah prinsipnya:

- PURCHASING: menyusun termin, nominal, dan `plannedDate`.
- KEUANGAN: status pembayaran, giro, `paidDate`.
- DIREKSI: read-only.
- Rekonsiliasi CQ = 0, penguncian periode Snapshot, dan `ActivityLog` tetap
  berlaku untuk setiap mutasi.

## Data & Seeder

Database di-reset dengan `npx prisma db push --force-reset`, lalu `npx prisma db seed`.
Seeder baru mengisi 6 PO dengan 15 termin campuran:

- DP, Termin 1, CBD, Pelunasan.
- Status `BELUM_BAYAR`, `GIRO_BEREDAR`, dan `LUNAS`.
- Progres rencana dan realisasi kontrak.

## Verifikasi 2026-12-20

- `npx prisma db push --force-reset` + seeder: sukses, rekonsiliasi CQ = 0.
- `npx tsc --noEmit`: lulus.
- `npx vitest run`: 51 file / 450 test lulus.
- `npx next build`: sukses.

## Catatan Lanjutan

- Pembahasan **pergiroan** (giro beredar, tanggal serah vs tanggal cair)
  sengaja ditunda dan akan dibahas terpisah.
- Field giro yang ada (`giroNumber`, `giroDueDate`, status `GIRO_BEREDAR`)
  tidak diubah pada iterasi ini.
