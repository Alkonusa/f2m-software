# AGENTS.md — F2M Schedule MOS & Project Cash Flow Management

## Output Style (Caveman Hybrid)

- **Mode `plan` (diskusi & rencana):** Gunakan bahasa normal, jelas, dan lengkap. Jelaskan _trade-off_ dan _edge-case_. Jangan pakai kompresi caveman.
- **Mode `build` (eksekusi kode & debugging):** Gunakan gaya caveman untuk balasan chat/laporan status:
  - Langsung ke inti: `[file/aksi] -> [hasil]`.
  - Hapus sapaan, basa-basi, dan penutup.
  - Pertahankan kode, path file, command terminal, angka, dan pesan error 100% _verbatim_ (jangan disingkat/diubah).
  - Jangan hapus kata negasi (_tidak, jangan, bukan, hanya_) atau peringatan keamanan.
- **Dokumentasi (`.md`, README, API docs, komentar panjang):** Selalu gunakan bahasa normal yang rapi dan nyaman dibaca manusia. Jangan pernah menerapkan gaya caveman ke dalam isi file dokumentasi.

Anda adalah Senior Full-Stack Engineer & Financial Systems Architect yang sedang membangun aplikasi web enterprise untuk menggantikan sistem manajemen proyek & arus kas berbasis Excel (`Schedule MOS & Cash Flow`) menjadi aplikasi multi-proyek berbasis database relasional yang presisi, cepat, dan aman.

Sebelum menulis kode apa pun, baca dan patuhi seluruh spesifikasi teknis di `docs/DOKUMENTASI_DAN_BLUEPRINT_F2M_MOS_CASHFLOW.md` serta skema di `prisma/schema.prisma`.

---

## 1. Stack Teknologi & Standar Kode

- **Framework:** Next.js (App Router) dengan TypeScript (`strict: true`).
- **Database & ORM:** PostgreSQL + Prisma ORM v6 (`prisma/schema.prisma`).
- **Presisi Keuangan:** WAJIB menggunakan `decimal.js` untuk **semua** kalkulasi nominal uang (Rupiah), persentase (DP, Retensi, Progress), dan rekonsiliasi saldo. **DILARANG KERAS** menggunakan tipe `number` / `float` JavaScript untuk penjumlahan, pengurangan, pembagian termin, atau agregasi laporan keuangan.
- **Manipulasi Tanggal:** WAJIB menggunakan `date-fns` (`subDays`, `addDays`, `getYear`, `getMonth`, `parseISO`, `format`). **DILARANG** melakukan manipulasi string nama bulan (seperti `"JAN"`, `"FEB"`) untuk mencocokkan kolom laporan; gunakan pasangan integer `periodYear` (mis. `2026`) dan `periodMonth` (`1`–`12`).
- **Validasi Input:** Gunakan `zod` untuk memvalidasi semua payload API / Server Actions.
- **Unit Testing:** Gunakan `vitest` untuk menguji seluruh fungsi murni di `src/core/engine/`.

---

## 2. Arsitektur Folder Wajib

Pisahkan logika bisnis inti dari framework UI dan ORM agar mudah diuji secara terisolasi:

- `src/core/engine/` — **Pure Calculation Engine** (TypeScript murni, DILARANG mengimpor `react`, `next`, atau `@prisma/client` di folder ini).
  - `scheduler.ts` — Kalkulasi mundur 5 milestone tanggal dari `mosTargetDate`.
  - `poSplitter.ts` — Pemecahan nominal PO (`dpAmount`, `settlementAmount`) & agregasi Multi-PO / Split PO terhadap satu `pbBudgetValue`.
  - `cashOutDistributor.ts` — Distribusi jadwal pembayaran (`DP` dan `PELUNASAN`) ke matriks `(periodYear, periodMonth)`.
  - `cashInCalculator.ts` — Kalkulasi `Cash In` bulanan dari delta `cumulativeProgress` kontrak utama & addendum dengan pemotongan proporsional DP dan Retensi, ditambah aliran masuk DP awal.
  - `liquidityEngine.ts` — Agregasi `Total Cash In`, `Total Cash Out`, `Nett Cash Flow`, `Cumulative Cash Balance`, flag `hasDeficitAlert`, dan validator rekonsiliasi `CQ = 0`.
- `src/server/` — Layanan backend, koneksi Prisma (`db.ts`), autentikasi, middleware RBAC, audit logger (`ActivityLog`), dan mutasi database transaksional.
- `src/app/` — Halaman dan komponen UI Next.js App Router.

---

## 3. Aturan Bisnis & Rumus Inti (Wajib Dipatuhi)

1. **Multi-Proyek (`1 Master = 1 Proyek`):**
   - Setiap proyek memiliki identitas, nilai kontrak utama & addendum, konfigurasi lead-time, divisi pekerjaan (standar A–E), serta rentang bulan cash flow masing-masing.
   - Halaman utama (`/`) menampilkan **Portfolio Executive Dashboard** (gabungan saldo kas, kontrak, dan status proyek aktif) sekaligus daftar proyek untuk masuk ke detail proyek (`/projects/[id]`).

2. **MOS sebagai Penanda & Cash Out dari Termin Pembayaran:**
   - `mosTargetDate` hanya penanda target material tiba. Tidak ada lagi rumus lead-time mundur (5 milestone) maupun jadwal bayar otomatis dari MOS.
   - Cash Out proyek dibaca dari `PoPaymentTerm` (minimal 1 termin per PO): `plannedDate` = rencana bayar (Purchasing), `paidDate`/`giroDueDate` = realisasi bayar (KEUANGAN).
   - Label termin bebas: DP, Pelunasan, CBD, Termin 1, dst. Nominal seluruh termin wajib sama dengan nilai PO (CQ = 0).

3. **Penanganan Multi-PO / Split PO (Zero Double-Counting):**
   - Satu item anggaran (`MaterialBudgetItem` dengan `pbBudgetValue`) dapat dipecah menjadi 1 atau lebih transaksi `PurchaseOrderItem` (berbeda merk, supplier, termin, atau jadwal MOS).
   - Nilai `pbBudgetValue` hanya dihitung **satu kali** di tingkat `MaterialBudgetItem`. Agregasi PO membandingkan `SUM(poValue)` terhadap `pbBudgetValue` (`variance = pbBudgetValue - SUM(poValue)`).
   - Mendukung status `isForecast = true` (estimasi perencanaan) maupun `isForecast = false` (PO resmi bernomor).

4. **Kalkulasi Cash In Kontrak & Addendum:**
   - Penerimaan termin proyek dihitung dari selisih progres kumulatif bulan berjalan dikurangi bulan sebelumnya (`deltaProgress = currentCumulative - prevCumulative`).
   - Nilai bruto termin dipotong secara proporsional oleh persentase **DP** (default `20%`) dan **Retensi** (default `5%`), ditambah penerimaan DP awal pada bulan pembayaran DP kontrak/addendum.

5. **Rekonsiliasi Zero-Tolerance (`CQ = 0`):**
   - Untuk setiap item PO aktif, `SUM(CashOutSchedule.amount)` HARUS sama persis dengan `PurchaseOrderItem.poValue` (`selisih = 0`). Selisih pembulatan sen/Rupiah wajib diserap ke termin pelunasan terakhir.

---

## 4. Keamanan, RBAC & Audit Trail

1. **8 Role Sistem (`SystemRole`):**
   - `ADMIN`: Akses penuh ke seluruh proyek, konfigurasi kontrak/lead-time, manajemen user, dan semua modul.
   - `DIREKSI`: Akses baca (_Read-Only_) ke seluruh proyek di Portfolio Dashboard, grafik arus kas, dan fitur Export Excel (`.xlsx`). Dilarang memodifikasi data (kecuali prosedur darurat buka kembali periode).
   - `ESTIMATOR`: Mengisi, mengubah, dan menghapus Estimasi Budget (header & item material) pada proyek yang ditugaskan (`ProjectMember`).
   - `QS`: Membaca Estimasi Budget dan memegang tahap approval FPB Addendum (`QS → Direksi`).
   - `PIC_PROYEK`: Tim lapangan (PIC Proyek). Untuk sementara hak aksesnya identik dengan `PM_PROYEK`: hanya mengubah `mosTargetDate` pada item material di proyek yang ditugaskan (`ProjectMember`).
   - `PM_PROYEK`: Tim lapangan (PM Proyek). Untuk sementara identik dengan `PIC_PROYEK`; hak akses masing-masing akan ditetapkan kemudian.
   - `PURCHASING`: Hanya diizinkan mengelola item pengadaan (`brand`, `supplierName`, `poNumber`, `isForecast`, `dpPercentage`, `settlementTermDays`, `productionLeadDays`, `pbBudgetValue`, `poValue`, dan multi-PO) pada proyek yang ditugaskan kepadanya.
   - `KEUANGAN`: Hanya diizinkan mengelola `MonthlyProgressPlan` (Progress Rencana Cash In), verifikasi status pembayaran (`isPaid` pada `CashOutSchedule`), termin PO, tagihan, dan membuat arsip tutup periode (`PeriodSnapshot`) pada proyek yang ditugaskan kepadanya.

2. **Penegakan di Backend (Field-Level Guard):**
   - Validasi hak akses wajib dilakukan di level API / Server Action (bukan hanya menyembunyikan tombol di UI). Tolak modifikasi kolom di luar wewenang role dengan HTTP `403 Forbidden`.
   - Setiap operasi `CREATE`, `UPDATE`, dan `DELETE` pada data proyek, pengadaan, jadwal pembayaran, dan snapshot wajib dicatat ke tabel `ActivityLog` lengkap dengan `userId`, `action`, `entityName`, `entityId`, `oldValue`, dan `newValue`.

---

## 5. Aturan Eksekusi untuk AI Agent

- Jangan mengubah kolom atau relasi di `prisma/schema.prisma` secara sepihak tanpa menjaga kompatibilitas dengan spesifikasi di atas.
- Setiap kali selesai membuat atau mengubah fungsi di `src/core/engine/`, wajib jalankan `npx vitest run` untuk memastikan seluruh unit test lulus sebelum melanjutkan ke tahap berikutnya.
- Gunakan bahasa Indonesia yang baku dan profesional untuk label antarmuka (UI), pesan validasi pengguna, dan nama sheet/kolom laporan Excel.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## 6. Standar UI, Pengujian Komponen & Verifikasi (Diperbarui 2026-12-16)

- **Standar `Button`:** `Button` default `type="button"`; gunakan `type="submit"` hanya pada tombol submit di dalam `<form>`, dan `type="button"` eksplisit pada tombol Batal/Tutup/Salin/aksi non-submit. Saat `loading`, tombol wajib `disabled`, menampilkan spinner, `aria-busy="true"`, menyembunyikan `leadingIcon`, dan mengabaikan klik ganda.
- **Aksi async & umpan balik interaktif (Diperbarui 2026-12-16):** setiap handler wajib memiliki guard anti klik ganda dan melepas state loading di blok `finally`; sukses wajib menampilkan toast sukses spesifik; kegagalan API wajib menampilkan toast error berbahasa Indonesia via `errorMessage(error)` dan, untuk aksi di dalam modal, juga `Alert` error di dalam modal tanpa menutup modal.
- **Toast global:** gunakan `useToast()` dari `@/components/ui/toast` (`ToastProvider` dipasang di `src/app/layout.tsx`). Tone: `success` (hijau, "Berhasil"), `danger` (merah, "Gagal", `role="alert"`), `warning` (kuning, "Perhatian"), `info` (biru, "Informasi"). Auto-dismiss 5–8 detik + tombol **Tutup** manual. Jangan membuat state `notice`/Toast lokal baru.
- **Error API klien:** gunakan `apiRequest()` dari `src/lib/api.ts`; kegagalan jaringan, timeout/abort, respons non-JSON 502/504, dan error 4xx/5xx dinormalisasi menjadi pesan Indonesia yang ramah. `errorMessage()` tidak boleh mengembalikan `undefined`/kode mentah/pesan teknis browser.
- **Error API backend:** setiap route handler wajib memanggil `toErrorResponse(error, { route, method, userId })` (atau handler khusus yang memanggil `logRouteError` dengan konteks sama); dilarang `catch` kosong. Error 5xx dicatat terstruktur via `console.error('[api-error]', ...)`. Struktur respons konsisten `{ error: { code, message, details? } }`; Prisma `P2002 -> 409`, `P2025 -> 404`, `P2003 -> 409`, Zod/TypeError -> `422`, error tak terduga -> `500` dengan pesan generik Indonesia. Rincian audit ada di `docs/AUDIT_ERROR_FEEDBACK.md`.
- **Modal:** effect fokus tidak boleh bergantung pada referensi `onClose` yang tidak stabil (gunakan `onCloseRef`); effect fokus hanya bergantung pada `open`.
- **Field:** `Field` menghubungkan label otomatis ke kontrol langsung (`Input`/`Select`/`Textarea`) melalui `useId`; untuk field dengan beberapa kontrol, berikan `htmlFor`/`id` eksplisit.
- **Tombol Export Excel:** wajib `type="button"`, memakai state loading + guard klik ganda, mengunduh blob via `fetch`, menampilkan toast sukses, dan toast error bila gagal (tanpa mengunci tombol lain).
- **RBAC navigasi:** link **Kelola Anggota** dan **Activity Log** hanya dirender untuk `ADMIN`; role lain tidak melihatnya. Penegakan otorisasi tetap wajib di API/Server Action.
- **Suite pengujian tombol & umpan balik:** lihat `docs/TESTING_BUTTONS_UI.md` dan `docs/AUDIT_ERROR_FEEDBACK.md`. Jalankan `npx vitest run` (semua), `npx vitest run src/components` (komponen jsdom), `npx tsc --noEmit`, dan `npx next build`.
- **Grafik Cash Flow proyek (Ditambahkan 2026-12-16):** gunakan `ProjectCashFlowChartCard` + `buildProjectCashFlowChartData` di `src/components/projects/project-cash-flow-chart.tsx`. Grafik **wajib** diturunkan dari DTO `cashFlow` yang sama dengan matriks (`months`, `items[].periods[].isPaid`, `closedPeriods`, `hasDeficitAlert`) — dilarang menghitung ulang arus kas di klien. Tab Cash Flow menampilkan grafik **Live Workspace** yang dapat disembunyikan (`Sembunyikan/Tampilkan Grafik`, `type="button"`); modal Snapshot menampilkan grafik **Snapshot** dari payload beku. Payload `PeriodSnapshot` baru membekukan `items` dan `closedPeriods`; snapshot lama tetap dirender memakai nilai rencana tanpa mengarang realisasi. Rincian ada di `docs/PROJECT_CASH_FLOW_CHART.md`.
- **Status verifikasi 2026-12-16:** `npx vitest run` 29 file / 278 test lulus; `npx tsc --noEmit` lulus; `npx next build` sukses.
- **Dashboard Portofolio (Diperbarui 2026-12-19):** grid KPI utama tetap 4 kartu (`Total Nilai Kontrak`, `Total Anggaran PB`, `Total Komitmen PO`, `Status Rekonsiliasi`) dengan `xl:grid-cols-4`. **Saldo Kas Akhir** tidak lagi di kartu utama, melainkan di blok **Arus Kas Portofolio** terpisah bersama Cash In dan Cash Out (lihat §17). `closingCashBalance`/`totalCashIn` tetap dipakai tabel daftar proyek dan grafik arus kas portofolio.
- **Status verifikasi 2026-12-19 (terbaru):** `npx tsc --noEmit` lulus; `npx vitest run` 48 file / 437 test lulus; `npx next build` sukses.

