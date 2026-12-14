# GELOMBANG 3 — Rencana & Catatan Implementasi

Dokumen ini merangkum eksekusi **GELOMBANG 3**: lapisan HTTP (Route Handlers + Edge
Middleware) dan seluruh antarmuka pengguna (login, Portfolio Executive Dashboard,
serta Workspace Detail Proyek 4 tab) di atas backend GELOMBANG 2.

Status akhir: `npx tsc --noEmit` bersih, `npx eslint src` bersih, `npx vitest run`
**105 test lulus**, `npx next build` sukses, dan smoke test HTTP produksi lulus.

---

## 1. Route Handler Domain (tipis)

Semua handler hanya melakukan: `requireAuth` → panggil service → `toErrorResponse`.
Tidak ada duplikasi logika RBAC maupun kalkulasi di layer route.

| Method & Path | Service | Catatan |
| --- | --- | --- |
| `GET /api/projects` | `listProjects` | Daftar proyek sesuai akses pengguna |
| `POST /api/projects` | `createProject` | ADMIN; lima divisi standar dibuat otomatis |
| `GET /api/projects/[id]` | `getProjectDetail` | Kontrak, divisi, anggota, lead-time |
| `PATCH /api/projects/[id]` | `updateProject`, `updateLeadTimeConfig`, `upsertContract`, `regenerateProjectCashOut` | Perubahan lead-time memicu regenerasi milestone & cash out |
| `DELETE /api/projects/[id]` | `deleteProject` | ADMIN |
| `POST /api/projects/[id]/contracts` | `upsertContract` | Tambah/ubah kontrak & addendum |
| `DELETE /api/projects/[id]/contracts/[contractId]` | `deleteContract` | ADMIN |
| `POST /api/projects/[id]/members` | `upsertProjectMember` | ADMIN |
| `DELETE /api/projects/[id]/members/[memberId]` | `removeProjectMember` | ADMIN |
| `GET /api/projects/[id]/procurement` | `listProcurementMatrix` | Matriks PB vs PO (Split PO tanpa double-counting) |
| `POST /api/projects/[id]/procurement` | `createBudgetItem` / `upsertPurchaseOrderItem` | `{ entity: 'budgetItem' \| 'purchaseOrder', payload }` |
| `PATCH /api/projects/[id]/procurement/[poId]` | `upsertPurchaseOrderItem` | Diperluas agar LAPANGAN dapat mengubah `mosTargetDate` (field-level guard menolak field lain) |
| `DELETE /api/projects/[id]/procurement/[poId]` | `deletePurchaseOrderItem` | ADMIN/PURCHASING |
| `POST /api/projects/[id]/procurement/split` | `upsertSplitPurchaseOrder` | Split PO atomik |
| `PATCH /api/projects/[id]/procurement/budget/[budgetItemId]` | `updateBudgetItem` | ADMIN/PURCHASING |
| `DELETE /api/projects/[id]/procurement/budget/[budgetItemId]?cascade=` | `deleteBudgetItem` | |
| `GET /api/projects/[id]/cashflow` | `getProjectCashFlow`, `listPeriodSnapshots` | Matriks + daftar snapshot |
| `POST /api/projects/[id]/cashflow` | `saveMonthlyProgressPlans`, `setCashOutSchedulePaid`, `createPeriodSnapshot` | `action: 'save-progress' \| 'set-paid' \| 'create-snapshot'` |
| `GET /api/projects/[id]/cashflow/snapshots/[snapshotId]` | `getPeriodSnapshot` | Payload beku |
| `GET /api/projects/[id]/activity` | `listProjectActivity` | Audit trail proyek, `limit` default 60 |
| `GET /api/portfolio` | `getPortfolioSummary` | KPI + seri bulanan gabungan |
| `GET /api/users` | `listAssignableUsers` | ADMIN, untuk keanggotaan proyek |

### Perluasan service (tanpa mengubah `schema.prisma`)

- `cashFlowService.ts`
  - `CashFlowContractMonthDTO` + `CashFlowContractDTO.months` dan `dpPaymentPeriod`.
  - `CashFlowItemDTO` (+ `CashFlowItemPeriodDTO`) untuk rincian jadwal per PO.
  - `PortfolioMonthDTO` + `PortfolioSummaryDTO.months`: seri bulanan gabungan
    lintas proyek yang diisi `0` pada periode kosong, dengan nett & saldo
    kumulatif dihitung memakai `Decimal`.
  - `getPortfolioSummary` membatasi proyek non-ADMIN/DIREKSI ke proyek yang
    ditugaskan (RBAC tetap di service).
- `projectService.ts`: `listAssignableUsers` (khusus ADMIN).
- `activityService.ts`: `listProjectActivity` — `ActivityLog` tidak memiliki
  `projectId`, sehingga cakupan proyek dihitung dari himpunan `entityId`
  (Project, Division, Contract, MaterialBudgetItem, PurchaseOrderItem,
  CashOutSchedule, ProjectMember, PeriodSnapshot).
