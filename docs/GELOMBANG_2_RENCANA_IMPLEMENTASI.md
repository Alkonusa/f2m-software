# GELOMBANG 2 — Autentikasi, RBAC, Audit Trail, dan Service Layer

Status: **SELESAI & TERVERIFIKASI** (2026-12-14)

Gelombang 2 berfokus pada **backend**. Tidak ada halaman `/login`, tidak ada `middleware.ts`, dan belum ada Route Handler domain proyek/pengadaan/arus kas — semuanya disiapkan untuk Gelombang 3 (UI).

---

## 1. Peta Berkas yang Ditambahkan

```
src/server/
├── db.ts                      # singleton PrismaClient + withTransaction (isolasi level Serializable opsional)
├── errors.ts                  # AppError + turunan, normalizeError, toErrorResponse
├── serializers.ts             # Decimal/Date -> string aman JSON, sanitasi audit
├── dates.ts                   # konversi @db.Date (UTC midnight) <-> ISO yyyy-MM-dd
├── index.ts                   # barrel server
├── auth/
│   ├── token.ts               # sesi HMAC-SHA256 (Web Crypto), sign/verify murni
│   ├── session.ts             # cookie f2m_session (HttpOnly, SameSite=Lax, 8 jam)
│   ├── password.ts            # bcrypt hash/verify
│   ├── authenticate.ts        # verifikasi kredensial + DUMMY_PASSWORD_HASH (anti timing attack)
│   ├── currentUser.ts         # getCurrentUser/requireUser dari cookie
│   └── index.ts               # login/logout
├── rbac/
│   ├── constants.ts           # matriks ENTITY_FIELDS + ROLE_FIELD_POLICIES + ROLE_ACTION_POLICIES
│   ├── permissions.ts         # assertFieldPermissions, canPerformAction, pickAllowedFields
│   ├── access.ts              # authorizeProjectAccess / authorizeGlobalAccess (403)
│   ├── audit.ts               # logActivity, buildAuditDiff -> ActivityLog
│   └── index.ts
├── validation/                # skema zod seluruh domain
│   ├── common.ts project.ts procurement.ts cashflow.ts index.ts
├── services/
│   ├── projectService.ts      # CRUD proyek, kontrak, lead-time, 5 divisi A–E, member
│   ├── procurementService.ts  # CRUD PB, upsert PO + Split PO, regenerasi jadwal
│   ├── cashFlowService.ts     # matriks arus kas, progres, isPaid, snapshot, portofolio
│   └── index.ts
└── __tests__/                 # permissions, session, errors, serializers (29 test)

src/app/api/auth/
├── login/route.ts             # POST 200 / 401 / 422
├── logout/route.ts            # POST 204
└── me/route.ts                # GET 200 / 401

prisma/seed.ts                 # seeder demo idempoten
scripts/verify-gelombang2.ts   # 17 pemeriksaan data hasil seed
```

---

## 2. Autentikasi

- Sesi = token `base64url(payload).base64url(HMAC-SHA256)` — **tanpa dependensi `jose`**, memakai Web Crypto agar siap dipindahkan ke Edge Middleware.
- Payload: `{ v, sub, role, iat, exp }`; TTL dari `AUTH_SESSION_TTL_HOURS` (default 8). `AUTH_SECRET` **wajib** di produksi (≥16 karakter), fallback hanya untuk development.
- Cookie `f2m_session`: `HttpOnly`, `SameSite=Lax`, `secure` di produksi, `Path=/`.
- Login memakai perbandingan bcrypt terhadap `DUMMY_PASSWORD_HASH` bila email tidak ada, sehingga waktu respons tidak membocorkan keberadaan akun.
- Login **tidak** dicatat ke `ActivityLog` (enum `ActivityAction` hanya `CREATE/UPDATE/DELETE`).

Hasil uji HTTP nyata (build produksi, `next start`):