### Dokumentasi Wajib (Setelah Selesai Eksekusi)

- Perbarui `AGENTS.md` dan file dokumentasi terkait di folder `docs/` (atau `README.md` jika belum ada) untuk mencatat:
  1. Ringkasan perubahan kode, file yang dimodifikasi/ditambahkan, dan alasan teknisnya.
  2. Aturan terbaru (misalnya aturan RBAC, governance snapshot/tutup periode, standar `Button`, atau cara menjalankan suite unit test `npx vitest run`).
  3. Status verifikasi (`tsc`, `vitest`, dan `next build`) per tanggal pengerjaan.
- Tampilkan ringkasan dokumentasi yang diperbarui di akhir jawaban Anda.

## 7. Pengingat Jatuh Tempo Pembayaran (Ditambahkan 2026-12-16)

- **Tujuan:** notifikasi in-app untuk divisi `KEUANGAN` saat jadwal DP/Pelunasan PO terlambat ≥ 14 hari, berulang setiap 2 minggu; `ADMIN` memantau seluruh notifikasi.
- **Skema:** model `Notification` (`prisma/schema.prisma`) dengan unique `@@unique([userId, purchaseOrderId, installmentType, overdueCycle])` sebagai penjamin anti-duplikasi. Diterapkan via `npx prisma db push` + `npx prisma generate`.
- **Perhitungan (WIB):** `daysOverdue = floor((todayWIB - dueDateWIB) / 86400000)`; `overdueCycle = floor(daysOverdue / 14)` jika `daysOverdue >= 14`, selain itu `0`. Hari 14–27 = siklus 1, 28–41 = siklus 2, dst. Hanya jadwal `isPaid = false` yang dipindai.
- **Penerima:** `ProjectMember` dengan `projectRole = KEUANGAN` atau role global `KEUANGAN`, user aktif. `ADMIN` tidak dibuatkan notifikasi; ia melihat semua lewat mode monitoring.
- **Service:** `src/server/services/reminderService.ts` — `buildOverdueReminderPlan()` (murni, teruji), `dispatchOverduePaymentReminders()` (idempoten, menangani race `P2002`), `listNotifications()`, `markNotificationRead()`, `markAllNotificationsRead()`, `syncRemindersForUser()`, serta `ReminderDeliveryAdapter` untuk Email/WhatsApp di masa depan.
- **Endpoint:** `GET/POST /api/cron/overdue-reminders` (header `x-cron-secret` = `CRON_SECRET`, atau sesi `ADMIN`); `GET /api/notifications`; `PATCH /api/notifications/[id]/read`; `POST /api/notifications/read-all`; `POST /api/notifications/sync` (khusus `KEUANGAN`). Route handler notifikasi wajib memakai `toErrorResponse(error, { route, method, userId })`.
- **Fallback tanpa cron:** `NotificationBell` menjalankan sync maksimal **1x per hari per sesi** (sessionStorage, tanggal WIB) saat `KEUANGAN` membuka aplikasi. Unique constraint tetap menjadi pengaman terakhir.
- **Pengingat tagihan kontrak (H+2):** tagihan yang belum `LUNAS`/belum punya `paidDate` dan sudah lewat jatuh tempo ≥ 2 hari menghasilkan notifikasi `BILLING_DUE` untuk anggota proyek ber-role `PIC_PROYEK`. Dijalankan `dispatchBillingDueReminders()` pada cron yang sama (`/api/cron/overdue-reminders`); unique `[userId, contractBillingId, billingCycle]` menjamin idempoten. Lonceng notifikasi ditampilkan untuk `KEUANGAN`, `ADMIN`, dan `PIC_PROYEK`; ADMIN tetap monitoring read-only.
- **UI:** lonceng di `AppHeader` untuk `KEUANGAN`, `ADMIN`, dan `PIC_PROYEK`; badge `unreadCount`, panel rincian (proyek, PO/termin atau tagihan, jatuh tempo, lama terlambat, nominal), klik item → tandai dibaca + arahkan ke `/projects/[id]` (tagihan ke `?tab=billing`), tombol **Tandai Semua Dibaca**, toast sukses/gagal. `ADMIN` bersifat read-only (tidak mengubah status milik KEUANGAN/PIC).
- **Konfigurasi:** isi `CRON_SECRET` di `.env`/`.env.example`; `docker-compose.yml` meneruskan variabel tersebut ke container `app`. Jadwalkan pukul 08:00 WIB (01:00 UTC) memakai cron Linux/Docker sidecar.
- **Verifikasi 2026-12-16:** `npx tsc --noEmit` lulus; `npx vitest run` 29 file / 278 test lulus; `npx next build` sukses. Rincian: `docs/PAYMENT_REMINDER_NOTIFICATIONS.md`.

## 8. Deployment Docker & Seeder Produksi (Ditambahkan 2026-12-16)

- **Startup container:** `prisma db push --skip-generate` → `node prisma/seed.js` → `exec node server.js`. `db push` dipakai karena `prisma/migrations` belum memuat seluruh model aktual (mis. `notifications`); perintah ini menambah tabel/kolom tanpa menghapus data lama.
- **Versi Prisma:** `prisma` CLI dan `@prisma/client` adalah dependency produksi dari `package-lock.json` yang sama; Dockerfile memakai `./node_modules/.bin/prisma` (bukan `npx` yang bisa mengunduh versi lain).
- **Kompilasi seeder:** stage `builder` menjalankan `esbuild prisma/seed.ts` → `prisma/seed.js` (CJS, bundle engine internal, dependensi runtime eksternal). Hasilnya disalin ke stage `runner`; `tsx` tidak dibutuhkan di produksi. Script lokal: `npm run build:seed`.
- **Mode seeder:** `NODE_ENV=production` hanya `upsert` akun ADMIN awal; mode lain menjalankan seed demo lengkap dan tetap idempoten.
- **Variabel admin:** `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` (wajib, minimal 8 karakter), `ADMIN_RESET_PASSWORD` (`true` untuk menimpa password hash saat startup). Lihat `.env.example` dan `docker-compose.yml`.
- **Docker Hub:** `docker build -t <user>/f2m-mos-cashflow:latest .` lalu `docker push ...`; jalankan via `docker compose up -d`.
- **Verifikasi 2026-12-16:** seed produksi 2× sukses (idempoten); seed demo pada schema sementara sukses (CQ = 0); `docker build` sukses dan smoke test container (`db push` + seed admin + server, `GET /login` → 200) sukses; `npx tsc --noEmit` lulus; `npx vitest run` 29 file / 278 test lulus; `npx next build` sukses. Rincian: `docs/DEPLOYMENT.md`.

## 9. Audit Environment Deployment (Ditambahkan 2026-12-16)