- `upsertPurchaseOrderItem` mengizinkan role `LAPANGAN` masuk ke endpoint, namun
  `assertFieldPermissions` menolak seluruh field selain `mosTargetDate` dengan
  `403 FORBIDDEN`. Hal ini menjaga aturan: LAPANGAN hanya boleh mengubah tanggal
  target MOS.

---

## 2. Edge Middleware

`src/middleware.ts`:

- Hanya mengimpor `SESSION_COOKIE` dan `verifySessionToken` dari
  `src/server/auth/token.ts` (Web Crypto, Edge-safe). **Tidak** mengimpor
  `session.ts` (bergantung pada `next/headers`).
- `/login` dan `/api/auth/*` bersifat publik.
- Tanpa sesi: halaman → `302/307` redirect ke `/login?next=...`; `/api/*` → `401`
  JSON baku.
- Sesi valid yang membuka `/login` → redirect ke `/`.
- `matcher` mengecualikan aset `_next/static`, `_next/image`, dan berkas publik.
- `SESSION_COOKIE` dipindahkan ke `token.ts` dan di-re-export dari `session.ts`
  agar middleware tetap Edge-safe.

> Next.js 16 masih menerima konvensi `middleware` (dengan peringatan deprecation
> untuk `proxy`); build tetap sukses.

---

## 3. Antarmuka Pengguna

### Fondasi

- `src/lib/format.ts` — Rupiah, persen, label periode dari pasangan integer
  `periodYear`/`periodMonth` (bukan pencocokan nama bulan), dan format tanggal
  tanpa pergeseran zona waktu.
- `src/lib/api.ts` — `apiRequest` + normalisasi error `toErrorResponse`.
- `src/lib/roles.ts` — label, warna badge, dan matriks kemampuan role.
- `src/lib/dto.ts` — re-export tipe DTO (type-only) agar komponen klien tidak
  membundel Prisma.
- Komponen UI: `Button`, `Card`, `Badge`, `Field/Input/Select/Textarea`, `Modal`,
  `Alert/EmptyState`, `KpiCard`.
- `globals.css` memakai token Tailwind v4 + mode terang enterprise.

### `/login`

- Form email/password → `POST /api/auth/login`.
- Tombol **Quick Fill** 5 akun demo (admin, direksi, lapangan, purchasing,
  keuangan `@f2m.co.id`, password `f2m12345`) **hanya saat
  `NODE_ENV !== 'production'`**.
- Sesi valid yang membuka `/login` langsung diarahkan ke dashboard.

### `/` — Portfolio Executive Dashboard

- 5 KPI: Total Nilai Kontrak, Total Anggaran PB, Total Komitmen PO, Saldo Kas
  Akhir, dan status rekonsiliasi (`CQ = 0`).
- Peringatan likuiditas bila ada proyek dengan saldo kumulatif negatif.
- Grafik arus kas bulanan gabungan (`recharts` `ComposedChart`: bar Cash In/Cash
  Out + garis saldo kumulatif).
- Tabel daftar proyek (kontrak, PB, PO, Cash In, saldo, badge CQ/defisit) dengan
  tautan ke workspace.
- Modal **Tambah Proyek** (ADMIN) lengkap dengan rentang cash flow, lead-time,
  dan kontrak utama.

### `/projects/[id]` — Workspace 4 Tab

1. **Master Kontrak & Lead-Time** — identitas proyek, rentang periode, 4
   lead-time, tabel kontrak (tambah/ubah/hapus addendum), serta anggota proyek
   (+ role efektif). Hanya ADMIN dapat menyimpan.
2. **Schedule MOS & Pengadaan** — dikelompokkan per Divisi A–E; nilai PB, PO
   terpakai, dan sisa anggaran. Setiap PO menampilkan badge `FORECAST` vs
   `PO RESMI`, merk/supplier, DP & pelunasan, **5 milestone**, target MOS, dan
   status jadwal ditahan. Aksi: tambah/ubah item PB, tambah/ubah PO, **Split PO**
   (multi-baris, validasi sisa pagu), dan pengaturan MOS untuk LAPANGAN.
3. **Matriks Cash Flow & Progres** — matriks bulanan dengan header sticky dan
   kolom komponen sticky, horizontal scroll, baris Cash In per kontrak, Total
   Cash In, Cash Out per item PO, Total Cash Out, Nett, dan Cumulative Balance
   (baris defisit ditandai merah). Dilengkapi:
   - editor **Rencana Progres Kumulatif** per bulan (ADMIN/KEUANGAN) dengan
     `replaceMissing` agar nilai kosong menghapus rencana;
   - rincian Cash In per kontrak (kumulatif, delta, bruto, potongan DP, retensi,
     netto);
   - rincian Cash Out per item PO dengan tombol **Tandai Lunas** (ADMIN/KEUANGAN);
   - indikator `CQ = 0`, progres lengkap, dan defisit pertama.
