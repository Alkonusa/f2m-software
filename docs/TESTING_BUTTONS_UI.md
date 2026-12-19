# Audit Tombol UI & Suite Pengujian Komponen

Tanggal verifikasi: **2026-12-16**

## Tujuan

Memastikan seluruh tombol (`Button` bersama dan `<button>` native) di aplikasi:

1. Memiliki `type` yang benar (`button` secara default, `submit` hanya pada submit form).
2. Tidak terjebak status loading (`disabled`/`aria-busy`) ketika request sukses maupun gagal.
3. Menolak klik ganda selama proses berjalan.
4. Menjalankan aksi yang benar (endpoint, payload, navigasi, unduhan) dan mematuhi RBAC.

## Ringkasan Perubahan Kode

### Perbaikan komponen & perilaku

- `src/components/ui/button.tsx` — dipertahankan sebagai standar tombol: default `type="button"`, `loading` menonaktifkan tombol, menampilkan spinner, `aria-busy="true"`, menyembunyikan `leadingIcon`, dan mengabaikan klik ganda.
- `src/components/ui/modal.tsx` — memperbaiki effect fokus yang bergantung pada referensi `onClose` tidak stabil (menyebabkan fokus direbut kembali setiap ketikan sehingga hanya karakter pertama yang masuk). Kini memakai `onCloseRef` dan effect hanya bergantung pada `open`.
- `src/components/ui/field.tsx` — `Field` kini menghubungkan `<label>` dengan kontrol (`Input`/`Select`/`Textarea`) secara otomatis melalui `useId` + `cloneElement` bila `htmlFor`/`id` tidak diberikan, sehingga aksesibilitas dan query label pada pengujian berfungsi.
- `src/components/projects/purchase-order-dialog.tsx` — memperbaiki `sanitizeDecimalInput` agar koma desimal tanpa pemisah ribuan (mis. `20,5`) menjadi `20.5` (sebelumnya menjadi `205` dan ditolak validasi DP); menambahkan guard `if (loading) return` pada submit.
- `src/components/projects/closing-tab.tsx` — menambahkan guard `if (creating) return`, `if (reopening) return`, dan `if (loadingSnapshot) return` untuk mencegah submit/klik ganda.
- `src/components/projects/project-workspace.tsx` — tombol **Export Excel (.xlsx)** diubah dari `<a download>` menjadi `<Button type="button">` yang memicu unduhan terprogram melalui anchor sementara tanpa mengunci tombol lain.
- Penambahan guard loading/`finally` dan `type="button"` eksplisit pada:
  - `src/components/auth/login-form.tsx`
  - `src/components/dashboard/new-project-dialog.tsx`
  - `src/components/projects/contract-dialog.tsx`
  - `src/components/projects/budget-item-dialog.tsx`
  - `src/components/projects/split-po-dialog.tsx`
  - `src/components/admin/user-dialog.tsx`
  - `src/components/auth/change-password-dialog.tsx`
  - `src/components/admin/temporary-password-dialog.tsx`
  - `src/components/projects/member-dialog.tsx`

### Infrastruktur pengujian

- `package.json` / `package-lock.json` — menambahkan devDependencies: `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom`.
- `vitest.config.mts` — include `src/**/__tests__/**/*.test.{ts,tsx}`, alias `@`, `setupFiles: ['src/test/setup.ts']`, timeout 15 detik.
- `src/test/setup.ts` — setup jest-dom, cleanup otomatis, stub `matchMedia` dan `ResizeObserver`.
- `src/test/fixtures.ts` — factory DTO proyek, pengadaan, cash flow, snapshot, activity log, user admin, portfolio, dan assignable user.

## Cakupan Tombol yang Diuji

