# 00 — Baseline yang Dibekukan

Dokumen ini mendefinisikan titik awal rebuild. Semua dokumen lain mengacu pada baseline ini.

**Tanggal pembekuan:** 2026-12-23
**Commit referensi saat paket disusun:** `f58f09e` (branch `po-clear`)
**Nama paket:** `f2m-mos-cashflow` versi `0.1.0`

> Sebelum rebuild dimulai, buat tag (mis. `rebuild-baseline-2026-12-23`) pada commit ini dan lampirkan `package-lock.json` ke paket spec. Jangan memakai branch yang bergerak sebagai baseline.

## 1. Versi runtime dan dependensi

| Komponen | Versi |
| --- | --- |
| Node.js | 20 (Dockerfile `node:20-alpine`; dev saat ini Node 24) |
| PostgreSQL | 16 (`postgres:16-alpine`) |
| Next.js | `16.5.1` |
| React / React DOM | `19.3.1` |
| TypeScript | `^5` (`strict: true`) |
| Prisma / `@prisma/client` | `^6.19.3` |
| Zod | `^4.6.7` |
| decimal.js | `^10.6.0` |
| date-fns | `^4.4.0` |
| Tailwind CSS | `4.3.3` |
| Recharts | `^3.11.3` |
| ExcelJS | `^4.4.0` |
| bcryptjs | `^3.0.3` |
| Vitest | `^5.1.2` |

Versi lengkap ada di `package.json` dan dikunci `package-lock.json`.

## 2. Hasil uji baseline (diverifikasi 2026-12-23)

| Pemeriksaan | Perintah | Hasil |
| --- | --- | --- |
| Typecheck | `npx tsc --noEmit` | **Lulus** (tanpa output) |
| Unit/component test | `npx vitest run` | **67 file, 586 test, semuanya lulus** |
| Build produksi | `npx next build` | **Sukses** (terakhir diverifikasi 2026-12-23 sesuai catatan proyek) |
| Skema database | `npx prisma validate` | Harus lulus terhadap `prisma/schema.prisma` |

Durasi suite test sekitar 137 detik. Jumlah test **tidak boleh berkurang** setelah rebuild; test tambahan diperbolehkan.

### Sebaran file test (67 file)

| Lokasi | Jumlah |
| --- | --- |
| `src/core/engine/__tests__` | 18 |
| `src/server` (termasuk `__tests__`) | 17 |
| `src/server/services` | 2 |
| `src/components/projects` | 7 |
| `src/components/dashboard` | 3 |
| `src/components/finance` | 3 |
| `src/components/layout` | 3 |
| `src/components/master` | 2 |
| `src/components/purchasing/po` | 2 |
| `src/components/ui` | 2 |
| `src/components/admin` | 1 |
| `src/components/auth` | 1 |
| `src/components/estimation` | 1 |
| `src/components/operasional` | 1 |
| `src/lib` | 4 |

## 3. Akun demo dan data seed

Seeder demo (`prisma/seed.ts`, hanya bila `NODE_ENV != production`) membuat akun berikut dengan password default `f2m12345` (dapat diganti `DEMO_ACCOUNT_PASSWORD`):

| Username | Role |
| --- | --- |
| `admin` | `ADMIN` |
| `direksi` | `DIREKSI` |
| `pic` | `PIC_PROYEK` |
| `pm` | `PM_PROYEK` |
| `purchasing` | `PURCHASING` |
| `keuangan` | `KEUANGAN` |
| `estimator` | `ESTIMATOR` |
| `qs` | `QS` |

Data demo: satu proyek sampel dengan 5 divisi, kontrak utama + addendum, item anggaran PB, beberapa PO dengan termin campuran (DP, Termin 1, CBD, Pelunasan; status belum bayar, giro beredar, lunas), serta progres rencana dan realisasi. Seeder juga mengisi master supplier/material/subkon hingga 1000 baris per jenis secara idempoten.

Seeder produksi hanya `upsert` akun ADMIN awal dari `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` (wajib, minimal 8 karakter), dengan `ADMIN_RESET_PASSWORD=true` untuk memaksa pembaruan password.

## 4. Artefak golden yang wajib dikumpulkan

Isi folder `artifacts/` sebelum rebuild dimulai:

- [ ] `database.dump` — dump PostgreSQL hasil seeder demo (atau salinan database produksi yang dianonimkan).
- `package-lock.json`
- `prisma/schema.prisma`
- [ ] `export-proyek.xlsx` — Export Excel dari workspace proyek.
- [ ] `export-finance-po.xlsx` — dua sheet: Semua PO Lintas Proyek + Termin Pembayaran PO.
- [ ] `export-finance-tagihan.xlsx`
- [ ] `snapshot-contoh.json` — payload `PeriodSnapshot` dari satu periode.
- [ ] `screenshots/` — per role (`admin`, `direksi`, `pic`, `pm`, `purchasing`, `keuangan`, `estimator`, `qs`): halaman utama, workspace tiap tab, halaman Finance/Master/Estimasi/Operasional/Purchasing, dan satu dialog form per modul.
- [ ] `test-results-baseline.txt` — output `npx vitest run` pada baseline.
- [ ] `tsc-baseline.txt`, `build-baseline.txt`.

## 5. Batas cakupan baseline

Yang termasuk: seluruh halaman dan API yang ada di `src/app`, 30 model Prisma, seeder, Dockerfile, dan cron pengingat.

Yang **tidak** termasuk: perbaikan bug baru, fitur baru, refactoring, upgrade dependensi, atau perubahan UI. Rebuild harus menghasilkan perilaku yang sama, termasuk pesan error berbahasa Indonesia dan status HTTP-nya.

## 6. Definition of "sama persis"

Dua sistem dianggap setara bila:

1. Skema data sama (model, relasi, unique, index, enum, aturan `onDelete`).
2. Kontrak API sama (path, metode, otorisasi, body, bentuk respons, status).
3. Perhitungan menghasilkan angka yang identik untuk seluruh test vector.
4. Alur status dan rantai approval sama.
5. Hak akses per role dan per field sama.
6. Halaman, tab, aksi, dan umpan balik pengguna yang sama tersedia.
7. Seluruh poin di `10-acceptance.md` lulus.

Perbedaan kosmetik (nama komponen internal, struktur kode, styling yang setara) diperbolehkan selama perilaku dan tampilan fungsional sama.