- **Rahasia tidak boleh masuk image:** `.env`, `.env.*` (kecuali `.env.example`), `*.pem/key/p12/pfx/jks`, `id_rsa*`, `.npmrc`, `.netrc`, `secrets/`, dan `credentials*` ada di `.gitignore` dan `.dockerignore`.
- **Satu sumber konfigurasi:** salin `.env.example` → `.env` sebelum `docker compose up`. Service `app` memakai `env_file: .env`; `DATABASE_URL` di-override ke service internal `db:5432` tanpa password hardcoded.
- **Validasi fail-fast compose:** `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `AUTH_SECRET`, dan `ADMIN_PASSWORD` wajib diisi; compose berhenti dengan pesan jelas bila kosong.
- **Password database:** karena dirangkai ke `DATABASE_URL`, gunakan karakter URL-safe atau percent-encoding pada `POSTGRES_PASSWORD`.
- **Tanpa `NEXT_PUBLIC_*`:** tidak ada env yang di-inline ke bundle client; seluruh konfigurasi dibaca server-side saat runtime.
- **Dokumentasi variabel:** seluruh `process.env.*` aplikasi/seeder tercatat di `.env.example` dan tabel audit `docs/DEPLOYMENT.md` (termasuk `ALLOWED_DEV_ORIGINS` dan `DUMP_FILE` khusus dev).
- **Verifikasi 2026-12-16:** `docker compose --env-file .env.example config` valid; `npx tsc --noEmit` lulus; `npx vitest run` 29 file / 278 test lulus; `npx next build` sukses. Rincian: `docs/DEPLOYMENT.md`.

## 10. Mekanisme Progres Kumulatif Sederhana (Ditambahkan 2026-12-16)

- **Alur awal dipulihkan:** progres kontrak diisi langsung sebagai persentase kumulatif 0–100 per bulan pada panel **Rencana Progres Kumulatif**, lalu klik **Simpan Progres** (`action: 'save-progress'` pada `POST /api/projects/[id]/cashflow`). Tidak ada alur approval/rollback atau penguncian progres per bulan (`isApproved`, `approvedAt`, `approvedById`, `approve-progress`, `approveMonthlyProgress`, `ApproveProgressInput`, tombol `Approve`/`Approve Realisasi`, modal konfirmasi approval, dan seri `Realisasi Approved`).
- **Skema:** `MonthlyProgressPlan` kembali bersih tanpa kolom/relasi approval; relasi balik `User.progressApprovals` dihapus. Sinkronisasi lokal: `npx prisma db push --accept-data-loss` (menghapus kolom approval lama) dan `npx prisma generate`.
- **Penguncian Snapshot tetap berlaku:** progres pada bulan yang periodenya sudah ditutup (Snapshot) tetap terkunci (HTTP 409 `CLOSED_PROGRESS_MESSAGE`), termasuk pelunasan PO yang tercatat ke periode aktif.
- **Rincian Cash In per Kontrak:** tabel kembali menampilkan kolom asli (`Periode`, `Kumulatif`, `Delta`, `BRUTO`, `POT. DP`, `RETENSI`, `NETTO`, `CASH IN`) tanpa kolom `Status Realisasi`/aksi approval.
- **Grafik:** `ProjectProgressChartCard` memakai satu seri `Progres Kumulatif (%)` dari `cumulativeProgress` kontrak tertimbang nilai kontrak (`buildProjectProgressChartData` dan `buildSnapshotProgressChartData`); `buildProjectCashFlowChartData`/`buildSnapshotCashFlowChartData` tetap berfungsi seperti sebelumnya.
- **Verifikasi 2026-12-16:** `npx prisma db push --accept-data-loss` + `npx prisma generate` sukses; `npx tsc --noEmit` lulus; `npx vitest run` 29 file / 281 test lulus; `npx next build` sukses. Rincian: `docs/PROJECT_CASH_FLOW_CHART.md`.

## 11. Sidebar Navigasi (F2M & Finance) dan Halaman Semua PO (Ditambahkan 2026-12-17)

- **Sidebar dua grup:** `src/lib/app-navigation.ts` mendefinisikan grup **F2M** (Portfolio Eksekutif, Kelola Anggota, Activity Log) dan **Finance** (Semua PO → `/finance/po`, Semua Tagihan → `/finance/tagihan`). `visibleNavigationFor(role)` menyaring menu per role; `isNavItemActive` menandai menu aktif (`aria-current="page"`).
- **Komponen:** `src/components/layout/sidebar.tsx` ditampilkan oleh `AppShell`. Di desktop dapat diciutkan (tombol `aria-expanded`/`aria-controls`, preferensi di `localStorage` kunci `f2m.sidebar.collapsed`); di mobile menjadi drawer dengan backdrop, tombol X, `Escape`, dan penutupan otomatis saat rute berubah. `AppHeader` kini hanya berisi identitas pengguna dan aksi utilitas (notifikasi, ganti password, logout).
- **RBAC menu:** Kelola Anggota & Activity Log hanya untuk `ADMIN`; Semua PO untuk `ADMIN`, `DIREKSI`, `KEUANGAN`, `PURCHASING`; Semua Tagihan untuk `ADMIN`, `DIREKSI`, `KEUANGAN`, `PIC_PROYEK`. Penyembunyian menu selalu ditegakkan ulang di halaman/API.
- **Halaman `/finance/po`:** read-only lintas proyek dengan 4 KPI (Total Nilai PO Aktif, Total Sudah Dibayar, Sisa Hutang, Tagihan Jatuh Tempo/Overdue), filter proyek/vendor/status/pencarian, tabel (No PO, Proyek, Vendor, Total Nilai, Sudah Dibayar, Sisa, Jatuh Tempo, Status), link ke workspace proyek, dan Export Excel. Sumber data `PurchaseOrderItem` + `CashOutSchedule`; scoping `ProjectMember` untuk role non-global; tanpa perubahan schema.
- **API:** `GET /api/finance/po` (filter `projectId`, `vendor`, `status`, `q`, `page`, `pageSize`) dan `GET /api/finance/po/export`. Keduanya memakai `toErrorResponse(error, { route, method, userId })`.
- **Kalkulasi murni:** `src/core/engine/financePo.ts` (`summarizeFinancePo`, `summarizeFinancePoKpis`, `compareFinancePoRows`) memakai `decimal.js` + `date-fns`; PO forecast dan proyek `ARSIP` dikecualikan dari KPI.
- **URL lama tidak berubah:** `/`, `/projects/[id]`, `/admin/users`, `/admin/activity-logs`, `/login` tetap di alamat aslinya.
- **Verifikasi 2026-12-17:** `npx tsc --noEmit` lulus; `npx vitest run` 33 file / 310 test lulus; `npx next build` sukses. Rincian: `docs/FINANCE_SEMUA_PO.md`.

## 12. Termin Pembayaran Fleksibel PO & Arus Kas Tanggal Efektif (Ditambahkan 2026-12-17)

- **Skema aditif (`prisma/schema.prisma`):** enum `PoPaymentMethod` (`TRANSFER`, `GIRO`, `CASH`), enum `PoPaymentTermStatus` (`BELUM_BAYAR`, `GIRO_BEREDAR`, `LUNAS`), model `PoPaymentTerm` (`po_payment_terms`) dengan FK cascade ke `PurchaseOrderItem`, `percentage Decimal? @db.Decimal(7,4)`, `amount Decimal @db.Decimal(18,2)`, `plannedDate`, `giroNumber`, `giroDueDate`, `paidDate`, `notes`, index `(purchaseOrderItemId, sortOrder)`, `status`, `plannedDate`, `giroDueDate`. Tabel `CashOutSchedule`/`Notification` dan data lama tidak diubah.
- **Fallback legacy:** PO tanpa termin tetap memakai jadwal DP/Pelunasan MOS (`CashOutSchedule`); bila PO punya termin, `CashOutSchedule` diabaikan (tidak dihapus) dalam Cash Flow/rekonsiliasi/Finance agar tidak hitung ganda. `replacePoPaymentTerms` dengan `terms: []` meregenerasi jadwal MOS legacy.
- **Engine murni (`src/core/engine/paymentTerms.ts`):** `resolvePaymentTerms`, `reconcilePaymentTerms` (selisih pembulatan diserap ke termin terakhir, `SUM(amount) === poValue` / `CQ = 0`), `buildReconciledPaymentTerms`, `effectiveCashOutDate` (`BELUM_BAYAR` → `plannedDate`; `LUNAS` + `TRANSFER`/`CASH` → `paidDate`; `GIRO_BEREDAR` → `giroDueDate` bukan tanggal serah; `LUNAS` + `GIRO` → `paidDate` fallback `giroDueDate`), `paymentTermDueDate`, `resolvePoCashOutView`, `aggregatePoCashOutRows`, `summarizePaymentTerms`. `financePo.ts` diperluas dengan giro beredar, `nextDueLabel`, `summarizeFinancePoTermKpis`, `compareFinancePoTermRows`. Semua nominal/persentase memakai `decimal.js`; tanggal `date-fns`; batas server menormalkan `@db.Date` via `formatDatabaseDate`.
- **Layanan:** `paymentTermService.ts` (`mapPaymentTermDto`, `isPaymentTermLocked`, `replacePoPaymentTerms` [ADMIN/PURCHASING], `transitionPaymentTerm` [ADMIN/KEUANGAN; aksi `bayar`/`serahkan-giro`/`cairkan-giro`/`batalkan`], `listPurchaseOrderPaymentTerms`, `buildTermPreview`); `cashFlowService.ts` memakai `resolvePoCashOutView` dan menambah metadata termin di periode; `procurementService.ts` memuat `paymentTerms`/`hasPaymentTerms`, menolak perubahan `poValue` saat termin aktif, dan melewati PO bertermin pada regenerasi jadwal MOS massal; `financePoService.ts` mendukung dataset mode `po`/`termin` dan filter baru. Mutasi tercatat di `ActivityLog`; termin `LUNAS` pada periode Snapshot tertutup terkunci (`409`).
- **Validasi & API:** `replacePoPaymentTermsSchema` (maks. 20 termin; wajib `label` dan salah satu `percentage`/`amount`), `paymentTermActionSchema`, `financePoQuerySchema` (`view`, `method`, `dateFrom`, `dateTo`, dst.). Route baru: `PATCH /api/finance/po/terms/[termId]`, `GET/PUT /api/projects/[id]/procurement/[poId]/terms`; `GET /api/finance/po` & `/export` menerima filter baru. Semua route memakai `toErrorResponse(error, { route, method, userId })`.
- **RBAC:** entity `PoPaymentTerm` di `src/server/rbac/constants.ts`; tulis termin khusus `ADMIN`/`PURCHASING`; transisi status khusus `ADMIN`/`KEUANGAN`; `DIREKSI` read-only; ditegakkan di backend (403). `amount` adalah field sah `PoPaymentTerm`, jadi **bukan** field sistem global; `CashOutSchedule` tetap menolak `amount` karena `ENTITY_FIELDS`-nya hanya `isPaid`.
- **UI `/finance/po`:** toggle **Per PO** / **Per Termin**, 5 KPI (tambah **Giro Beredar**), filter metode & rentang tanggal efektif, tabel termin dengan aksi (dialog `FinancePoActionDialog` dengan toast/Alert/loading guard), Export Excel dua sheet (`Semua PO Lintas Proyek` + `Termin Pembayaran PO`). `page.tsx` meneruskan `userRole`.
- **Editor termin:** `src/components/projects/po-payment-terms-editor.tsx` terintegrasi di `purchase-order-dialog.tsx` (PO tersimpan, `ADMIN`/`PURCHASING`); `procurement-tab.tsx` menampilkan badge jumlah termin; `cash-flow-tab.tsx` merender baris termin dengan tombol aksi pembayaran (dialog bersama `FinancePoActionDialog`, khusus `ADMIN`/`KEUANGAN`, tanpa `set-paid` legacy untuk baris termin). Baris `CashOutSchedule` legacy tetap memakai tombol **Tandai Lunas**.
- **Tindak lanjut diketahui:** pengingat jatuh tempo (`reminderService.ts`) belum mencakup `PoPaymentTerm`; lihat `docs/PO_PAYMENT_TERMS.md`.
- **Verifikasi 2026-12-17:** `npx prisma generate` + `npx prisma db push --skip-generate` sukses; `npx tsc --noEmit` lulus; `npx vitest run` 34 file / 334 test lulus; `npx next build` sukses. Rincian: `docs/PO_PAYMENT_TERMS.md` dan `docs/FINANCE_SEMUA_PO.md`.

## 13. Pemetaan 4 Seri Data Grafik Cash Flow (Ditambahkan 2026-12-18)

- **Engine murni:** `src/core/engine/cashFlowChart.ts` mengekspor `buildCashFlowChartSeries` beserta tipe `CashFlowChartSeriesInput`/`CashFlowChartSeriesPoint`. Modul ini hanya memakai `decimal.js` + helper periode (tanpa React/Next/Prisma/I/O) dan diekspor lewat `src/core/engine/index.ts`.
- **4 seri output per periode bulanan:** `cashInRencana` (Rencana Progres Kumulatif → `CashFlowContractMonthDTO.totalCashIn`), `cashInRealisasi` (Realisasi Progres Kumulatif → `realizedCashIn`), `cashOutRencana` (baris `PoPaymentTerm` belum dibayar pada `plannedDate`/jadwal MOS), dan `cashOutRealisasi` (baris `PoPaymentTerm` `LUNAS` pada `paidDate`, Giro memakai tanggal jatuh tempo/cair).
- **Status pembayaran:** pemetaan grafik hanya membedakan `LUNAS` (realisasi) dan selainnya (rencana). Enum lama di `prisma/schema.prisma` tidak diubah agar non-destruktif, tetapi logika baru tidak menambah/memakai status baru.
- **Per baris termin:** Cash Out dihitung per baris `PoPaymentTerm`, bukan per PO utuh, sehingga DP `LUNAS` dan sisa pelunasan `BELUM_BAYAR` pada PO yang sama masuk seri berbeda.
- **Fallback legacy:** PO tanpa relasi termin tetap dibaca dari `CashOutSchedule` (`isPaid`); snapshot lama tanpa `contracts`/`items` memakai `totalCashIn`/`totalCashOut` beku dengan realisasi `0` (tidak mengarang angka).
- **Tanpa saldo kas akhir:** `ProjectCashFlowChartPoint` tidak lagi memiliki `cumulativeBalance`; garis saldo kumulatif/titik defisit dihapus dari grafik. Flag `isDeficit` (dari `isCumulativeDeficit`) tetap dipakai untuk badge/Alert defisit.
- **Kontrak realisasi Cash In:** `CashFlowContractMonthDTO.realizedCashIn?: string | null` disiapkan di `cashFlowService.ts` (saat ini `null`). Skema belum punya tabel realisasi progres; isi field ini saat sumbernya tersedia agar grafik otomatis menampilkan realisasi tanpa mengubah engine.
- **Helper UI:** `buildProjectCashFlowChartData` dan `buildSnapshotCashFlowChartData` di `src/components/projects/project-cash-flow-chart.tsx` mendelegasikan pemetaan ke engine dan hanya menambahkan label periode.
- **Verifikasi 2026-12-18:** `npx next typegen` sukses; `npx tsc --noEmit` lulus; `npx vitest run` 35 file / 344 test lulus. Rincian: `docs/PROJECT_CASH_FLOW_CHART.md`.

## 14. Realisasi Progres Kumulatif & Cash In Realisasi (Ditambahkan 2026-12-18)

- **Skema additive:** model `MonthlyProgressRealization` (`monthly_progress_realizations`) dengan `contractId`, `periodYear`, `periodMonth`, `cumulativeProgress Decimal @db.Decimal(7,4)`, unique `[contractId, periodYear, periodMonth]`, FK cascade ke `Contract`; relasi balik `Contract.progressRealizations`. Tabel `MonthlyProgressPlan` tidak diubah. Diterapkan via `npx prisma db push` + `npx prisma generate`.
- **Engine (`src/core/engine/cashInCalculator.ts`):** `calculateContractCashInRealization` memakai rumus yang sama dengan rencana (bruto, potongan DP proporsional, retensi, neto) tetapi **tanpa DP awal** agar DP tidak dihitung dua kali. `calculateProgressAmountMonths` menjadi helper bersama; perilaku `calculateContractCashIn` tidak berubah.
- **Cash In Realisasi:** `deltaRealisasi × nilai kontrak`, dikurangi Pot. DP dan Retensi sesuai rumus Cash In yang ada; `Cash In Realisasi = neto progres` per bulan.
- **DTO (`cashFlowService.ts`):** `CashFlowContractMonthDTO.realizationProgress`, `realizedDeltaProgress`, `realizedGrossProgressAmount`, `realizedDpRecoveryAmount`, `realizedRetentionAmount`, `realizedNetProgressAmount`, dan `realizedCashIn` (wajib); `CashFlowContractDTO.totalRealizedGrossProgress`, `totalRealizedDpRecovery`, `totalRealizedRetention`, `totalRealizedNetProgress`, `totalRealizedCashIn`; serta `CashFlowDTO.totals.totalCashInRealized`, `totalCashOutPlanned`, `totalCashOutRealized`. Bulan kontrak adalah gabungan periode rencana dan realisasi.
- **API:** `POST /api/projects/[id]/cashflow` menerima `action: 'save-realization-progress'` dengan payload `SaveProgressPlansInput` yang sama (`plans`, `replaceMissing`). Action `save-progress` tetap untuk rencana.
- **RBAC:** entity `MonthlyProgressRealization`; ADMIN/KEUANGAN boleh CREATE/UPDATE/DELETE, role lain read-only. Governance periode tertutup (Snapshot) dan `ActivityLog` berlaku sama seperti rencana.
- **UI `cash-flow-tab.tsx`:** dua kartu editor berdampingan — **Rencana Progres Kumulatif** (`progress` / `Simpan Progres`) dan **Realisasi Progres Kumulatif** (`realizationProgress` / `Simpan Realisasi`). Tabel **Rincian Cash In per Kontrak** memakai Opsi B: `Periode`, `Rencana %`, `Realisasi %`, `Deviasi` (`realisasi − rencana`), `Uang Rencana` (bruto rencana tanpa potongan), `Uang Realisasi`, `Pot. DP`, `Retensi`, `Netto`, `Cash In` (semuanya realisasi). Kartu tabel memakai `xl:col-span-2` sehingga lebarnya menyamai gabungan dua editor. Ringkasan memakai 4 tile: Cash In/Cash Out Rencana & Realisasi.
- **Saldo Kas Akhir:** tidak ditampilkan pada grafik Cash Flow, ringkasan tab Cash Flow, KPI workspace proyek, dan ringkasan Snapshot; dashboard portofolio dan export Excel tetap di luar cakupan.
- **Grafik:** `cashInRealisasi` berasal dari `realizedCashIn`; `cashOutRencana`/`cashOutRealisasi` tetap per baris termin (`BELUM_BAYAR` vs `LUNAS`).
- **Matriks realisasi sementara (`realization-matrix.tsx`):** kartu `Matriks Cash Flow Bulanan (Realisasi)` di bawah matriks rencana. Matriks rencana diberi badge **Mode: Rencana (Proyeksi)** tanpa perubahan logika. Cash In realisasi = `contracts[].months[].realizedCashIn`; Cash Out realisasi = baris termin `LUNAS` (fallback legacy `isPaid` bila tanpa termin); Nett = Cash In − Cash Out; tanpa baris Saldo Kumulatif. Komponen terpisah agar mudah dihapus.
- **Verifikasi 2026-12-18:** `npx prisma db push` + `npx prisma generate` sukses; `npx next typegen` sukses; `npx tsc --noEmit` lulus; `npx vitest run` 37 file / 358 test lulus; `npx next build` sukses. Rincian: `docs/PROJECT_CASH_FLOW_CHART.md`.

## 15. Tab Penagihan & Cash In (Ditambahkan 2026-12-18)

- **Tab ke-5:** `billing` pada `project-workspace.tsx` (step 5, label **Penagihan & Cash In**); deep-link `?tab=billing` diterima `src/app/projects/[id]/page.tsx`. Empat tab lama tidak diubah.
- **Skema additive:** enum `BillingMethod` (`PROGRES_BULANAN`/`TERMIN_MILESTONE`) dan `ContractBillingStatus` (`DRAFT`/`DIAJUKAN`/`LUNAS`); `Contract.billingMethod` (default `PROGRES_BULANAN`), `Contract.billingTopDays` (default `30`), `Contract.retentionPeriodMonths` (nullable); model `ContractBilling` (`contract_billings`) dengan `invoiceNumber`, `submittedDate`, `dueDate`, `paidDate`, `amountNetto`, `status`, `notes`. Diterapkan via `npx prisma db push` + `npx prisma generate`.
- **Engine murni (`billingKpi.ts` + `billingMatrix.ts`):** `buildBillingKpi` menghasilkan `unbilledAmount`, `billingRate`, `collectionRate`, `avgDsoDays`, overdue count/amount, ringkasan per kontrak, dan matriks 6 baris (`rencanaTagihan`, `siapTagih`, `diajukan`, `cair`, `unbilledWork`, `outstandingTagihan`). Baris 3 memakai `submittedDate`, baris 4 memakai `paidDate`; `billingMatrix` mendukung `submittedPeriod`/`paidPeriod` opsional. Tidak ada baris Saldo Kumulatif.
- **Service/API:** `billingService.ts` (`listContractBillings`, `createContractBilling`, `markContractBillingPaid`, `deleteContractBilling`) + `POST/GET /api/projects/[id]/billings` dengan action `create-billing`, `mark-billing-paid`, `delete-billing`. `dueDate` default `submittedDate + billingTopDays`; mutasi tercatat di `ActivityLog` entity `ContractBilling`; periode Snapshot tertutup ditolak `409`. Tulis `ADMIN`/`KEUANGAN`, hapus `ADMIN`.
- **RBAC:** entity `ContractBilling`; field penagihan kontrak masuk `Contract`. `dueDate` adalah field sah `ContractBilling`, jadi **bukan** field sistem global; `CashOutSchedule` tetap menolak `dueDate` karena `ENTITY_FIELDS`-nya hanya `isPaid`.
- **UI (`billing-tab.tsx` + `billing-dialogs.tsx`):** 4 KPI mini, grafik Recharts 4 seri, matriks bergaya Matriks Cash Flow, daftar tagihan dengan aksi **Ajukan Tagihan**, **Catat Pembayaran**, dan **Hapus** (ADMIN). `contract-dialog.tsx` mendapat input metode penagihan, TOP, dan periode retensi.
- **Form tagihan:** pemilihan Kontrak + Periode menampilkan **delta realisasi periode** (`kumulatif bulan ini − kumulatif sebelumnya`, bukan kumulatif), sudah ditagih, sisa siap tagih (%) & nominalnya. Input `billedProgressPct` default sisa; `amountNetto` dihitung otomatis dari rumus Cash In yang sama. Non-ADMIN ditolak bila melebihi sisa (ADMIN boleh override) di UI dan service.
- **Hak tagih per periode (Diperbarui 2026-12-19):** helper murni `resolveRealizationDeltaForPeriod` (`billingKpi.ts`) dipakai service `create-billing`; UI memakai `CashFlowContractMonthDTO.realizedDeltaProgress`. `alreadyBilledPctPeriod` = SUM `billedProgressPct` seluruh `ContractBilling` pada kontrak+periode yang sama (semua status); sisa = `max(delta − sudah ditagih, 0)` sehingga tagihan parsial (4% lalu 2% dari delta 6%) tetap sah. Tahun `submittedDate` maksimal ±1 tahun dari `periodYear`; `paidDate` tidak boleh sebelum `submittedDate`. Matriks baris 1–4 tetap per periode, baris 5–6 tetap saldo kumulatif.
- **Verifikasi 2026-12-18:** `npx prisma db push` + `npx prisma generate` sukses; `npx tsc --noEmit` lulus; `npx vitest run` 41 file / 382 test lulus; `npx next build` sukses. Rincian: `docs/BILLING_CASH_IN_TAB.md`.
- **Verifikasi 2026-12-19:** `npx tsc --noEmit` lulus; `npx vitest run` 45 file / 427 test lulus; `npx next build` sukses. Rincian: `docs/BILLING_CASH_IN_TAB.md`.

## 16. Termin Pembayaran sebagai Mekanisme Utama & Penghapusan Split PO Hierarkis (Diperbarui 2026-12-19)

- **Split PO hierarkis (Model A) dihapus** karena tidak dibutuhkan: satu PO kadang harus dibayar beberapa kali (mis. DP bulan ini, 40% bulan depan, 40% bulan berikutnya) dan itu adalah peran termin fleksibel (`PoPaymentTerm`), bukan pemecahan entitas PO. Yang dihapus: kolom `parentId`/`splitOrder` + relasi `PoSplitHierarchy` + index `parentId` pada `PurchaseOrderItem`; engine `validatePoSplitAllocation` dan `prorateTermAmounts`; `splitPoChildrenSchema`; service `splitPurchaseOrderChildren`; route `POST /api/projects/[id]/procurement/[poId]/split`; `split-po-dialog.tsx`; tombol/badge/legenda Split PO; `docs/PO_SPLIT_HIERARCHY.md`.
- **Yang tetap:** fungsi `splitPurchaseOrder` (kalkulator nominal DP/Pelunasan) yang dipakai `cashOutDistributor` dan `cashFlowService`, serta endpoint lama `POST /api/projects/[id]/procurement/split` (level item anggaran, 1 PB → banyak PO sejajar, tanpa UI) karena merupakan mekanisme berbeda.
- **Data aman:** kolom `parent_id` tidak ada pada database aktif dan `splitOrder` hanya berisi nilai default `0`, sehingga `npx prisma db push --accept-data-loss` hanya menghapus kolom tanpa kehilangan data split.
- **Hirarki termin di `po-tree.tsx`:** `flattenPoTermRows` meratakan PO menjadi baris PO + baris termin anak saat PO dibuka; `PoTermToggleCell` menampilkan chevron (`aria-expanded`, default terbuka, bisa ditutup per PO). Baris termin menampilkan label, persentase, nominal, rencana bayar, metode, status, nomor/jatuh tempo giro, tanggal bayar, dan catatan. Badge PO tetap `n termin fleksibel`.
- **Editor termin (`po-payment-terms-editor.tsx`):** aktivasi termin mengisi baris DP sebesar `dpPercentage` + sisa, dengan tanggal prefill dari MOS (`dpDueDate` → `settlementDueDate`). Kontrol **Bagi sisa menjadi N termin** (2–10) + tombol **Bagi Rata** membagi sisa merata (pembulatan ke termin terakhir) dan menginterpolasi tanggal per bulan dari MOS. Tanggal tetap dapat diedit manual.
- **Verifikasi 2026-12-19:** `npx prisma generate` + `npx prisma db push --accept-data-loss` sukses; `npx tsc --noEmit` lulus; `npx vitest run` 42 file / 386 test lulus; `npx next build` sukses.

## 17. Arus Kas Portofolio: Cash In, Cash Out & Saldo Kas Akhir (Ditambahkan 2026-12-19)

- **Ringkasan:** Dashboard Portofolio (`/`) menampilkan blok **Arus Kas Portofolio** berisi 3 KPI (**Cash In**, **Cash Out**, **Saldo Kas Akhir**), grafik 4 seri + 2 garis saldo, matriks bulanan dengan baris total, serta kolom **Cash Out** & saldo realisasi pada tabel Daftar Proyek. Saldo Kas Akhir berada di blok ini, bukan di grid 4 KPI utama.
- **Rumus saldo:** `Nett Proyeksi(t) = Cash In Rencana(t) − (Cash Out Rencana(t) + Cash Out Realisasi(t))`; `Nett Realisasi(t) = Cash In Realisasi(t) − Cash Out Realisasi(t)`; masing-masing diakumulasi dari saldo awal `0`. `Saldo Kas Akhir Proyeksi = Σ Cash In Rencana − Σ Cash Out Total`; `Saldo Kas Akhir Realisasi = Σ Cash In Realisasi − Σ Cash Out Realisasi`. Identitas: `Saldo Proyeksi − Saldo Realisasi = sisa piutang − sisa kewajiban`.
- **Engine murni:** `src/core/engine/portfolioCashFlow.ts` mengekspor `buildPortfolioCashFlowMatrix` (gabung periode lintas proyek, isi bulan kosong, saldo proyeksi/realisasi, flag defisit, total). `cashFlowChart.ts` mengekspor `buildCashFlowSeriesAmounts` (agregasi Decimal 4 seri) yang menjadi sumber tunggal grafik proyek dan agregasi portofolio; `buildCashFlowChartSeries` tetap menjadi wrapper `number` untuk Recharts.
- **DTO:** `PortfolioMonthDTO` menambah `cashInRealized`, `cashOutPlanned`, `cashOutRealized`, `nettCashFlowRealized`, `cumulativeCashBalanceRealized`, `isRealizedDeficit`; `PortfolioProjectSummaryDTO` menambah `totalCashInRealized`, `totalCashOutPlanned`, `totalCashOutRealized`, `closingCashBalanceRealized`; `totals` menambah `totalCashInRealized`, `totalCashOutPlanned`, `totalCashOutRealized`, `nettCashFlowRealized`, `closingCashBalanceRealized`, `undatedCashOut`. Field lama tidak berubah makna.
- **Agregasi server:** `getPortfolioSummary` memanggil `computeProjectCashFlow` per proyek lalu `buildCashFlowSeriesAmounts` + `buildPortfolioCashFlowMatrix`; seluruh nominal `Decimal` sampai konversi string DTO. `undatedCashOut` = total termin seluruh proyek (termasuk tanpa tanggal) − total yang masuk kurva, ditampilkan sebagai catatan.
- **UI:** `portfolio-dashboard.tsx` (KPI + tabel), `portfolio-cash-flow-chart.tsx` (4 batang: Cash In/Cash Out rencana & realisasi; 2 garis: saldo proyeksi & realisasi), `portfolio-cash-flow-matrix.tsx` (matriks + total).
- **Batasan:** DP awal realisasi belum punya tabel pembayaran sendiri sehingga saldo realisasi mengikuti neto progres (tanpa DP awal); termin tanpa tanggal tidak masuk kurva; saldo awal proyek masih 0.
- **Verifikasi 2026-12-19:** `npx tsc --noEmit` lulus; `npx vitest run` 48 file / 437 test lulus; `npx next build` sukses. Rincian: `docs/PORTFOLIO_CASH_FLOW.md`.

## 18. Master Data Global: Supplier, Material, Subkon (Ditambahkan 2026-12-19)

- **Lokasi:** grup sidebar baru **Master Data** → `/master` dengan 3 sub-tab (Supplier, Material, Subkon). Berbeda dari tab **Master** di workspace proyek (identitas proyek, kontrak, lead-time, anggota): modul ini global lintas proyek. Menu dan seluruh API hanya untuk `ADMIN`.
- **Skema aditif:** enum `SupplierCategory` (`MATERIAL`/`JASA`/`ALAT`/`LAINNYA`), enum `MaterialCategory` (`UTAMA`/`BANTU`), model `Supplier` (`suppliers`), `MaterialMaster` (`material_masters`), dan `Subcontractor` (`subcontractors`). Tidak ada kolom/tabel lama yang diubah. Diterapkan via `npx prisma db push` + `npx prisma generate`.
- **Material versi umum:** hanya `code`, `name`, `category` (UTAMA/BANTU), `unit`. Tanpa harga/stok/merek/spesifikasi. Aksi material untuk sementara **Ubah** dan **Hapus permanen**; tambahkan `isActive` saat material sudah direferensikan PO/item anggaran.
- **Supplier/Subkon:** tidak dihapus permanen, cukup `isActive = false`. Nama unik; email divalidasi; termin default 0–365 hari.
- **Kode otomatis (Diperbarui 2026-12-20):** `code` supplier/material/subkon dibuat server (`SUP-0001`, `MAT-0001`, `SUB-0001`) dan **tidak ada UI input/ubah kode** di dialog tambah maupun ubah; schema create/update tidak menerima `code`, service selalu memakai `nextCode` saat CREATE dan tidak memetakan `code` saat UPDATE.
- **RBAC:** entity `Supplier`, `MaterialMaster`, `Subcontractor` di `AUDIT_ENTITIES`/`ENTITY_FIELDS`; hanya `ADMIN` memiliki aksi/field (role lain `403`). Ditegakkan di backend via `authorizeGlobalAccess` + `assertFieldPermissions`, bukan hanya sembunyikan menu.
- **Audit:** CREATE/UPDATE/DELETE dicatat ke `ActivityLog` dalam transaksi yang sama (`Supplier`, `MaterialMaster`, `Subcontractor`; label di `ENTITY_LABELS`).
- **Validasi & service:** `src/server/validation/masterData.ts`, `src/server/services/masterDataService.ts` (DTO + list/create/update/delete). Duplikat kode/nama → `409`; data hilang → `404`.
- **API:** `GET/POST /api/master/suppliers`, `PATCH /api/master/suppliers/[id]`, `GET/POST /api/master/materials`, `PATCH/DELETE /api/master/materials/[id]`, `GET/POST /api/master/subcontractors`, `PATCH /api/master/subcontractors/[id]`. Semua memakai `toErrorResponse(error, { route, method, userId })`.
- **UI:** `src/app/master/page.tsx` + `src/components/master/` (KPI mini, sub-tab aksesibel, tabel, dialog supplier/material/subkon, toast sukses, Alert error di modal, loading guard). `README.md` dan `docs/MASTER_DATA.md` memuat rincian.
- **Pagination & performa (Ditambahkan 2026-12-19):** tabel master menampilkan **maksimal 10 baris per halaman**. Halaman `/master` hanya memuat **tab aktif** dan KPI memakai `COUNT`; service memakai `count` + `findMany({ skip, take })` dan menjepit halaman ke rentang valid. Pencarian di-debounce 300 ms dan multi-filter (q + status + kategori) dikerjakan di server; state ada di URL (`?tab=&page=&q=&status=&category=`) sehingga back/tab tetap ringan. Index komposit: `suppliers(isActive, name)`, `subcontractors(isActive, name)`, `material_masters(category, name)`. Hasil ukur 1000 baris: payload supplier 495,2 KB → 4,9 KB dan material 185,4 KB → 1,8 KB per halaman; query 2,75–17,47 ms. Index trigram ditunda sampai hasil ukur menunjukkan perlu.
- **Tindak lanjut:** integrasi supplier ke form PO, prefill material ke item anggaran, dan pemakaian subkon. Iterasi ini sengaja master-only agar `supplierName` teks bebas di PO tetap aman.
- **Seed demo 1000 baris (Ditambahkan 2026-12-20):** `prisma/seed.ts` mengisi supplier/material/subkon hingga **1000 baris per jenis** pada mode demo (bukan produksi) dengan kode berurutan `SUP-####`/`MAT-####`/`SUB-####` dan `createMany({ skipDuplicates: true })` sehingga idempoten. Verifikasi: `npx prisma db seed` 2× sukses (run kedua tidak menambah baris) dan `npx tsc --noEmit` lulus. Rincian: `docs/MASTER_DATA.md`.
- **Verifikasi 2026-12-19:** `npx prisma db push` sukses (index komposit); `npx tsc --noEmit` lulus; `npx vitest run` 51 file / 460 test lulus; `npx next build` sukses. Rincian: `docs/MASTER_DATA.md`.
- **Verifikasi 2026-12-20 (kode otomatis tanpa UI):** `npx tsc --noEmit` lulus; `npx vitest run` 53 file / 480 test lulus; `npx next build` sukses.

