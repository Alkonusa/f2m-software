# AGENTS.md — F2M Schedule MOS & Project Cash Flow Management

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

2. **5-Milestone Backward Scheduling (dari `mosTargetDate`):**
   - Gunakan konfigurasi lead-time milik proyek (`approvalLeadDays` default `20`, `poLeadDays` default `18`, `dpLeadDays` default `15`, `giroLeadDays` default `2`) serta `productionLeadDays` dan `settlementTermDays` pada masing-masing item PO:
     - `maxApprovalDate` = `mosTargetDate - (productionLeadDays + approvalLeadDays)` hari
     - `maxPoDate` = `mosTargetDate - (productionLeadDays + poLeadDays)` hari
     - `dpDueDate` = `mosTargetDate - (productionLeadDays + dpLeadDays)` hari
     - `giroDate` = `mosTargetDate - giroLeadDays` hari
     - `settlementDueDate` = `giroDate + settlementTermDays` hari (TOP)
   - Jika `mosTargetDate` bernilai `null`, kelima tanggal milestone dikembalikan sebagai `null` (jangan melempar error runtime).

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

1. **5 Role Sistem (`SystemRole`):**
   - `ADMIN`: Akses penuh ke seluruh proyek, konfigurasi kontrak/lead-time, manajemen user, dan semua modul.
   - `DIREKSI`: Akses baca (_Read-Only_) ke seluruh proyek di Portfolio Dashboard, grafik arus kas, dan fitur Export Excel (`.xlsx`). Dilarang memodifikasi data.
   - `LAPANGAN`: Hanya diizinkan mengubah `mosTargetDate` pada item material di proyek yang ditugaskan kepadanya (`ProjectMember`).
   - `PURCHASING`: Hanya diizinkan mengelola item pengadaan (`brand`, `supplierName`, `poNumber`, `isForecast`, `dpPercentage`, `settlementTermDays`, `productionLeadDays`, `pbBudgetValue`, `poValue`, dan Split PO) pada proyek yang ditugaskan kepadanya.
   - `KEUANGAN`: Hanya diizinkan mengelola `MonthlyProgressPlan` (Progress Rencana Cash In), verifikasi status pembayaran (`isPaid` pada `CashOutSchedule`), dan membuat arsip tutup periode (`PeriodSnapshot`) pada proyek yang ditugaskan kepadanya.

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
- **Status verifikasi 2026-12-16:** `npx vitest run` 26 file / 253 test lulus; `npx tsc --noEmit` lulus; `npx next build` sukses.

### Dokumentasi Wajib (Setelah Selesai Eksekusi)

- Perbarui `AGENTS.md` dan file dokumentasi terkait di folder `docs/` (atau `README.md` jika belum ada) untuk mencatat:
  1. Ringkasan perubahan kode, file yang dimodifikasi/ditambahkan, dan alasan teknisnya.
  2. Aturan terbaru (misalnya aturan RBAC, governance snapshot/tutup periode, standar `Button`, atau cara menjalankan suite unit test `npx vitest run`).
  3. Status verifikasi (`tsc`, `vitest`, dan `next build`) per tanggal pengerjaan.
- Tampilkan ringkasan dokumentasi yang diperbarui di akhir jawaban Anda.
