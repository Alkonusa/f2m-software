# Rencana Port Modul KBS ke Aplikasi F2M Schedule MOS

Tujuan: mem-port modul KBS (Kas Proyek Mingguan, sumber di `/media/farhan/New Volume/kbs_alkonusa`) ke aplikasi utama (`software-alkonusa`) sebagai modul terintegrasi di route `/finance/kbs`, mematuhi aturan AGENTS (auth reuse, RBAC eksplisit per proyek, error mapping standar, decimal.js, date-fns, UI Bahasa Indonesia).

Instrumen: mode `plan` — bahasa normal, lengkap, dengan trade-off dan edge-case. Tidak ada implementasi pada tahap ini.

## 1. Tahap 0 — Ceklist Sumber KBS

Repo KBS: `/media/farhan/New Volume/kbs_alkonusa`. File sumber yang perlu dipetakan:

| Klas | Sumber KBS | Target setelah port |
|---|---|---|
| Skema | `prisma/schema.prisma` | `prisma/schema.prisma` + migrasi baru `migrations/<n>_add_kbs_module/migration.sql` |
| Engine murni | `src/core/engine/alur-kas/alur-kas.ts` (+ `.test.ts`) | `src/core/engine/kbs/alur-kas.ts` (+ `.test.ts`) |
| Server actions | `src/app/actions.ts` | `src/server/kbs/actions.ts` (dipindah keluar dari route pages) |
| Export CSV | `src/app/api/rekap/export/route.ts`, `buildRekapCsv()` di engine | route export di bawah `/finance/kbs` (contoh: `src/app/finance/kbs/rekap/export/route.ts`) |
| Pages | `src/app/daftar`, `src/app/baru`, `src/app/qs`, `src/app/qs/[id]`, `src/app/daftar/[id]`, `src/app/rekap` | `src/app/finance/kbs/...` (route `/finance/kbs` menggantikan root `/`) |
| Auth KBS (DITUNGGU) | `src/app/login/*`, `src/lib/auth.ts`, `src/lib/auth-cookie.ts`, `src/middleware.ts`, model `CashFlowAccount`, `CashFlowSession`, `CashFlowProject`, `CashFlowProjectMember`, `CashFlowProjectAdmin` | Tidak diport; diganti `getCurrentUser`/`requireAuth` dari `src/server/auth/` |
| Seed KBS | `prisma/seed.ts` (akun superadmin/andi/siti/budi/dewi/agus, password `demo1234`) | Sumber seed di-port; **tidak** dijalankan di DB produksi (lihat §7) |
| Tabel lama | `CashFlowSubmission`, `CashFlowItem`, `CashFlowHistory`, `CashFlowCounter`, `CashFlowActivityLog`, enum `CashFlowStatus/Decision/TransferSource/Role` | Ganti semua jadi `KbsSubmission`, `KbsItem`, `KbsHistory`, `KbsCounter`, `KbsActivityLog`, `KbsStatus`, `KbsDecision`, `KbsTransferSource`, `KbsRole` |

Checklist cek di Tahap 0 (wajib lolos): semua file di atas ada; `promp_kbs.md` dibaca sebagai spesifikasi tambahan; tidak ada KBS source lain yang terlewat.

## 2. Desain Arsitektur & Kontrak Utama

### 2.1 Skema Prisma (Tahap 1)

Satu migrasi baru, misalnya `migrations/<timestamp>_add_kbs_module/migration.sql`. Hanya model KBS ditambah; tidak mengubah model lain. Tidak ada `db push`.

Model & enum baru di `prisma/schema.prisma`:

- Enum `KbsStatus { DRAFT, MENUNGGU_KEUANGAN, DITOLAK_KEUANGAN, DIAJUKAN_QS, TIDAK_DISETUJUI_QS, DISETUJUI_QS, DISETUJUI_DIREKSI }`
- Enum `KbsDecision { DISETUJUI, DITOLAK }`
- Enum `KbsTransferSource { SMEP, BU_LULUK, BU_REGINA, KANTOR }`
- Enum `KbsRole { SUPERADMIN, ADMIN_PROYEK, KEUANGAN, QS, DIREKSI }` — peran internal untuk label/audit; pemberian akses sebenarnya via §2.2, bukan lewat enum ini.
- Model `KbsSubmission`:
  - `id String @id @default(cuid())`
  - `number String? @unique` (format `AKP-xxxxxx`; null untuk draft)
  - `projectId String` dengan relasi ke `Project.id`, `onDelete: Restrict`
  - `version Int @default(0)` — optimistic concurrency
  - `clientRequestId String? @unique` — idempotency
  - `createdById String?`, `createdByName String?` — actor sebagai string biasa, tanpa FK ke `User`; snapshot nama disimpan
  - `date DateTime @db.Date`, `status KbsStatus @default(DRAFT)`, `qsNote String @default("")`
  - relasi: `items KbsItem[]`, `history KbsHistory[]`, `activityLogs KbsActivityLog[]`, `@@index([status])`, `@@index([createdAt])`