## 19. Master Proyek di `/master` & Tab Master Workspace jadi Anggota Saja (Ditambahkan 2026-12-20)

- **Tab baru Master Proyek:** `/master?tab=proyek` menjadi tab pertama dan default Master Data (ADMIN). Isinya tabel daftar proyek (seperti Master Material): pencarian kode/nama/lokasi/owner, filter status `ProjectStatus`, 10 baris/halaman, tombol **Tambah Proyek** di atas tabel, dan tombol **Edit** per baris. Urutan tab: Proyek, Supplier, Material, Subkon. KPI mini menjadi 5 kartu: Proyek, Supplier Aktif, Material, Subkon Aktif, Total Master (proyek + supplier + material + subkon).
- **Data proyek:** `listProjectMasters` di `src/server/services/projectMasterService.ts` (ADMIN, `projectMasterListQuerySchema`, `resolveMasterPage`, `sumMoney` + `decimalToMoneyString`) memakai sumber data yang sama dengan Daftar Proyek Portfolio Dashboard, sehingga proyek baru otomatis muncul di dashboard. Tidak ada perubahan skema maupun endpoint baru.
- **Halaman edit `/master/proyek/[id]`:** ADMIN. Berisi **Identitas Proyek + Lead-Time** (`project-identity-form.tsx`, `PATCH /api/projects/[id]`) dan **Ringkasan Kontrak** (`project-contract-summary.tsx`, `ContractDialog` + `POST/DELETE` kontrak). Komponen diekstrak dari tab Master workspace; `ContractDialog` dipakai ulang.
- **Tambah Proyek pindah:** `new-project-dialog.tsx` dipindah dari `src/components/dashboard/` ke `src/components/master/` dan diberi prop opsional `onCreated`. Dari Master Proyek sukses tambah = tutup dialog + `router.refresh()` + toast (tombol **Simpan Proyek**); tanpa `onCreated` perilaku lama (buka workspace) tetap. Tombol **Tambah Proyek Baru** dihapus dari Portfolio Dashboard; empty state ADMIN menautkan ke `/master?tab=proyek`.
- **Tab Master workspace = Anggota saja:** `master-tab.tsx` hanya berisi tabel Anggota Proyek + `MemberDialog` (+ banner tautan ke Master Proyek untuk ADMIN). Label tab di `project-workspace.tsx` menjadi **Master Anggota** (caption “Anggota & role proyek”); `TAB_HELPERS.master` disesuaikan. Tab lain tidak berubah.
- **Helper & validasi:** `src/lib/master.ts` — `MasterTabKey` mencakup `proyek`, `PROJECT_MASTER_STATUS_FILTERS`, `normalizeMasterStatus(tab, value)`; `src/server/validation/masterData.ts` — `projectMasterListQuerySchema` (`q`, `status` enum `ProjectStatus`, `page`, `pageSize` maks. 10).
- **Verifikasi 2026-12-20:** `npx tsc --noEmit` lulus; `npx vitest run` 52 file / 473 test lulus; `npx next build` sukses. Rincian: `docs/MASTER_DATA.md`.