4. **Tutup Periode & Audit** — form snapshot (ADMIN/KEUANGAN), daftar arsip
   dengan badge validasi, modal payload beku (KPI, validasi, JSON lengkap), dan
   tabel `ActivityLog` dengan nilai sebelum/sesudah.

Tab aktif juga dapat ditentukan lewat deep link `?tab=master|procurement|cashflow|closing`
sehingga setiap tab dapat dirender server-side (memudahkan verifikasi & berbagi tautan).

Kolom editable per role dijaga di UI **dan** di backend:

| Role | Wewenang tulis |
| --- | --- |
| ADMIN | Seluruh modul |
| DIREKSI | Read-only (seluruh proyek) |
| LAPANGAN | Hanya `mosTargetDate` |
| PURCHASING | Item PB, PO (`brand`, `supplierName`, `poNumber`, `isForecast`, `dpPercentage`, `settlementTermDays`, `productionLeadDays`, `poValue`), Split PO |
| KEUANGAN | Progres rencana, `isPaid`, snapshot periode |

> Catatan: `mosTargetDate` sengaja tidak termasuk wewenang PURCHASING; hanya
> LAPANGAN/ADMIN yang dapat mengubahnya (sesuai AGENTS.md dan
> `ROLE_FIELD_POLICIES`).

### Rendering & Cache Components

`next.config.ts` mengaktifkan `cacheComponents`. Halaman `/`, `/login`, dan
`/projects/[id]` membaca sesi (cookie), sehingga ditandai `export const instant =
false;` agar tidak diprerender statis dan tetap dirender per permintaan.

---

## 4. Verifikasi

### Statis

```
npx tsc --noEmit          # 0 error
npx eslint src            # 0 error / 0 warning
npx vitest run            # 10 file, 105 test lulus
npx next build            # sukses (semua route ƒ / dinamis)
```

### Smoke test HTTP (build produksi, `next start -p 3210`)

| Skenario | Hasil |
| --- | --- |
| Tanpa sesi: `/` dan `/projects/*` | `307` → `/login` |
| Tanpa sesi: `/api/portfolio` | `401` JSON |
| Login ADMIN | `200` + cookie `f2m_session` |
| Dashboard `/` | `200`, memuat judul & kode proyek |
| `/api/portfolio` | `200`, 1 proyek, 24 bulan, saldo Rp 70.315.253.610, `CQ = 0` |
| Workspace `/projects/[id]` | `200`, 4 tab tampil |
| `/api/projects/[id]/cashflow` | `200`, 24 bulan, 6 item PO, 2 kontrak, balanced |
| `/api/projects/[id]/procurement` | `200`, 5 item PB, 6 PO |
| `/api/users` (ADMIN) | `200`, 5 pengguna |
| Logout | `204`, lalu `/api/portfolio` → `401` |
| Login + akses proyek DIREKSI/LAPANGAN/PURCHASING/KEUANGAN | `200` |

### Uji mutasi & guard

| Skenario | Hasil |
| --- | --- |
| ADMIN `set-paid` lalu revert | `200` / `200` |
| LAPANGAN ubah `mosTargetDate` | `200` |
| LAPANGAN kirim `poValue` | `403` (`FIELD_TIDAK_DIIZINKAN`) |
| PURCHASING ubah field bisnis PO | `200` |
| PURCHASING ubah `mosTargetDate` | `403` |
| Buat + baca snapshot periode | `201` / `200`, `isBalancedCq = true`, `frozenAt` terisi |
| `npm run db:verify` setelah seed ulang | **17/17 lulus** |

Data hasil smoke test (snapshot & log sementara) dibersihkan dan `prisma db seed`
dijalankan ulang agar dataset demo kembali deterministik (`F2M-FMR-001`,
CQ = 0, saldo akhir Rp 70.315.253.610).

---

## 5. Berkas Utama GELOMBANG 3

```
src/middleware.ts
src/app/login/page.tsx
src/app/page.tsx
src/app/projects/[id]/page.tsx
src/app/api/**/route.ts
src/components/auth/login-form.tsx
src/components/layout/{app-shell,app-header,logout-button}.tsx
src/components/dashboard/{portfolio-dashboard,portfolio-cash-flow-chart,new-project-dialog}.tsx
src/components/projects/project-workspace.tsx
src/components/projects/master-tab.tsx
src/components/projects/procurement-tab.tsx
src/components/projects/cash-flow-tab.tsx
src/components/projects/closing-tab.tsx
src/components/projects/{contract-dialog,member-dialog,budget-item-dialog,purchase-order-dialog,split-po-dialog}.tsx
src/components/ui/{button,card,badge,field,modal,alert,kpi-card}.tsx
src/lib/{api,cn,dto,format,money,roles}.ts
src/server/services/{activityService.ts,cashFlowService.ts,procurementService.ts,projectService.ts}
```

GELOMBANG 3 selesai dan terverifikasi.