- Model `KbsItem`: `id`, `submissionId` (relasi ke `KbsSubmission`, `onDelete: Cascade`), `keterangan String`, `nominal Decimal @db.Decimal(18, 2)`, `keputusan KbsDecision?`, `sumberTransfer KbsTransferSource?`, `urutan Int @default(0)`, indeks `submissionId`.
- Model `KbsHistory`: `id`, `submissionId` (Cascade), `text String`, `at DateTime @default(now())`.
- Model `KbsCounter`: `id Int @id @default(1)`, `seq Int @default(0)` (pembuatan nomor: `INSERT ... ON CONFLICT (id) DO NOTHING` + `UPDATE ... seq = seq + 1 RETURNING`, dalam transaksi yang sama).
- Model `KbsActivityLog`: `id`, `submissionId String?` (nullable, Cascade), `actorId String?`, `actorName String?`, `actorRole String`, `action String`, `detail String @default("")`, `at DateTime @default(now())`.

Tidak ada tabel/model apa pun bernama `CashFlow*`.

### 2.2 RBAC & Akses (kontrak baru, menggantikan aturan KBS lama)

Gunakan auth utama: `getCurrentUser`/`requireAuth` dari `src/server/auth/currentUser.ts` (`AuthUser`: id, username, email, name, role `SystemRole`). Tidak ada login/sesi KBS sendiri.

Fungsi resolusi akses (misal `src/server/kbs/access.ts`):

1. `requireAuth()` — tidak login → 401.
2. Jika `user.role === SystemRole.ADMIN` → kasus superadmin (lihat catatan trade-off §2.4).
3. Selain itu, cari membership di proyek: `db.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } } })`. Jika tidak ada → 403.
4. Jika ada → peran proyek: `projectRole ?? mapping(SystemRole)`; mapping: `PIC_PROYek`/`PM_PROYek` → `ADMIN_PROYEK`, `KEUANGAN` → `KEUANGAN`, `QS` → `QS`, `DIREKSI` → `DIREKSI`. Aturan KBS lama "anggota tanpa slot melihat semua" **dihapus** — anggota tanpa slot hanya boleh aksi pada proyeknya.
5. Jenis aksi dibatasi oleh peran (sesuai matrix §2.3).

Matrix §2.3:

| Role | Kesan KBS | Akses |
|---|---|---|
| `SystemRole.ADMIN` | superadmin KBS | semua proyek (lihat §2.4) |
| `PIC_PROYek` / `PM_PROYek` | `ADMIN_PROYEK` | hanya proyek tempat `ProjectMember` |
| `KEUANGAN`, `QS`, `DIREKSI` | sama nama | hanya proyek tempat `ProjectMember` |

Aksi terkait peran (contoh): buat/salin draft & pengajuan → `ADMIN_PROYEK`; review keuangan (approve/reject baris) → `KEUANGAN`; forward ke QS & keputusan QS → `QS`; Direksi approve → `DIREKSI`; export/rekap → semua peran yang sudah terautorisasi.

### 2.3 Kontrak perilaku KBS (dipertahankan dari dok)

State machine satu pengajuan:

`DRAFT → MENUNGGU_KEUANGAN → (per baris: DISETUJUI | DITOLAK) → DITOLAK_KEUANGAN | ADA_DISETUJUI (forward ke QS) → DIAJUKAN_QS → (per baris QS: DISETUJUI | TIDAK_DISETUJUI_QS) → DISETUJUI_QS → (satu klik) DISETUJUI_DIREKSI (final, hanya muncul di rekap)`.