## 20. Pemilih Supplier pada Dialog PO (Ditambahkan 2026-12-20)

- **Field Supplier PO:** input teks bebas diganti tombol `type="button"` di `purchase-order-dialog.tsx` yang membuka `SupplierPickerModal` (`src/components/projects/supplier-picker-modal.tsx`). Belum ada supplier → label **Tambah**; sudah ada → tampil nama supplier + **Edit** (modal yang sama untuk mengganti/mengosongkan). Nilai tetap disimpan ke `PurchaseOrderItem.supplierName` (tanpa perubahan skema).
- **Modal pemilih:** search bar di atas; daftar muncul hanya setelah mengetik (debounce 300 ms), **maksimal 5 hasil**, hanya supplier aktif, tanpa paginasi. Tiap baris hanya **nama supplier + tombol Tambah** (baris terpilih → "Dipilih" nonaktif). Tidak ada form tambah supplier baru di modal ini; sumber data murni master supplier yang sudah ada (supplier baru dibuat ADMIN lewat `/master?tab=supplier`).
- **API & RBAC:** `GET /api/master/suppliers/options?q=` (maks. 5 `{ id, name }`, `q` kosong → `[]`) untuk **ADMIN** dan **PURCHASING** via `listSupplierOptions` (`masterDataService.ts`). Master supplier penuh tetap ADMIN-only. Validasi: `supplierOptionQuerySchema`, `SUPPLIER_OPTION_LIMIT = 5`.
- **Modal bertumpuk:** `Escape` hanya menutup modal pemilih selama pemilih terbuka; pemilih dirender di luar `<form>` PO. Error memuat daftar tampil sebagai `Alert` di dalam modal.
- **Verifikasi 2026-12-20:** `npx next typegen` + `npx tsc --noEmit` lulus; `npx vitest run` 53 file / 480 test lulus; `npx next build` sukses. Rincian: `docs/MASTER_DATA.md`.

## 21. Cash Out Hanya dari Termin Pembayaran; MOS Hanya Penanda (Ditambahkan 2026-12-20)

- **Ringkasan:** bagian ini menggantikan aturan lama yang menyebut `CashOutSchedule`, jadwal DP/Pelunasan otomatis dari MOS, atau 5 milestone backward scheduling. `mosTargetDate` tetap disimpan dan tampil sebagai penanda target material, tetapi tidak lagi menggerakkan tanggal bayar.
- **Satu sumber Cash Out:** `PoPaymentTerm` (minimal 1 termin per PO, maksimal 20). `plannedDate` diisi PURCHASING sebagai rencana bayar; status (`BELUM_BAYAR`/`GIRO_BEREDAR`/`LUNAS`), `paidDate`, dan data giro dikelola KEUANGAN/ADMIN. Label bebas: DP, Pelunasan, CBD, Termin 1, dst.
- **Skema:** model `CashOutSchedule` dan enum `PaymentType` dihapus; field lead-time proyek (`approvalLeadDays`, `poLeadDays`, `dpLeadDays`, `giroLeadDays`), `productionLeadDays`, `settlementTermDays`, serta 5 kolom milestone PO dihapus. `dpPercentage` tetap sebagai shortcut pengisian termin DP. `Notification` kini memakai `paymentTermId` dengan unique `[userId, paymentTermId, overdueCycle]`; `installmentType` menjadi label teks.
- **Engine:** `scheduler.ts` dan `cashOutDistributor.ts` dipensiunkan; helper tanggal murni dipindah ke `src/core/engine/dates.ts`. `resolvePoCashOutView` hanya membaca termin; termin tanpa tanggal masuk kategori _unassigned_ (tidak digeser ke MOS). `paymentTerms.ts` tetap memakai `decimal.js` dan `date-fns`.
- **Server:** `procurementService` tidak lagi membangun distribution plan, milestone, atau jadwal legacy; PO baru otomatis mendapat satu termin 100% tanpa tanggal. `regenerateProjectCashOut` dihapus. Perubahan nilai PO saat termin ada hanya diizinkan bila seluruh termin belum diproses; nominal termin direkonsiliasi ulang (CQ = 0). `cashFlowService`, `financePoService`, dan `reminderService` membaca termin; pengingat jatuh tempo tetap berjalan dengan siklus 14 hari.
- **API & UI:** aksi `set-paid` pada `POST /api/projects/[id]/cashflow` dihapus (pembayaran termin memakai alur `PoPaymentTerm`). Master Proyek tidak lagi menampilkan input lead-time; dialog PO tidak menampilkan milestone, `productionLeadDays`, atau `settlementTermDays`; editor termin tidak lagi mem-prefill tanggal dari MOS.
- **RBAC & governance:** otorisasi tetap ditegakkan backend (`PURCHASING`: susun termin + `plannedDate`; `KEUANGAN`: status pembayaran/giro; `DIREKSI`: read-only). Rekonsiliasi CQ = 0, penguncian periode Snapshot, dan `ActivityLog` tetap berlaku.
- **Data & seeder:** database di-reset (`npx prisma db push --force-reset`) dan seeder baru mengisi PO dengan termin campuran (DP, Termin 1, CBD, Pelunasan; status belum bayar, giro beredar, lunas) serta progres rencana/realisasi.
- **Verifikasi 2026-12-20:** `npx prisma db push --force-reset` + seeder sukses (rekonsiliasi CQ = 0); `npx tsc --noEmit` lulus; `npx vitest run` 51 file / 450 test lulus; `npx next build` sukses. Rincian: `docs/TERMIN_PEMBAYARAN_SEBAGAI_SUMBER_CASH_OUT.md`.

## 22. Konsistensi Aksi Termin dengan Metode Pembayaran (Ditambahkan 2026-12-20)

- **Masalah:** `availableTermActions()` (`src/components/finance/finance-po-action-dialog.tsx`) hanya melihat status, sehingga termin ber-metode TRANSFER/CASH tetap menampilkan tombol **Serahkan Giro** pada rincian Cash Out per PO (tab Cash Flow) dan halaman Semua PO.
- **Aturan baru:** aksi ditentukan oleh status + metode: `BELUM_BAYAR` + `GIRO` → hanya **Serahkan Giro**; `BELUM_BAYAR` + `TRANSFER`/`CASH`/null → hanya **Bayar Termin**; `GIRO_BEREDAR` → **Cairkan Giro** + **Batalkan Status Pembayaran**; `LUNAS` → **Batalkan Status Pembayaran**. Aksi `bayar` mengubah metode termin menjadi TRANSFER/CASH di server, sehingga tidak ditawarkan pada termin giro.
- **Dampak:** helper bersama dipakai `cash-flow-tab.tsx` dan `finance-po-view.tsx`; tidak ada perubahan API, skema, maupun service. Bila giro batal: **Batalkan** → ubah metode di editor termin (`ADMIN`/`PURCHASING`) → **Bayar Termin**.
- **Tes diperbarui:** `src/components/finance/__tests__/finance-po-action-dialog.test.ts` (status × metode), `finance-po-view.test.tsx` (TRANSFER tanpa Serahkan Giro, GIRO tanpa Bayar), `finance-closing-buttons.test.tsx` (tombol tab Cash Flow).
- **Verifikasi 2026-12-20:** `npx tsc --noEmit` lulus; `npx vitest run` 51 file / 455 test lulus; `npx next build` sukses. Rincian: `docs/PO_PAYMENT_TERMS.md`.

## 23. Baris Ringkasan Matriks Cash Flow Dipin Saat Scroll (Ditambahkan 2026-12-20)

- **Tujuan:** Di Matriks Cash Flow Bulanan (tab Cash Flow), baris **Total Cash Out**, **Nett Cash Flow**, dan **Cumulative Cash Balance** tetap terlihat menempel di bawah area gulir (`matrix-scroll max-h-[660px]`) saat baris PO digulir; baris lain tetap bergulir normal.
- **Implementasi:** `cash-flow-tab.tsx` menandai 3 baris dengan `matrix-summary-row` + modifier `--cashout`/`--nett`/`--balance`, dan setiap selnya `matrix-summary-cell` dengan latar solid. `globals.css` memakai `position: sticky` per sel dengan offset bawah bertingkat dari `--matrix-summary-row-height` (2,5rem): balance `0`, nett `1×`, cashout `2×`; kolom komponen (`.sticky-col`) diberi `z-index` lebih tinggi (25) agar tetap di atas saat digeser horizontal.
- **Nilai tetap dihitung ulang:** pinning hanya visual; Nett (`Cash In − Cash Out`) dan Cumulative (akumulasi Nett) tetap berubah saat jadwal termin PO berubah.
- **Tes:** `finance-closing-buttons.test.tsx` menambah 1 test yang memastikan tiga baris ringkasan memakai class/modifier sticky.
- **Verifikasi 2026-12-20:** `npx tsc --noEmit` lulus; `npx vitest run` 51 file / 456 test lulus; `npx next build` sukses.

## 24. Modul Estimasi Budget Proyek (Ditambahkan 2026-12-20)

- **Ringkasan:** modul mandiri **Estimasi** di sidebar (setara Finance dan Master Data) dengan halaman `/estimasi/budget` dan workspace Master-Detail `/estimasi/budget/[idproject]`. Belum terhubung ke PO, termin, maupun Cash Flow F2M; hanya memakai identitas `Project` dan **Master Material**.
- **Skema aditif:** `EstimationBudgetHeader` (`estimation_budget_headers`, unique `[projectId, kodeBudget]`) dan `EstimationBudgetItem` (`estimation_budget_items`, unique `[headerId, no]`, `qty Decimal(18,4)`, `hargaSatuan Decimal(18,2)`). `projectId` FK ke `Project` hanya untuk scoping; `materialMasterId` FK opsional ke `MaterialMaster` (`SetNull`) dengan snapshot `materialName`. Tidak ada kolom `lineTotal`; total selalu dihitung `decimal.js`.
- **Kode budget otomatis:** `I.A → I.B → … → I.Z → II.A` via `nextBudgetCode()` (`src/core/engine/estimation.ts`). Header hanya bisa **tambah/hapus**, tidak bisa diedit; hapus = konfirmasi + cascade item. Nomor item (`I.A.1`) dibuat server via `nextItemNo()`.
- **Material:** satu-satunya sumber adalah Master Material. Modal **Tambah Item** menampilkan pencarian + **maksimal 15 material** dengan checkbox; material terpilih menjadi baris dengan UOM dari master, sedangkan QTY, deskripsi tarikan, spesifikasi, dan harga satuan diisi estimator. Tidak ada input material manual.
- **API:** `GET/PUT /api/estimation/budget/[projectId]`, `POST /api/estimation/budget/[projectId]/headers`, `PUT/DELETE /api/estimation/budget/[projectId]/headers/[headerId]`, dan `GET /api/master/materials/options?q=`. Semua memakai `toErrorResponse(error, { route, method, userId })`; server menghitung ulang total dan membuat `no`.
- **Simpan:** **Simpan Pekerjaan** per Kode Budget aktif dan **Simpan Semua** seluruh proyek (satu transaksi). **Cancel** mengembalikan draft ke snapshot terakhir. Batas 500 item/pekerjaan dan 50 header/proyek.
- **RBAC & audit:** `ESTIMATION_ROLES = ['ADMIN', 'ESTIMATOR', 'QS']`; `ESTIMATOR` mengisi budget, `QS` hanya membaca, `ADMIN` penuh. Entity estimasi terdaftar di `AUDIT_ENTITIES`/`ENTITY_FIELDS`; CREATE/UPDATE/DELETE dicatat ke `ActivityLog` dalam transaksi yang sama dan tampil di halaman superadmin.
- **UI:** judul "Divisi Estimasi - Breakdown Material & Tarikan", Total Estimasi Keseluruhan, tabel HEADER `max-h-[200px]` + baris terpilih ter-highlight + auto-select baris pertama, tabel CONTENT `max-h-[360px]` dengan `thead` sticky, 8 kolom (No, Material/Spesifikasi, Tarikan, QTY, UOM, Harga Satuan, Total Harga readonly, Hapus), footer total aktif, serta tombol aksi bawah. Nominal diformat `id-ID`.
- **Verifikasi 2026-12-20:** `npx prisma db push` + `npx prisma generate` sukses; `npx tsc --noEmit` lulus; `npx vitest run` 54 file test lulus; `npx next build` sukses. Rincian: `docs/ESTIMASI_BUDGET.md`.