| Area | Tombol / Aksi | File pengujian |
| --- | --- | --- |
| UI dasar | Default `type="button"`, explicit `submit`/`reset`, disabled, loading spinner + `aria-busy`, klik ganda diabaikan, `leadingIcon` tersembunyi saat loading | `src/components/ui/__tests__/button.test.tsx` |
| Autentikasi | **Keluar** (POST logout & redirect walau gagal), **Ganti Password** (simpan loading/error/sukses, **Batal**), **Masuk** (error kredensial & loading berhenti) | `src/components/auth/__tests__/auth-buttons.test.tsx` |
| Proyek & Anggota | **Simpan & Buka Workspace** (payload, 409, loading ganda), **Batal**, **Tambahkan** anggota (POST member, 400/409/500/timeout, loading), **Tambah Anggota**, **Keluarkan**, **Simpan Perubahan**, **Simpan Kontrak** | `src/components/dashboard/__tests__/project-member-buttons.test.tsx` |
| Pengadaan | **Simpan PO** (validasi PO RESMI, nilai, DP desimal koma, payload bersih, POST/PATCH, 400/409/500), **Batal**, **Simpan Item** anggaran (POST/PATCH, error loading), **Hapus** anggaran/PO, visibilitas tombol read-only | `src/components/projects/__tests__/procurement-buttons.test.tsx` |
| Cash Flow & Tutup Periode | **Tandai Lunas** / **Lunas** (`isPaid` true/false, error loading, periode terkunci nonaktif), **Simpan Progres** (payload & validasi kosong, tanpa aksi approval realisasi), **Bekukan Periode** (create-snapshot), **Lihat** snapshot + **Tutup**, **Buka Kembali Periode** (reopen-period), role read-only | `src/components/projects/__tests__/finance-closing-buttons.test.tsx` |
| Workspace | **Export Excel (.xlsx)** (type button, unduh `/api/projects/:id/export`, tidak mengunci tombol lain), tab workspace, kartu Activity Log khusus ADMIN | `src/components/projects/__tests__/finance-closing-buttons.test.tsx` |
| Admin | **Tambah Anggota** / **Edit** / **Simpan Perubahan** (POST/PATCH, error loading), **Nonaktifkan**/Aktifkan, **Reset Password** (konfirmasi, error, password sementara), **Salin Password**, **Tutup**, filter cepat **Hari Ini**/**Kemarin**, **Reset Filter**, **Sebelumnya**/**Berikutnya** | `src/components/admin/__tests__/admin-buttons.test.tsx` |
| Navigasi RBAC | Link **Kelola Anggota** dan **Activity Log** hanya tampil untuk `ADMIN`; tersembunyi untuk `DIREKSI`, `PIC_PROYEK`, `PM_PROYEK`, `PURCHASING`, `KEUANGAN`; **Ganti Password** dan **Keluar** bertipe button | `src/components/layout/__tests__/rbac-navigation.test.tsx` |

## Aturan Terbaru

1. **Standar tombol:** gunakan `Button` dengan default `type="button"`. Tombol submit di dalam `<form>` wajib `type="submit"`; tombol tutup/batal/salin wajib `type="button"`.
2. **Loading & error:** setiap aksi async wajib memakai guard `if (loading) return` (atau sejenis) dan melepas state loading di blok `finally`; error ditampilkan melalui `Alert`/`notify` tanpa menutup modal.
3. **Modal:** effect fokus tidak boleh bergantung pada referensi callback `onClose`; gunakan `onCloseRef` agar input tidak kehilangan fokus.
4. **Field:** gunakan `Field` dengan kontrol langsung (`Input`/`Select`/`Textarea`) agar label terasosiasi otomatis; untuk field dengan beberapa kontrol, sediakan `htmlFor`/`id` eksplisit bila perlu.
5. **RBAC UI:** link navigasi khusus admin tidak dirender untuk role non-ADMIN, dan penegakan tetap wajib di API/Server Action (bukan hanya UI).
6. **Menjalankan pengujian:**
   - Semua unit & component test: `npx vitest run`
   - Hanya folder komponen: `npx vitest run src/components`
   - Type check: `npx tsc --noEmit`
   - Build produksi: `npx next build`
7. **Lingkungan test:** file pengujian komponen memakai pragma `// @vitest-environment jsdom` di baris pertama; test engine murni tetap berjalan di environment node.

## Status Verifikasi (2026-12-16)

- `npx vitest run` ? **26 file / 253 test lulus** (termasuk suite toast global, normalisasi error API, dan error handler backend; lihat `docs/AUDIT_ERROR_FEEDBACK.md`).
- `npx tsc --noEmit` ? **lulus tanpa error**.
- `npx next build` ? **sukses** (exit code 0).

> Catatan pembaruan: tombol **Export Excel** kini mengunduh blob via `fetch` dengan loading + toast sukses/gagal; lihat `docs/AUDIT_ERROR_FEEDBACK.md` untuk standar umpan balik interaktif terbaru.