| Skenario | Hasil |
| --- | --- |
| `POST /api/auth/login` kredensial benar | `200` + `{ user, expiresAt }` |
| `GET /api/auth/me` dengan cookie | `200` + `{ user }` |
| `GET /api/auth/me` tanpa cookie | `401 UNAUTHORIZED` |
| `POST /api/auth/login` password salah | `401` "Email atau password salah." |
| Body JSON tidak valid | `422 VALIDATION_ERROR` |
| `POST /api/auth/logout` | `204` + `Set-Cookie f2m_session=; Expires=1970` |
| `GET /api/auth/me` setelah logout | `401` |

---

## 3. RBAC (ditegakkan di backend, bukan di UI)

`assertFieldPermissions(role, entity, payload, action)` menolak dengan **403** dan melaporkan **seluruh** field pelanggar sekaligus:

```json
{ "error": { "code": "FORBIDDEN", "details": { "fields": [
  { "field": "poValue", "reason": "FIELD_TIDAK_DIIZINKAN" }
] } } }
```

| Role | Cakupan tulis |
| --- | --- |
| `ADMIN` | penuh (kecuali field sistem turunan: milestone, `createdAt`, dll.) |
| `DIREKSI` | **tidak ada** — semua CREATE/UPDATE/DELETE ditolak, termasuk payload kosong |
| `LAPANGAN` | hanya `PurchaseOrderItem.mosTargetDate` (UPDATE; bukan CREATE/DELETE) |
| `PURCHASING` | `MaterialBudgetItem` (termasuk `pbBudgetValue`), `PurchaseOrderItem` (brand, supplier, poNumber, isForecast, dpPercentage, settlement/productionLeadDays, poValue, Split PO) |
| `KEUANGAN` | `MonthlyProgressPlan`, `CashOutSchedule.isPaid`, `PeriodSnapshot` |

Alasan penolakan dibedakan: `FIELD_SISTEM` (kolom turunan engine), `FIELD_TIDAK_DIKENAL`, `FIELD_TIDAK_DIIZINKAN`, `AKSI_TIDAK_DIIZINKAN`.

`authorizeProjectAccess` mengembalikan `effectiveRole` = `projectRole` bila diisi, selain itu role global; pengguna non-ADMIN/DIREKSI yang bukan anggota proyek → **403**.

Audit: setiap mutasi memanggil `logActivity` **di dalam transaksi yang sama** (`userId`, `action`, `entityName`, `entityId`, `oldValue`, `newValue`); password/hash/token disaring oleh `sanitizeAuditValue`.

---

## 4. Service Layer (memakai engine, tanpa duplikasi rumus)

- `projectService`
  - `createProject` membuat proyek + **5 divisi standar A–E** + kontrak + member dalam satu transaksi.
  - `updateLeadTimeConfig` mengembalikan `needsRegeneration: true` (jadwal PO harus diregenerasi).
  - Kontrak `UTAMA` unik per proyek; nama kontrak unik per (proyek, tipe).
- `procurementService`
  - `upsertPurchaseOrderItem`: `calculateMilestones` → `distributeCashOut` → `rebalanceCashOutRows` (selisih pembulatan diserap termin pelunasan) → `reconcileCashOut` (**gagal bila CQ ≠ 0**), lalu tulis milestone + jadwal + audit dalam satu transaksi.
  - `upsertSplitPurchaseOrder`: banyak PO untuk satu `pbBudgetValue` secara atomik; `pbBudgetValue` hanya dihitung **sekali** (zero double-counting) lewat `aggregateBudgetVsPo`.
  - PO `mosTargetDate = null` → jadwal **ditahan** (`heldSchedules`), PO tetap tersimpan.
  - Guard `isPaid`: termin yang sudah diverifikasi tidak boleh berubah nominal → **409 Conflict**; pembatalan verifikasi harus dilakukan lebih dulu.
  - `regenerateProjectCashOut` untuk setelah lead-time berubah.