## 25. Operasional Kantor: Form Permintaan Barang (Ditambahkan 2026-12-20)

- **Ringkasan:** modul Operasional Kantor tahap pertama hanya FPB; PO dan Tanda Terima Material ditunda agar alur tidak bercampur. FPB punya 3 tipe: Material Utama (`FPB-P`, dari Estimation Budget proyek, dengan validasi sisa budget), Material Bantu (`FPB-MB`, dari Master Material kategori `BANTU`, tanpa budgeting), dan Non Project (`FPB-NP`, dari seluruh Master Material tanpa filter kategori; proyek wajib untuk atribusi).
- **Skema aditif:** `MaterialRequest`, `MaterialRequestItem`, `OperationalDocumentCounter`, enum `MaterialRequestType`, `MaterialRequestStatus`. Tidak ada tabel PO/TTM yang dibuat sekarang.
- **Nomor FPB:** `{urut 4 digit}/{FPB-P|FPB-MB|FPB-NP}/{kode proyek}[/{nama ADMIN}]/ATI-SBY/{MM-yy}` (segmen nama ADMIN hanya untuk FPB-NP), satu seri berjalan lintas tipe, periode WIB, dibuat server dan terkunci. Engine murni `src/core/engine/operational.ts`.
- **Alur status:** `DRAFT → DIAJUKAN → DISETUJUI/DITOLAK`; `DIBATALKAN` dari DRAFT/DIAJUKAN/DISETUJUI. Approval penuh atau tolak (tanpa qty parsial). `DIPROSES_PO`/`SELESAI` menunggu modul PO.
- **Validasi budget:** FPB-P dibatasi `qty budget − Σ FPB aktif`; baris budget dikunci `FOR UPDATE` saat submit/approve. Snapshot nama/UOM diambil server dari sumber.
- **RBAC:** menu & baca untuk ADMIN/DIREKSI; buat/ubah/hapus/ajukan/batalkan hanya ADMIN; setujui/tolak ADMIN+DIREKSI. Entity `MaterialRequest`/`MaterialRequestItem` terdaftar di `AUDIT_ENTITIES`/`ENTITY_FIELDS`, dan setiap mutasi tercatat di `ActivityLog`.
- **API:** `GET/POST /api/operasional/fpb`, `GET/PATCH/DELETE /api/operasional/fpb/[id]`, `POST /api/operasional/fpb/[id]/action`, `GET /api/operasional/fpb/source/estimation`, `GET /api/operasional/fpb/source/materials?scope=BANTU|ALL`. Semua memakai `toErrorResponse`.
- **UI:** sidebar grup Operasional → `/operasional/fpb`; daftar dengan KPI/filter/pagination 10 baris, kolom **Catatan**, dialog buat/ubah dengan pemilih sumber, dan dialog detail untuk aksi workflow.
- **Pencarian:** `q` mencakup nomor FPB, catatan, kode/nama proyek, pemohon, dan nama material. `normalizeMaterialRequestSearch` mengubah pola manual seperti `*pipa*` menjadi pencarian contains `pipa`.
- **Verifikasi 2026-12-20:** `npx prisma generate` + `npx prisma db push` sukses; `npx tsc --noEmit` lulus; `npx vitest run` 58 file / 517 test lulus; `npx next build` sukses. Rincian: `docs/OPERASIONAL_KANTOR.md`.

## 26. Mockup UI FPB + Budget Pool + Approval Berjenjang (Ditambahkan 2026-12-20, Digantikan 2026-12-21)

- **Status:** historis. Mockup `/operasional/fpb/mockup` dihapus 2026-12-21; penggantinya modul database FPB Addendum/Overbudget (§30).

- **Tujuan:** validasi alur bersama PIC/QS/Direksi sebelum schema database dan backend final. Mockup belum memakai API/Prisma; data hanya di localStorage.
- **Lokasi:** `/operasional/fpb/mockup` dengan tautan **Mockup Budget** di halaman FPB. Memakai `AppShell` dan komponen UI yang sudah ada. Berkas: `src/app/operasional/fpb/mockup/page.tsx` dan `src/components/operasional/fpb-budget-mockup*.ts(x)`.
- **Dua pool terpisah:** Addendum (KT) dan Overbudget. Masing-masing punya tabel material (dipilih dari katalog Master Material mock: nama + UOM, spesifikasi, qty), daftar FPB sendiri, dan KPI jumlah material/FPB disetujui/FPB menunggu/baris over. Tidak ada subsidi silang antar pool.
- **Approval berjenjang:** Addendum `QS → DIREKSI`; Overbudget `PIC_PROYEK → DIREKSI`. PIC/QS hanya memverifikasi, Direksi keputusan akhir. Tahap mendukung **Setujui**, **Tolak**, **Minta Klarifikasi**, jawaban pengaju, dan pembatalan tahap berikutnya setelah penolakan.
- **Penomoran:** `{urut}/FPB-P/KT/{kode proyek}/ATI-SBY/{MM-yy}` untuk Addendum; Overbudget memakai format standar tanpa segmen KT. Satu seri lintas pool dan nomor terkunci saat FPB dibuat.
- **Penanda:** baris kuning = qty melebihi sisa (snapshot saat FPB dibuat), merah/minus = sisa item negatif dan tetap ditampilkan minus. FPB hanya berisi volume/qty, tanpa harga. Setiap FPB menyimpan snapshot material, UOM, sisa, dan kelebihan qty.
- **Penyimpanan:** kunci localStorage `f2m.fpb-budget-mockup.v1` lewat external store `useSyncExternalStore` (auto-save, tombol **Reset Mockup**). Baris budget diisi manual setelah memilih material dari Master Material; belum ada data demo. Qty memakai `decimal.js`.
- **Batasan:** tanpa pool Kontrak, tanpa subsidi silang, approval disimulasikan (bukan RBAC nyata), data per browser, bukan untuk produksi.
- **Verifikasi 2026-12-20:** `npx tsc --noEmit` lulus; ESLint berkas terkait lulus; `npx vitest run` 60 file / 541 test lulus; `npx next build` sukses. Rincian: `docs/MOCKUP_FPB_BUDGET_APPROVAL.md`.

## 27. FPB Berbasis Volume, Budget Pool & Approval Berjenjang (Ditambahkan 2026-12-20)

- **Menggantikan aturan lama:** bagian ini menggantikan hard-limit budget dan approval tunggal ADMIN/DIREKSI di §25. FPB kini dokumen **volume/qty**; harga dihapus dari FPB dan nantinya berada di PO.
- **Tanpa harga di FPB:** `MaterialRequestItem.estimatedUnitPrice` dipertahankan nullable untuk kompatibilitas tetapi tidak ditulis/ditampilkan. Ringkasan memakai qty per UOM (`summarizeQtyByUom`); kelebihan ditampilkan sebagai minus qty. `totalEstimated` lama tetap ada di DTO sebagai nilai 0 untuk kompatibilitas.
- **Material dari Master Material:** FPB-P wajib memakai item estimasi yang sudah punya `materialMasterId`; material/UOM mengikuti item estimasi. FPB-MB/NP tetap memilih Master Material. Tidak ada input material manual.
- **Budget pool:** `EstimationBudgetHeader.budgetKind` (`KONTRAK`/`ADDENDUM`/`OVERBUDGET`) + `sourceReference`. Satu FPB hanya boleh memakai satu pool. Pool Addendum memakai segmen nomor `KT`; Overbudget memakai format standar.
- **Snapshot volume:** `MaterialRequestItem` menyimpan `budgetQtySnapshot`, `budgetUsedSnapshot`, `remainingQtySnapshot`, dan `overQty`. Dihitung ulang saat submit/approve dengan lock `FOR UPDATE`. Kelebihan qty **tidak diblokir**; ditandai kuning dan disimpan untuk approver. Sisa negatif tetap negatif.
- **Approval berjenjang:** model `MaterialRequestApproval` + enum `MaterialRequestApprovalStatus`. Rantai: KONTRAK `Direksi`; ADDENDUM `QS → Direksi`; OVERBUDGET `PIC_PROYEK → Direksi`; FPB-MB/NP `Direksi`. Hanya tahap aktif yang bisa diputuskan; penolakan membatalkan tahap berikutnya; klarifikasi menahan FPB sampai dijawab.
- **Role QS:** ditambahkan ke `SystemRole`/`Role`. QS dan PIC harus `ProjectMember` dengan `projectRole` yang sama; Direksi global. ADMIN mengajukan/membatalkan/menjawab klarifikasi, bukan approver. Direksi tetap read-only kecuali keputusan approval.
- **Status baru:** `MaterialRequestStatus.PERLU_KLARIFIKASI`; aksi API menjadi `submit`, `approve`, `reject`, `clarify`, `answer`, `cancel`.
- **Engine murni:** `src/core/engine/fpbBudget.ts` (`fpbApprovalChainFor`, `calculateFpbBudgetLines`, `totalOverQty`, `summarizeQtyByUom`, `activeApprovalStep`, `isFinalApproval`) + test `src/core/engine/__tests__/fpbBudget.test.ts`.
- **Service/UI:** `materialRequestService.ts` memakai snapshot volume dan rantai approval; `estimationService.ts` menerima `budgetKind`/`sourceReference`; `material-request-dialog.tsx`, `material-request-detail-dialog.tsx`, dan `material-request-page.tsx` menampilkan volume, badge pool, peringatan over, serta riwayat approval. `member-dialog.tsx` menyediakan role QS.
- **RBAC/audit:** entity `MaterialRequestApproval` terdaftar di `AUDIT_ENTITIES`/`ENTITY_FIELDS`; `EstimationBudgetHeader` menambah field `budgetKind`/`sourceReference`; mutasi tetap dicatat ke `ActivityLog`.
- **Verifikasi 2026-12-20:** `npx prisma generate` + `npx prisma db push --skip-generate` sukses (aditif); `npx tsc --noEmit` lulus; `npx vitest run` 60 file / 541 test lulus; `npx next build` sukses. Rincian: `docs/OPERASIONAL_KANTOR.md` dan `docs/ESTIMASI_BUDGET.md`.

## 28. Entitas `BudgetPool` dari Mockup FPB (Ditambahkan 2026-12-21)

- **Ringkasan:** identitas pool pada mockup FPB berbasis localStorage (`budgets[pool]` dengan `code` dan `sourceReference`) diangkat menjadi model database `BudgetPool` (`budget_pools`). Material, budget, dan FPB tetap memakai modul yang sudah ada (Master Material, Estimasi, dan Operasional FPB).
- **Skema aditif:** `BudgetPool` berisi `id`, `projectId`, `kind` (`EstimationBudgetKind`), `code`, `sourceReference?`, `notes?`, `createdAt`, `updatedAt`; FK `projectId` ke `Project` dengan `onDelete: Cascade`; unique `[projectId, kind, code]`; index `[projectId, kind]`. `Project` hanya mendapat relasi balik `budgetPools`.
- **Keputusan:** satu proyek boleh memiliki banyak pool per jenis (`KT-01`, `KT-02`, dst.). Pool **belum** dihubungkan ke `MaterialRequest`, `EstimationBudgetHeader`, atau item budget; `sourceReference` pada header Estimasi tidak dipindahkan. Tidak ada backfill data dijalankan, sehingga tabel pool masih kosong sampai service/UI pool dibuat.
- **Di luar cakupan iterasi ini:** service/API/UI CRUD pool, plafon pool dan approval Direksi, relasi FPB → pool, serta impor data localStorage lama.
- **Verifikasi 2026-12-21:** `npx prisma validate` + `npx prisma db push` sukses (tabel `budget_pools` tersinkron); `npx prisma generate` sukses (sempat `EPERM` selama dev server mengunci `query_engine-windows.dll.node`); `npx tsc --noEmit` lulus; `npx vitest run` 60 file / 541 test lulus; `npx next build` sukses. Rincian: `docs/OPERASIONAL_KANTOR.md`.

## 29. Mockup FPB Memakai Master Material (Ditambahkan 2026-12-21, Digantikan 2026-12-21)

- **Status:** historis. Seluruh berkas mockup dihapus; FPB Addendum/Overbudget sekarang tersimpan di database (§30).

- **Ringkasan:** katalog material mock di `/operasional/fpb/mockup` dihapus. Material untuk baris budget Addendum (KT) dan Overbudget kini dipilih dari **Master Material** sungguhan, bukan input sendiri.
- **Store:** `MockMaterial`, `MockState.materials`, dan `normalizeMockMaterial` dihapus dari `fpb-budget-mockup-store.ts`. `loadMockState` mengabaikan key `materials` pada data localStorage lama tanpa menaikkan versi; snapshot `materialName`/`uom` di baris budget dan FPB tetap dipertahankan.
- **UI:** kartu **Master Material (mock)** beserta form tambah/hapus dihapus dari `fpb-budget-mockup.tsx`. Kolom Material pada tabel budget memakai `MockMaterialPickerModal` (single-select, pencarian debounce 300 ms ke `GET /api/master/materials/options?q=`, maks. 15 hasil). Tombol **Tambah Material** langsung membuka picker dan baris dibuat setelah material dipilih; UOM mengikuti `unit` master.
- **RBAC:** endpoint opsi material tetap khusus `ADMIN`. `page.tsx` meneruskan `userRole`; tombol pemilihan material nonaktif untuk role lain dengan catatan informatif, sedangkan baris budget lama tetap dapat dilihat dan dihapus.
- **Verifikasi 2026-12-21:** `npx tsc --noEmit` lulus; `npx vitest run` 60 file / 541 test lulus; `npx next build` sukses. Rincian: `docs/MOCKUP_FPB_BUDGET_APPROVAL.md`.

## 30. FPB Addendum & Overbudget Tersimpan di Database (Ditambahkan 2026-12-21)