Aturan wajib:
- Nomor (`AKP-xxxxxx`) di-allocasikan **hanya saat pengajuan** (mode `ajukan`), bukan saat draft.
- Baris `keputusan = DISETUJUI` **wajib** punya `sumberTransfer`; baris DITOLAK tidak wajib.
- Total/subtotal dihitung dari baris `DISETUJUI` saja; baris DITOLAK dikecualikan.
- Semua baris DITOLAK → status `DITOLAK_KEUANGAN`.
- Forward ke QS hanya jika ≥1 baris DISETUJUI.
- QS read-only terhadap baris; keputusan QS mempengaruhi status akhir.
- Direksi approve satu klik dari `DISETUJUI_QS`.
- Rekap/export hanya `DISETUJUI_DIREKSI`.
- Counter nomor bersifat atomik (transaksi + row lock lewat `UPDATE … RETURNING`).

### 2.4 Kontrak idempotency & version

- Setiap create mengirim `clientRequestId` (unik). Jika `clientRequestId` sudah ada → kembalikan submission yang ada (idempotent), jangan buat duplikat. Jangan memaksa client untuk mengirimnya; opsional.
- Setiap server action yang membaca/mutasi submission harus memakai versi: `findUnique` lalu bandingkan `version`; pada update, cek `version === current` sebelum tulis; mismatch → 409 (konflik versi). Semua transaksi harus membaca version di dalam transaksi yang sama (optimistic concurrency).

### 2.5 Error mapping (wajib, via `toErrorResponse`)

| Kondisi | Error | Hasil |
|---|---|---|
| Tidak login | `UnauthorizedError` | 401 |
| Role/akses tidak memenuhi (termasuk non-member) | `ForbiddenError` | 403 |
| Record tidak ditemukan | `notFound()` | 404 |
| Validasi zod gagal | `unprocessable(...)` | 422 |
| Status/state salah (aksi di tahap salah, version mismatch) | `conflict(...)` | 409 |
| Prisma `P2002`/`P2003` | mapping ke 409 | 409 |
| Prisma `P2025` | mapping ke 404 | 404 |

Setiap route/action memakai pola `toErrorResponse(...)`; mutasi transaksional wajib mencatat CREATE/UPDATE/DELETE ke `KbsActivityLog` dalam transaksi yang sama.

### 2.6 Keuangan & tanggal

- Semua nominal/persentase total: `decimal.js` (`Decimal`, operasi decimal.js; tidak pakai `number`/`float`).
- Tanggal: `date-fns` untuk parsing/format; untuk "periode" di laporan gunakan pasangan integer `periodYear` + `periodMonth` (1–12); tidak pernah mencocokkan kolom laporan dengan nama bulan string. KBS punya satu `date` per submission (sesuai spec), jadi tidak ada periode ganda yang diperlukan; jika ada penampilan bulan, gunakan `periodYear`/`periodMonth` dari `date-fns`.

## 3. Tahap 1 — Migrasi Schema

File: `prisma/schema.prisma` (edit model/enum di §2.1) + satu file migrasi, misal `prisma/migrations/20261231000000_add_kbs_module/migration.sql`.

Isi SQL (main schema memakai snake_case default, jadi tabel = model name lower): buat enum + tabel `kbs_submissions`, `kbs_items`, `kbs_histories`, `kbs_counters`, `kbs_activity_logs` sesuai model. Unique constraints: `number` (diisyaratkan unique; untuk nullable bisa partial unique), `clientRequestId`, `@@unique([submissionId, urutan])` untuk item, `@@index` sesuai.

Verifikasi Tahap 1: `npx prisma validate`.

## 4. Tahap 2 — Engine & Server Actions (port dari KBS)

### 4.1 Engine murni

Pindah `src/core/engine/alur-kas/alur-kas.ts` → `src/core/engine/kbs/alur-kas.ts`, rename simbol: `CashFlowStatus`→`KbsStatus`, `CashFlowDecision`→`KbsDecision`, `TransferSource`→`KbsTransferSource`, `CashFlowRole`→`KbsRole`. Fungsi yang wajib dipertahankan: `totalOf`, `approvedItems`, `rejectedItems`, `approvedTotal`, `subtotalsBySource`, `financeOutcome`, `buildRekapCsv`, `formatRupiah`, `formatNomor`, `SOURCE_BY_LABEL`, `LABEL_BY_SOURCE`, skema zod (`newSubmissionSchema`, `financeReviewSchema`). Semua kalkulasi nominal memakai decimal.js; `buildRekapCsv` ikuti aturan dok: BOM UTF-8, delimiter `;`, CRLF, semua nilai dikutip, kolom: nomor, tanggal, proyek, total disetujui, subtotals per sumber transfer (SMEP, BU_LULUK, BU_REGINA, KANTOR), nilai `toFixed(2)`, filename `rekap-kas-disetujui-direksi.csv`. Port juga test `alur-kas.test.ts` → `src/core/engine/kbs/alur-kas.test.ts`.