- `cashFlowService`
  - `computeProjectCashFlow`: `calculatePortfolioCashIn` + `toCashInPeriodAmounts` + `calculateLiquidityMatrix`, dengan **baris batas periode** (0) disuntik di awal & akhir rentang proyek agar matriks utuh walau belum ada data.
  - `saveMonthlyProgressPlans`: validasi monoton via `calculateProgressDeltas` (pelanggaran → 422), periode wajib di dalam rentang cash flow proyek.
  - `setCashOutSchedulePaid`, `createPeriodSnapshot` (payload beku + blok `validation`), `listPeriodSnapshots`, `getPeriodSnapshot`, `getPortfolioSummary` (ADMIN/DIREKSI).
  - Tidak ada tabel cache matriks bulanan; pembekuan hanya lewat `PeriodSnapshot.payloadJson`.

---

## 5. Seeder Demo

`prisma db seed` → `prisma/seed.ts` (idempoten; menjalankan ulang menghasilkan angka identik).

- 5 akun, password sama `f2m12345`:

| Email | Role |
| --- | --- |
| admin@f2m.co.id | ADMIN |
| direksi@f2m.co.id | DIREKSI |
| lapangan@f2m.co.id | LAPANGAN |
| purchasing@f2m.co.id | PURCHASING |
| keuangan@f2m.co.id | KEUANGAN |

Ketiga role operasional otomatis menjadi `ProjectMember` proyek sampel.

- Proyek `F2M-FMR-001` "Fairfield Merauke - Sampel", Jan 2026 – Des 2027, lead-time 20/18/15/2.
- Kontrak UTAMA Rp 68.376.899.600 (DP 20% Apr 2026) + ADDENDUM I Rp 14.600.000.000 (DP 20% Sep 2026), retensi 5%.
- 5 divisi A–E, 5 item PB, 6 PO (termasuk **Split PO** B-01: 750 jt + 450 jt = 1,2 M dan **forecast** C-01, D-01).
- 12 jadwal cash out, 31 baris progres rencana (UTAMA s.d. 100% Sep 2027, ADDENDUM s.d. 100% Nov 2027).
- Seeder memverifikasi `reconcileCashOutBatch` **sebelum commit**; bila ada variance ≠ 0 seluruh transaksi dibatalkan.

Ringkasan hasil seed:

```
Total PB            : Rp 9.250.000.000,00
Total PO            : Rp 8.512.801.010,00
Variance PB - PO    : Rp   737.198.990,00
Total Cash In       : Rp 78.828.054.620,00
Total Cash Out      : Rp  8.512.801.010,00
Saldo kas akhir     : Rp 70.315.253.610,00
Rekonsiliasi CQ     : SEIMBANG (0)
```

---

## 6. Hasil Verifikasi

| Perintah | Hasil |
| --- | --- |
| `npx tsc --noEmit` | 0 error |
| `npx eslint src/server src/app/api prisma scripts` | 0 error, 0 warning |
| `npx vitest run` | **105 test lulus** (10 berkas: engine + server) |
| `npx next build` | sukses; rute `ƒ /api/auth/{login,logout,me}` |
| `npx prisma db seed` (2×) | sukses & idempoten |
| `npm run db:verify` | **17/17 pemeriksaan lulus** |

---

## 7. Catatan untuk Gelombang 3

1. Route Handler domain (`/api/projects/**`, `/api/procurement/**`, `/api/cashflow/**`) cukup memanggil service + `toErrorResponse`; RBAC/audit sudah di lapisan service sehingga tidak boleh diduplikasi di route.
2. `middleware.ts` dapat memverifikasi cookie memakai `src/server/auth/token.ts` (Web Crypto, Edge-safe) — jangan impor `session.ts` (memakai `next/headers`).
3. Halaman `/login` memanggil `POST /api/auth/login`; setelah sukses arahkan ke `/`. Sembunyikan menu berdasarkan role, tetapi guard tetap di backend.
4. Saat UI menyimpan PO, kirim `mosTargetDate` hanya dari role `LAPANGAN`/`ADMIN`; perubahan lead-time harus diikuti panggilan `regenerateProjectCashOut`.
5. Export Excel `.xlsx` (DIREKSI read-only) diambil dari `computeProjectCashFlow` agar angka identik dengan layar.