- **Ringkasan:** FPB Addendum (kerja tambah) dan FPB Overbudget kini modul database tersendiri dengan tabel baru `BudgetFpb`, bukan mockup/localStorage. Material diambil dari seluruh Master Material tanpa budget table dan tanpa batas qty. Halaman: `/operasional/fpb/addendum` dan `/operasional/fpb/overbudget`; ringkasan material: `/operasional/fpb/addendum/material` dan `/operasional/fpb/overbudget/material`.
- **Skema aditif:** enum `BudgetFpbKind` (`ADDENDUM`/`OVERBUDGET`); model `BudgetFpb` (`budget_fpbs`), `BudgetFpbItem` (`budget_fpb_items`), `BudgetFpbApproval` (`budget_fpb_approvals`) dengan FK ke `Project`, `User`, dan `MaterialMaster`. Status memakai `MaterialRequestStatus`/`MaterialRequestApprovalStatus` yang sudah ada. Diterapkan via `npx prisma db push` + `npx prisma generate`.
- **Nomor dokumen:** `{urut}/FPB-P/KT/{proyek}/ATI-SBY/{MM-yy}` (Addendum) dan `{urut}/FPB-P/OVER/{proyek}/ATI-SBY/{MM-yy}` (Overbudget), dibuat server dalam transaksi memakai `OperationalDocumentCounter` key `FPB`. Engine murni `buildBudgetFpbNumber` di `src/core/engine/budgetFpb.ts`.
- **Approval:** Addendum `QS → Direksi`; Overbudget `PIC Proyek → Direksi`. Aksi `submit`/`approve`/`reject`/`clarify`/`answer`/`cancel`; hanya tahap aktif yang bisa diputuskan; penolakan membatalkan tahap berikutnya. Direksi global, QS/PIC wajib anggota proyek dengan role yang sama.
- **RBAC & audit:** baca halaman `ADMIN`/`DIREKSI`/`QS`/`PIC_PROYEK`; buat/ajukan/batalkan `ADMIN`; keputusan sesuai tahap. Entitas `BudgetFpb`, `BudgetFpbItem`, `BudgetFpbApproval` terdaftar di `AUDIT_ENTITIES`/`ENTITY_FIELDS` dan setiap mutasi dicatat ke `ActivityLog` dalam transaksi.
- **API:** `GET/POST /api/operasional/budget-fpb`, `GET /api/operasional/budget-fpb/[id]`, `POST /api/operasional/budget-fpb/[id]/action`, `GET /api/operasional/budget-fpb/summary?kind=`. Semua memakai `toErrorResponse`.
- **Ringkasan material:** menjumlahkan qty per material + UOM dari FPB aktif (`DIAJUKAN`, `PERLU_KLARIFIKASI`, `DISETUJUI`) memakai `decimal.js` (`summarizeBudgetFpbMaterials`); `DITOLAK`/`DIBATALKAN` tidak dihitung. Contoh: material `MAT-0001` qty 5 + 3 = total 8.
- **Mockup dihapus:** route `/operasional/fpb/mockup` dan seluruh `fpb-budget-mockup*.tsx` beserta tesnya dihapus; tautan di halaman FPB diganti **FPB Addendum** dan **FPB Overbudget**.
- **Verifikasi 2026-12-21:** `npx prisma db push` + `npx prisma generate` sukses; `npx tsc --noEmit` lulus; `npx vitest run` 60 file / 538 test lulus; `npx next build` sukses. Rincian: `docs/FPB_ADDENDUM_OVERBUDGET.md`.

## 31. Role Estimator & QS pada Estimasi Budget (Ditambahkan 2026-12-21)

- **Ringkasan:** role sistem baru `ESTIMATOR` ditambahkan ke `SystemRole`. Modul Estimasi Budget kini dibuka untuk `ADMIN`, `ESTIMATOR`, dan `QS` (`ESTIMATION_ROLES`), dengan akses proyek berbasis `ProjectMember`.
- **Hak akses:** `ESTIMATOR` mengisi/mengubah/menghapus header dan item Estimasi Budget; `QS` hanya membaca (tanpa action/field policy tulis) dan tetap approver FPB Addendum (`QS → Direksi`); `ADMIN` tetap penuh dan global. `DIREKSI` tidak dibuka ke modul Estimasi.
- **Backend:** `estimationService.ts` memakai `ESTIMATION_READ_ROLES = ['ADMIN','ESTIMATOR','QS']` untuk baca dan `ESTIMATION_WRITE_ROLES = ['ADMIN','ESTIMATOR']` untuk tulis. Daftar proyek Estimasi discoping ke keanggotaan untuk non-ADMIN.
- **UI:** `EstimationWorkspace` menerima prop `readOnly`; QS melihat data tanpa dapat mengubah input, menambah/menghapus baris, atau menyimpan.
- **Sinkronisasi role:** `ESTIMATOR` dan `QS` ditambahkan ke daftar `SYSTEM_ROLES` di `src/server/validation/common.ts` dan `src/server/auth/token.ts`; pilihan role di dialog pengguna/anggota proyek ikut diperbarui. Seeder demo membuat akun `estimator` dan `qs` beserta keanggotaan proyek sampel.
- **Verifikasi 2026-12-21:** `npx prisma generate` + `npx prisma db push` sukses (dev server dihentikan sementara karena mengunci `query_engine-windows.dll.node`); `npx tsc --noEmit` lulus; `npx vitest run` 61 file / 541 test lulus; `npx next build` sukses. Rincian: `docs/ESTIMASI_BUDGET.md`.

## 32. Akses Penuh Estimator ke Master Data & Notifikasi Approval FPB (Ditambahkan 2026-12-22)

- **Akun:** seeder demo sudah mendefinisikan `estimator` (`ESTIMATOR`) dan `qs` (`QS`). Pada database lokal keduanya dibuat/dipastikan ada beserta keanggotaan proyek; password default demo `f2m12345` (atau `DEMO_ACCOUNT_PASSWORD`). Akun QS lain yang sudah ada tetap dipertahankan. Sejak 2026-12-23 keduanya juga terdaftar di `DEMO_ACCOUNTS` (`src/lib/demo-accounts.ts`) sehingga tombol quick login di `/login` menampilkan role Estimator dan QS.
- **Estimator = ADMIN pada Master Data:** `MASTER_DATA_ROLES` menjadi `['ADMIN','ESTIMATOR']`; guard `/master` dan `/master/proyek/[id]` menerima keduanya; `masterDataService` memakai `MASTER_ACCESS_ROLES = ['ADMIN','ESTIMATOR']` untuk baca/tulis supplier, material, subkon, proyek, dan opsi material. Estimator tetap dapat mengisi Budget Proyek di modul Estimasi.
- **Master Proyek:** `createProject`, `updateProject`, `upsertContract`, dan `deleteContract` menerima `ESTIMATOR`. `getProjectMasterDetail` membaca detail proyek secara global untuk ADMIN/ESTIMATOR tanpa mewajibkan keanggotaan, sedangkan `getProjectDetail` workspace tetap memakai aturan akses proyek lama.
- **RBAC:** `ROLE_FIELD_POLICIES`/`ROLE_ACTION_POLICIES` untuk `ESTIMATOR` mencakup `Project`, `Contract`, `Supplier`, `MaterialMaster`, dan `Subcontractor` (CREATE/UPDATE/DELETE) di samping entitas Estimasi yang sudah ada. Sejak 2026-12-23 `ESTIMATOR` tidak melihat grup navigasi F2M; sidebar-nya hanya grup **Estimasi** (Budget Proyek) dan **Master Data**, dan setelah login diarahkan langsung ke `/estimasi/budget` (`resolveLandingPath`).
- **Notifikasi approval FPB:** `Notification` mendapat kolom nullable `budgetFpbId` dan `approvalStep` dengan unique `[userId, budgetFpbId, approvalStep]`; `BudgetFpb.notifications` menjadi relasi balik. `approvalInboxService.ts` membuat notifikasi untuk approver tahap aktif (Direksi seluruh user aktif; QS/PIC anggota proyek dengan `projectRole` sama), menandainya dibaca saat tahap diputuskan, dan mengaktifkannya kembali saat klarifikasi dijawab.
- **Badge merah:** `countPendingBudgetFpbApprovals` menghitung tahap `MENUNGGU` pada FPB `DIAJUKAN`; non-Direksi dibatasi ke proyek tempat ia menjadi approver. `GET /api/approvals/pending-count` dipakai Sidebar untuk badge angka pada menu **Permintaan Barang**, dan baris FPB menampilkan penanda **Perlu keputusan Anda** saat tahap aktif milik role pengguna. Badge disegarkan lewat event `f2m:approvals-changed` setelah aksi.
- **Lonceng & QS:** `NotificationBell` terbuka untuk `KEUANGAN`, `ADMIN`, `PIC_PROYEK`, `QS`, dan `DIREKSI`; item FPB mengarah ke `/operasional/fpb/addendum` atau `/operasional/fpb/overbudget`. QS tetap dapat melihat FPB Overbudget, tetapi tidak dapat approve karena tahap aktifnya milik `PIC_PROYEK` (ditegakkan UI dan backend).
- **Verifikasi 2026-12-22:** `npx prisma db push --accept-data-loss` + `npx prisma generate` sukses (unique constraint notifikasi baru); `npx tsc --noEmit` lulus; `npx vitest run` 62 file / 546 test lulus; `npx next build` sukses. Rincian: `docs/MASTER_DATA.md` dan `docs/FPB_ADDENDUM_OVERBUDGET.md`.

## 33. Tombol Kembali, Badge Approval pada Tombol FPB, dan Filter Notifikasi (Ditambahkan 2026-12-23)

- **Tombol Kembali:** `budget-fpb-page.tsx` menampilkan tombol **Kembali** (ikon `ArrowLeft`, `type="button"`, `variant="outline"`) yang menautkan ke `/operasional/fpb`, berlaku untuk halaman FPB Addendum dan Overbudget.
- **Badge pada tombol:** halaman `/operasional/fpb` menghitung `countPendingBudgetFpbApprovals(user.id, user.role)` di server lalu meneruskannya ke `MaterialRequestPage`. Tombol **FPB Addendum** dan **FPB Overbudget** menampilkan badge merah berisi jumlah approval yang menunggu keputusan per jenis; badge `aria-hidden` dan `aria-label` tombol menyebut jumlahnya. Endpoint `/api/approvals/pending-count` dan badge sidebar tidak berubah.
- **Filter notifikasi:** `listNotifications` hanya memuat notifikasi FPB selama `budgetFpb.status = 'DIAJUKAN'` dan masih ada approval `MENUNGGU`; `unreadCount` memakai filter yang sama. Notifikasi FPB yang sudah `DISETUJUI`, `DITOLAK`, `DIBATALKAN`, atau `PERLU_KLARIFIKASI` tidak lagi tampil di lonceng, sedangkan pengingat pembayaran dan tagihan tetap tampil.
- **Verifikasi 2026-12-23:** `npx tsc --noEmit` lulus; `npx vitest run` 62 file / 548 test lulus; `npx next build` sukses. Rincian: `docs/FPB_ADDENDUM_OVERBUDGET.md`.

## 34. Prototipe Workspace Purchase Order Master-Detail (Ditambahkan 2026-12-23)

- **Ringkasan:** prototipe UI **Opsi A** untuk layar PO Purchasing: panel kiri daftar PO (filter tanggal, nomor, kode proyek, supplier, status; tabel dengan Rev/TTM dan aksi Print/Open), panel kanan form header + grid detail editable. Data dummy di memori; tidak ada perubahan schema, API, atau penyimpanan database.
- **Lokasi:** `/purchasing/po-preview`, menu grup **Finance** → **Preview PO** (`FINANCE_PO_ROLES`: ADMIN, DIREKSI, KEUANGAN, PURCHASING). `DIREKSI` read-only; role lain dapat mengubah draft dummy.
- **Komponen:** `src/components/purchasing/po/` berisi `po-list-panel.tsx`, `po-header-form.tsx`, `po-detail-grid.tsx`, `po-confirm-dialog.tsx`, `po-preview-workspace.tsx`, `po-types.ts`, dan `dummy-data.ts` (3 PO dummy dengan baris kabel ladder, elbow, tee, cover, hanger, serta baris over-budget/anomali).
- **Engine murni:** `src/core/engine/poTotals.ts` mengekspor `calculatePoLine` dan `calculatePoSummary` (diskon baris, diskon header berurutan, mode pajak NON_TAX/TAXABLE/INCLUDE_TAX, total budget, selisih, Sika Budget kumulatif, dan issue `OVER_BUDGET`/`ZERO_QTY`/`ZERO_PRICE`/`INVALID_DISCOUNT`). Semua nominal memakai `decimal.js`; diekspor lewat `src/core/engine/index.ts`.
- **Aturan visual:** baris kuning untuk over budget/saldo pool minus, merah untuk anomali qty/harga/diskon; selisih negatif merah; `thead` sticky dan grid scroll horizontal; aksi hapus/cancel/unlock memakai modal konfirmasi dan toast.
- **Batasan:** field header legacy (PO Type, flag YDA/GN1/DASA, diskon header, revisi/approval, print) belum dipersistenkan; supplier memakai datalist dummy; cetak dan approval hanya simulasi.
- **Verifikasi 2026-12-23:** `npx tsc --noEmit` lulus; `npx vitest run` 65 file / 566 test lulus; `npx next build` sukses (exit 0). Rincian: `docs/PURCHASING_PO_WORKSPACE.md`.

## 35. Modul Purchase Order Purchasing & Penautan ke F2M (Ditambahkan 2026-12-23)