### 4.2 Server actions

Pindah `src/app/actions.ts` → `src/server/kbs/actions.ts`; hapus semua import KBS-standalone (`@/lib/db`, `@/lib/role`, `requireAccount`, `assertProjectAccess`, error lokal). Ganti dengan:
- `db` Prisma utama (`src/server/db.ts`).
- auth utama (`requireAuth`, `requireRole(...SystemRole)`).
- akses proyek per §2.2 (`src/server/kbs/access.ts`).
- error utama (`toErrorResponse`, `UnauthorizedError`, `ForbiddenError`, `notFound`, `unprocessable`, `conflict`).
- logging ke `KbsActivityLog` (via `tx.kbsActivityLog.create`) dan history ke `KbsHistory`.
- redirect pattern dari KBS actions (ada `isRedirectError` + `fail(err, back)` dengan `?error=...`) dipakai ulang.

Actions yang diport: `createSubmission`, `saveFinanceReview`, `forwardToQs`, `qsDecide`, `approveDireksi`, plus export CSV (dari `src/app/api/rekap/export/route.ts`). Setiap action:
- baca auth + resolusi akses untuk `projectId` dari form (403 kalau tidak punya akses ke proyek itu);
- validasi via zod → 422;
- cek version untuk submission yang diubah (409 bila mismatch);
- idempotency via `clientRequestId` (create: cek dulu, jika ada return existing);
- semua tulis dalam satu transaksi Prisma; allocasi nomor hanya saat `mode === "ajukan"`;
- guard anti klik ganda & `finally` di UI (pola utama).

### 4.3 Access module baru

`src/server/kbs/access.ts`:
- `resolveKbsAccess(user, projectId?)` → `{ superadmin: boolean; role: KbsRole | null }` + cek `hasProjectAccess(user, projectId)`.
- `requireKbsProjectAccess(user, projectId)` → melempar `ForbiddenError` bila akses tidak ada.

Catatan §2.4 (ADMIN SystemRole): untuk ADMIN, akses ke semua proyek diberikan untuk tujuan view/rekap/export per permintaan; untuk mutasi (buat/pengajuan/salin draft) ADMIN tetap harus menjadi `ProjectMember` (kasus superadmin diberi lihat semua proyek untuk daftar/detail/rekap/export, tapi aksi tulis tetap mengikuti keanggotaan di proyek masing-masing). Jika keputusan berubah, ini adalah satu-satunya titik kontrak yang perlu disepakati dengan pemilik.

## 5. Tahap 3 — Routes, UI, Navigasi

Rute baru (mengikuti struktur App Router utama), dengan auth utama via `getCurrentUser` di layout/page dan akses per proyek:

- `/finance/kbs` — halaman daftar KBS (judul "Kas Proyek Mingguan")
- `/finance/kbs/daftar`, `/finance/kbs/daftar/[id]`
- `/finance/kbs/baru`
- `/finance/kbs/qs`, `/finance/kbs/qs/[id]`
- `/finance/kbs/rekap`
- Export CSV: `/finance/kbs/rekap/export` (GET) atau tombol di rekap yang memanggil action; output `rekap-kas-disetujui-direksi.csv` dengan aturan §2.1/§2.3.

Tidak diport: semua route `/master*` (karena KBS tidak punya master proyek/akun sendiri; master proyek berasal dari `Project` utama).

Navigasi: tambah item "Kas Proyek Mingguan" di grup Finance di `src/lib/app-navigation.ts` dan ikuti di `src/components/layout/sidebar.tsx` (ikon yang tersedia, gating per role via `src/lib/roles.ts` constants — ADMIN/PIC/PM/KEUANGAN/QS/DIREKSI sesuai §2.2). UI teks Bahasa Indonesia; component Button default `type="button"`, guard anti klik ganda + `finally`, toast global (`useToast()`) dan `Alert` error di modal; klien pakai `apiRequest()` bila ada pemanggilan API.