- **Ringkasan:** modul PO Purchasing berbasis database dengan header `PurchaseOrder` (`po_master`) dan detail `PurchaseOrderLine` (`po_detail`), approval Direksi, lalu penautan 1:1 ke `PurchaseOrderItem` F2M. Halaman `/purchasing/po`; menu Finance → **PO Purchasing**.
- **Skema aditif:** enum `PurchaseOrderType` (`PROJECT`/`NON_PROJECT`) dan `PurchaseOrderApprovalStatus` (`DRAFT`/`DIAJUKAN`/`DISETUJUI`/`DITOLAK`); model `PurchaseOrder` + `PurchaseOrderLine`; `PurchaseOrderItem.purchaseOrderId String? @unique` (FK `onDelete: Restrict`); relasi balik `Project.purchaseOrders`. Unique constraint menegakkan **1 PO Master = 1 item PO F2M**. Diterapkan via `npx prisma db push --accept-data-loss` + `npx prisma generate`.
- **Nomor PO otomatis:** `{urut}/PO/{kode proyek}/ATI-SBY/{MM-yy}` memakai `OperationalDocumentCounter` key `PO:{projectId}` dan periode WIB; dibuat dalam transaksi dan tidak dapat diubah.
- **Diskon header & pajak:** `PurchaseOrder` menyimpan `subtotalAmount`, diskon header 1–3 (`disc1Type/value` … `disc3Type/value`), `discountAmount`, `taxMode` (`NON_TAX`/`TAXABLE`/`INCLUDE_TAX`), `taxPercent` (PPN default 11%, pilihan 10/11/12), `taxAmount`, dan `totalAmount` (grand total setelah pajak). Semua dihitung ulang di server oleh `calculatePurchasingHeaderTotals`; klien tidak mengirim total. `poValue` F2M = `totalAmount`.
- **Approval:** `PURCHASING`/`ADMIN` membuat/mengajukan; seluruh `DIREKSI` menyetujui/menolak. PO ditolak direvisi pada PO yang sama. Mutasi dicatat ke `ActivityLog` entity `PurchaseOrder`.
- **Dua jenis PO & Add From FPB:** PO Project mengambil FPB Utama + Bantu; PO Non Project mengambil FPB Non Project. Hanya FPB `DISETUJUI`; qty PO dibatasi sisa qty FPB di server. Harga diisi Purchasing (FPB hanya volume).
- **Peringatan budget:** pool `KONTRAK` → peringatan harga bila harga PO > harga budget; `ADDENDUM` → tanpa peringatan; `OVERBUDGET` → peringatan qty. Engine murni `src/core/engine/purchasingPo.ts` (semua nominal `decimal.js`).
- **Penautan F2M:** `POST /api/projects/[id]/procurement/[poId]/link-master` menyalin nomor, supplier, brand, dan `poValue` penuh dari master lalu mengunci field tersebut; MOS dan termin tetap dikelola di F2M. Item PO tertaut tidak dapat dihapus; PO Master tidak dapat diubah/dihapus setelah tertaut. Pilihan master: `GET /api/purchasing/po/options?projectId=`.
- **Buat PO langsung dari PO Master (Pendekatan A, Ditambahkan 2026-12-23):** dialog **Tambah PO** F2M menampilkan pemilih PO Master (khusus `ADMIN`/`PURCHASING`). Memilih master mem-prefill dan mengunci `poNumber`, `supplierName`, `brand`, `poValue`, `isForecast=false`; payload create menyertakan `purchaseOrderId`. Server (`procurementService.upsertPurchaseOrderItem` → `upsertPurchaseOrderInTransaction`) memvalidasi ulang master di transaksi, menimpa nilai dari master (bukan nilai klien), membuat item PO + tautan 1:1, dan termin 100% dengan `amount = totalAmount` (CQ = 0). Unique `purchaseOrderId` yang dilanggar (race) → `409 ConflictError`. `purchaseOrderUpsertSchema` mewajibkan `budgetItemId`, mewajibkan `poValue` hanya bila tanpa `purchaseOrderId`, dan menolak `purchaseOrderId` saat `id` dikirim. `purchaseOrderId` tercatat di `newValue` ActivityLog.
- **RBAC:** baca `ADMIN`/`DIREKSI`/`PURCHASING`/`KEUANGAN` (non-global discoping keanggotaan), tulis `ADMIN`/`PURCHASING`, keputusan `DIREKSI`. Entity `PurchaseOrder`/`PurchaseOrderLine` terdaftar di `AUDIT_ENTITIES`/`ENTITY_FIELDS`.
- **API:** `GET/POST /api/purchasing/po`, `GET/PATCH/DELETE /api/purchasing/po/[id]`, `POST /api/purchasing/po/[id]/action`, `GET /api/purchasing/po/[id]/fpb-source`, `GET /api/purchasing/fpb-source`, `GET /api/purchasing/po/options`, dan route link-master. Semua memakai `toErrorResponse`.
- **UI:** `src/components/purchasing/po/` (`purchasing-po-workspace.tsx`, `purchasing-po-list.tsx`, `purchasing-po-editor.tsx`, `purchasing-po-fpb-modal.tsx`, `purchasing-po-draft.ts`); `purchase-order-dialog.tsx` F2M mendapat pemilih PO Master dan mode terkunci.
- **Verifikasi 2026-12-23:** `npx tsc --noEmit` lulus; `npx vitest run` 67 file / 586 test lulus; `npx next build` sukses (exit 0). Rincian: `docs/PURCHASING_PO_MODULE.md`.

## 36. Logistik Lapangan: TTM, Gudang Proyek, FPMP (Ditambahkan 2026-12-23)

- **Ringkasan:** alur material setelah PO disetujui Direksi. TTM mencatat material datang berdasarkan PO (boleh partial), masuk ke stok gudang proyek, lalu FPMP mencatat material keluar. FPMP tidak terkait FPB.
- **Skema aditif:** `MaterialReceipt`/`MaterialReceiptItem`, `ProjectStock`, `ProjectStockMovement`, `MaterialIssue`/`MaterialIssueItem`, enum `StockMovementSource` (`TTM`/`FPMP`). Relasi balik ditambahkan ke `Project`, `User`, `PurchaseOrder`, `PurchaseOrderLine`, dan `MaterialMaster`. Diterapkan via `npx prisma generate` + `npx prisma db push`.
- **Aturan qty:** sumber TTM hanya PO `DISETUJUI`; total qty TTM per baris PO tidak boleh melebihi qty PO (baris PO dikunci `FOR UPDATE` saat transaksi). FPMP tidak boleh melebihi saldo stok dan stok tidak boleh minus.
- **Penomoran:** `{urut}/TTM/{kode proyek}/ATI-SBY/{MM-yy}` dan `{urut}/FPMP/{kode proyek}/ATI-SBY/{MM-yy}` memakai `OperationalDocumentCounter` key `TTM:{projectId}` / `FPMP:{projectId}`.
- **API:** `GET/POST /api/lapangan/ttm/[projectId]`, `GET/DELETE /api/lapangan/ttm/[projectId]/[receiptId]`, `GET /api/lapangan/ttm/[projectId]/sources`, `GET /api/lapangan/gudang-proyek/[projectId]`, `GET/POST /api/lapangan/fpmp/[projectId]`, `GET/DELETE /api/lapangan/fpmp/[projectId]/[issueId]`. Semua memakai `toErrorResponse`.
- **RBAC (usulan awal):** baca `ADMIN`/`DIREKSI`/`PIC_PROYEK`/`PM_PROYEK`/`KEUANGAN`/`PURCHASING`; tulis `ADMIN`/`PIC_PROYEK`/`PM_PROYEK`; non-global wajib `ProjectMember`; `DIREKSI` read-only. Entity `MaterialReceipt`, `MaterialReceiptItem`, `MaterialIssue`, `MaterialIssueItem` terdaftar di `AUDIT_ENTITIES`/`ENTITY_FIELDS` dan mutasi dicatat ke `ActivityLog`.
- **Engine murni:** `src/core/engine/fieldLogistics.ts` (`receivedQtyByLine`, `remainingPoQty`, `assertReceiptQtyWithinOrder`, `nextStockQty`, `sumQty`, `buildFieldDocumentNumber`) + test `fieldLogistics.test.ts`.
- **UI:** halaman mandiri `/lapangan` pada grup sidebar **Lapangan** (setara Finance, Purchasing, Estimasi, Operasional, Master Data). `src/app/lapangan/page.tsx` + `logistics-workspace.tsx` (pemilih proyek) memuat `logistics-tab.tsx` dengan sub-tab TTM, Gudang Proyek, dan FPMP, plus `logistics-dialogs.tsx`. Hanya untuk `LOGISTICS_ROLES`, tombol tulis untuk `LOGISTICS_WRITE_ROLES` (`src/lib/roles.ts`). Grup sidebar **Purchasing** kini berisi PO Purchasing (`/purchasing/po`) yang dipindah dari Finance.
- **Batasan:** belum ada approval FPMP, dan penghapusan TTM/FPMP menghapus mutasi ledger terkait sambil menyesuaikan saldo (jejak tetap di `ActivityLog`).
- **Verifikasi 2026-12-23:** `npx prisma generate` + `npx prisma db push` sukses; `npx tsc --noEmit` lulus; `npx vitest run` 68 file / 596 test lulus; `npx next build` sukses. Rincian: `docs/LOGISTIK_LAPANGAN.md`.

## 37. Nomor Formulir Manual untuk FPB, TTM, dan FPMP (Ditambahkan 2026-12-23)

- **Ringkasan:** nomor dokumen asli berasal dari kertas formulir permintaan/penerimaan, sehingga diinput manual dan wajib. Nomor internal sistem tetap dibuat otomatis dan disimpan sebagai identitas internal. Modul PO Purchasing tidak diubah.
- **Skema aditif (`prisma/schema.prisma`):** `formNumber String?` pada `MaterialRequest`, `BudgetFpb`, `MaterialReceipt`, dan `MaterialIssue`, plus `@@unique([projectId, formNumber])` untuk masing-masing. Nullable di database agar baris lama aman; wajib di level validasi untuk dokumen baru. Baris lama di-backfill: `formNumber` diisi dari nomor internal masing-masing.
- **Engine murni:** `src/core/engine/documentNumber.ts` (`normalizeFormNumber`, `validateFormNumber`, `isValidFormNumber`, batas 3–80 karakter) + test `documentNumber.test.ts`.
- **Validasi:** `formNumberSchema` di `src/server/validation/common.ts` menormalisasi (trim, spasi dirapatkan, uppercase) lalu memvalidasi. Wajib pada `materialRequestCreateSchema`, `budgetFpbCreateSchema`, `materialReceiptCreateSchema`, dan `materialIssueCreateSchema`; opsional pada `materialRequestUpdateSchema` (hanya DRAFT).
- **Service:** `materialRequestService`, `budgetFpbService`, dan `fieldLogisticsService` menolak nomor duplikat per proyek dengan `409 ConflictError` (constraint unik menjadi pengaman terakhir), menyimpan nomor, memetakannya ke DTO list/detail, dan memperluas pencarian `q`. `ProjectStockMovement.sourceNumber` memakai nomor formulir bila ada.
- **Kunci:** nomor FPB hanya dapat diubah selama `DRAFT`; setelah diajukan terkunci. `BudgetFpb`, TTM, dan FPMP tidak memiliki endpoint ubah sehingga terkunci sejak dibuat.
- **RBAC & audit:** `formNumber` ditambahkan ke `ENTITY_FIELDS` untuk `MaterialRequest`, `BudgetFpb`, `MaterialReceipt`, dan `MaterialIssue` serta ke kebijakan field tim lapangan. Mutasi tetap tercatat di `ActivityLog`.
- **UI:** input wajib di dialog FPB, FPB Addendum/Overbudget, TTM, dan FPMP; daftar/detail menampilkan nomor formulir sebagai nomor utama dengan nomor sistem sebagai teks kecil; placeholder pencarian diperbarui.
- **Verifikasi 2026-12-23:** `npx prisma validate` + `npx prisma db push --accept-data-loss` + `npx prisma generate` sukses; `npx tsc --noEmit` lulus; `npx vitest run` 69 file / 605 test lulus; `npx next build` sukses. Rincian: `docs/OPERASIONAL_KANTOR.md`, `docs/FPB_ADDENDUM_OVERBUDGET.md`, dan `docs/LOGISTIK_LAPANGAN.md`.

## 38. Cetak Dokumen FPB, PO, dan TTM Menyerupai Formulir Legacy (Ditambahkan 2026-12-23)

- **Ringkasan:** FPB (termasuk Addendum/Overbudget), PO Purchasing, dan TTM dapat dicetak ke A4 lewat halaman cetak khusus yang meniru formulir kertas asli. Tombol **Cetak** membuka jendela baru; pengguna menekan **Cetak / Simpan PDF** di toolbar (atau `Ctrl+P`).
- **Route:** `/print/fpb/[id]` (FPB utama), `/print/fpb/[id]?source=budget` (FPB Addendum/Overbudget), `/print/po/[id]` (PO Master Purchasing), dan `/print/ttm/[projectId]/[receiptId]` (TTM). Semua memakai `requireAuth()` dan service yang sudah menegakkan RBAC; route berada di grup `(print)` dengan layout polos tanpa sidebar/header aplikasi.
- **Pendekatan:** HTML/CSS + browser print (tanpa dependency PDF baru), kertas A4 portrait, margin mm, font Arial, dan aturan page-break. Nominal memakai `decimal.js`, tanggal `date-fns`, serta format nominal `en-US` dua desimal agar sama dengan dokumen legacy.
- **Engine murni:** `src/lib/print/` berisi `types.ts`, `format.ts` (format tanggal/nominal/footer + alamat perusahaan), `pagination.ts`, `fpb-print.ts` (`buildFpbPrintModel`, `buildBudgetFpbPrintModel`), `po-print.ts` (`buildPoPrintModel`), dan `ttm-print.ts` (`buildTtmPrintModel`) + test `print-models.test.ts`.
- **Komponen:** `src/components/print/` berisi `print.css`, `print-parts.tsx` (footer & tanda tangan), `print-fpb.tsx`, `print-po.tsx`, `print-ttm.tsx`, `print-toolbar.tsx` (disembunyikan saat print), dan `print-button.tsx` (tombol pembuka jendela cetak).
- **Halaman banyak:** item dipecah manual per halaman (FPB 14, PO 10, TTM 12 baris) karena browser tidak menyediakan total halaman; footer tiap halaman berisi `Print Date/Time` dan `Hal. x dari y`, sedangkan catatan & tanda tangan hanya di halaman terakhir.
- **Field kosong:** field legacy yang belum ada di database (REV, Pengiriman, Jadwal Masuk Site, No Pol Kendaraan, Diterima Jam, No Kontrak, UP/kontak supplier) dibiarkan kosong seperti blanko asli; tidak ada perubahan skema.
- **DTO aditif:** `MaterialReceiptSummaryDTO` kini memuat `project`; `PurchasingPoDTO` memuat `projectLocation`, `createdByName`, dan `approvedByName` (diisi `getPurchasingPo`).
- **Tombol Cetak:** FPB dan Budget FPB di footer dialog detail; PO di editor PO; TTM pada baris daftar TTM.
- **Verifikasi 2026-12-23:** `npx tsc --noEmit` lulus; `npx vitest run` 70 file / 614 test lulus; `npx next build` sukses (exit 0) termasuk ketiga route cetak. Dua test lama `material-request-buttons.test.tsx` diselaraskan dengan label `Nomor FPB Manual`. Rincian: `docs/PRINT_DOKUMEN.md`.