## 6. Tahap 4 — Seed

Seed sumber KBS (username `superadmin`, `andi`, `siti`, `budi`, `dewi`, `agus`, password `demo1234`) **dijalankan hanya pada environment pengembangan**; **tidak** disarankan/ditambahkan ke seed produksi (karena KBS kini berbagi `User` utama). Port file seed KBS sebagai referensi; mapping akun: superadmin→ADMIN; andi/siti/budi/dewi/agus→user utama yang sesuai role (PIC/PM/KEUANGAN/QS/DIREKSI). Perlu keputusan: apakah akun KBS demo dimaksudkan menghindari user utama (menciptakan duplicate) atau memakai user utama yang sudah ada.

## 7. Trade-off & Edge-Case

1. **ADMIN SystemRole vs superadmin KBS:** interpretasi yang diminta "view/rekap/export only" berarti ADMIN mendapat visibilitas superadmin untuk semua proyek, sementara aksi tulis tetap mengikuti `ProjectMember` di proyek masing-masing. Trade-off: ADMIN bisa melihat semua data KBS, tetapi tidak bisa membuat/mengubah kecuali menjadi member. Jika pemilik ingin ADMIN penuh (mutasi global), kontrak harus diubah — catat sebagai keputusan kontrak.
2. **Idempotency dengan `clientRequestId`:** `@unique` memastikan satu insert; bila klien mengirim ulang dengan id yang sama, action mengembalikan submission yang sudah ada (idempotent), bukan duplikat. Edge: dua klien berbeda dengan `clientRequestId` sama tapi payload berbeda — aturan yang dipilih: return existing (idempotent), bukan 409; ini harus disepakati.
3. **Version conflict:** 409 untuk update pada submission yang sudah berubah; untuk create idempotency jangan membingungkan (create pakai `clientRequestId`; update pakai version).
4. **Restrict vs Cascade:** FK `KbsSubmission.projectId → Project.id` dengan `onDelete: Restrict` (sesuai permintaan); hapus proyek → KBS submission gagal dihapus (409/P2003 → 409). Item/history/activity log cascade ke submission.
5. **DRAFT vs pengajuan:** nomor hanya untuk mode `ajukan`; dua pengajuan bersamaan harus alokasi nomor atomic di dalam transaksi (counter pattern) agar tidak saling tabrakan.
6. **Keputusan baris:** baris DITOLAK tidak wajib sumberTransfer; total hanya dari `DISETUJUI`. Semua DITOLAK → `DITOLAK_KEUANGAN`; forward ke QS butuh ≥1 DISETUJUI.
7. **Tidak ada tabel CashFlow\*:** setelah port, grep harus bersih: tidak ada referensi `CashFlow` di kode/schema/migrasi baru (kecuali jika memang masih ada di modul lain yang bukan KBS).
8. **Port UI:** page KBS diregunakan dari repo KBS dengan penyesuaian import (auth, akses, komponen utama), teks tetap Bahasa Indonesia; tidak menambah placeholder Excel/PDF/Direksi reject selain yang sudah ada di spec.

## 8. Verifikasi (setelah implementasi)

- `npx tsc --noEmit`
- `npx prisma validate`
- `npx prisma generate`
- `npx vitest run` (atau `npx vitest run src/core/engine/kbs`)
- `npx next build`
- `graphify update .`

## 9. Ringkasan Tahap

0. Ceklist source KBS → peta file.
1. Migrasi schema `add_kbs_module`: model/enum `Kbs*`, FK `Project.id` Restrict, `version`, `clientRequestId`, actor sebagai string + snapshot nama.
2. Port engine murni + server actions ke `src/core/engine/kbs/alur-kas.ts` dan `src/server/kbs/actions.ts`; auth & RBAC via `getCurrentUser`/`requireAuth` + resolusi akses per `ProjectMember`; hapus auth KBS.
3. Routes di `/finance/kbs` (daftar, detail, baru, qs, rekap, export CSV) + sidebar "Kas Proyek Mingguan" → `/finance/kbs`; tidak port `/master*`.
4. Seed KBS hanya di environment pengembangan; verifikasi per §8.
