# GELOMBANG 5 — Rencana & Catatan Implementasi

Dokumen ini merangkum eksekusi **GELOMBANG 5**: migrasi autentikasi ke
**username**, penguatan status akun, serta fitur **Super-Admin “Tambah & Kelola
Anggota”** pada `/admin/users`.

Status akhir: `npx prisma db seed` sukses, `npx tsc --noEmit` bersih,
`npx eslint src scripts prisma --max-warnings=0` bersih, `npx vitest run`
**126 test lulus (13 berkas)**, `npx next build` sukses, verifikasi
`npm run db:verify:users` **18/18 lulus**, smoke test HTTP produksi
**30/30 lulus**, smoke test alur password **21/21 lulus**, dan pemeriksaan UI
modal via headless Chrome **16/16 lulus**.

---

## 1. Skema & Migrasi `username_auth_and_superadmin`

Perubahan `prisma/schema.prisma` pada model `User`:

```prisma
model User {
  id           String     @id @default(cuid())
  username     String     @unique   // identitas login utama
  email        String?    @unique   // opsional, hanya data kontak
  name         String
  passwordHash String
  role         SystemRole @default(LAPANGAN)
  isActive     Boolean    @default(true)
  ...
}
```

Karena tabel `users` sudah berisi data, migrasi
`prisma/migrations/20261214120000_username_auth_and_superadmin/migration.sql`
melakukan **backfill aman** sebelum kolom dijadikan wajib:

1. `ADD COLUMN "username" TEXT` (nullable sementara).
2. Isi dari bagian lokal email lama (`lower(split_part(email, '@', 1))`).
3. Deduplikasi dengan sufiks `id` bila ada bentrok.
4. `SET NOT NULL` + `CREATE UNIQUE INDEX users_username_key`.
5. `email` diubah menjadi `DROP NOT NULL`.

Perintah yang dijalankan: `npx prisma migrate dev --name
username_auth_and_superadmin` lalu `npx prisma generate`.

---

## 2. Autentikasi Berbasis Username

- `src/server/auth/authenticate.ts`
  - `LoginInput` menjadi `{ username, password }`.
  - `normalizeUsername` → trim + huruf kecil (konsisten saat simpan & cari).
  - Pencarian memakai `db.user.findUnique({ where: { username } })`.
  - **`DUMMY_PASSWORD_HASH` dipertahankan**: password tetap diverifikasi walau
    username tidak ditemukan (mitigasi timing attack).
  - Pesan gagal generik: `Username atau password salah.`
  - Akun `isActive = false` ditolak dengan pesan
    `Akun Anda tidak aktif. Hubungi administrator.`
- `src/server/auth/currentUser.ts` — `AuthUser` kini membawa
  `{ id, username, email: string | null, name, role }`; `getCurrentUser`
  mengembalikan `null` bila akun dinonaktifkan (sesi lama otomatis tidak valid).
- `src/server/rbac/access.ts` — seluruh guard (`authorizeProjectAccess`,
  `authorizeGlobalAccess`) memuat `username` + status aktif.
- `POST /api/auth/login` — skema zod `{ username: 1–64 karakter, password }`.
- UI login (`src/app/login/page.tsx`, `src/components/auth/login-form.tsx`) —
  input **Username** + **Password**, quick fill 5 akun demo
  (`admin`, `direksi`, `lapangan`, `purchasing`, `keuangan`).
- Header aplikasi menampilkan `@username` (bukan email).

---

## 3. Super-Admin “Tambah & Kelola Anggota”

### Service — `src/server/services/userService.ts`

Semua fungsi ber-guard `authorizeGlobalAccess(userId, ['ADMIN'])`, memakai
`assertFieldPermissions(role, 'User', ...)`, dan menulis `ActivityLog`
(transaksional dengan mutasinya).

| Fungsi | Perilaku |
| --- | --- |
| `listAllUsers(viewerId)` | Seluruh pengguna (aktif & nonaktif) + role global, status, tanggal dibuat, dan daftar proyek yang diikuti (kode, nama, role proyek), plus penanda `isSelf`. |
| `createUser(actorId, input)` | Cukup `name`, `username`, `password`, `role`; username dinormalisasi & unik (409 bila duplikat); password di-hash bcrypt; audit `CREATE`. |
| `updateUser(actorId, userId, input)` | Ubah nama/username/role/`isActive` dan reset password opsional; audit `UPDATE` (tanpa hash password, hanya penanda `resetKredensial`). |
| `getUserStats(viewerId)` | Ringkasan total/aktif/nonaktif/admin aktif. |

Aturan murni di `src/server/services/userRules.ts`:
`evaluateAdminTransition` menolak penonaktifan atau penurunan role **ADMIN
terakhir yang aktif** (termasuk akun sendiri) dengan `409 CONFLICT`
(`reason: LAST_ACTIVE_ADMIN`) agar tidak terjadi lockout.

Validasi zod di `src/server/validation/user.ts`:
- username 3–32 karakter, diawali huruf/angka, boleh `. _ -`, otomatis lowercase;
- password minimal 8 karakter;
- nama 2–120 karakter;
- role dibatasi 5 role sistem.

### Route Handler

| Method & Path | Service | Status sukses |
| --- | --- | --- |
| `GET /api/admin/users` | `listAllUsers` | `200` |
| `POST /api/admin/users` | `createUser` | `201` |
| `PATCH /api/admin/users/[userId]` | `updateUser` | `200` |

Seluruh error memakai `toErrorResponse` baku (`401/403/404/409/422`).

### Halaman `/admin/users`

- `src/app/admin/users/page.tsx` — Server Component dengan `requireAuth`;
  role selain ADMIN melihat panel **“Akses ditolak”** (dan API tetap menolak
  `403`).
- `src/components/admin/user-management.tsx` — KPI total/aktif/admin aktif,
  tabel anggota (nama + email kontak, `@username`, role, status, proyek yang
  diikuti, tanggal dibuat), tombol **“+ Tambah Anggota”**, **Edit**, dan
  **Nonaktifkan/Aktifkan**.
- `src/components/admin/user-dialog.tsx` — modal form:
  - **Tambah**: Nama Lengkap, Username, Password, Role Global;
  - **Edit**: Nama, Username, Role Global, Status Akun, Reset Password
    (opsional), dengan validasi field inline.
- Menu **“Kelola Anggota”** di `src/components/layout/app-header.tsx` hanya
  dirender untuk `ADMIN` (desktop & mobile).

---

## 4. Seeder & Akun Demo

`prisma/seed.ts` memakai `upsert({ where: { username } })` dan mengisi email
sebagai data kontak:

| Username | Email | Role | Password |
| --- | --- | --- | --- |
| `admin` | admin@f2m.co.id | ADMIN | `f2m12345` |
| `direksi` | direksi@f2m.co.id | DIREKSI | `f2m12345` |
| `lapangan` | lapangan@f2m.co.id | LAPANGAN | `f2m12345` |
| `purchasing` | purchasing@f2m.co.id | PURCHASING | `f2m12345` |
| `keuangan` | keuangan@f2m.co.id | KEUANGAN | `f2m12345` |

`scripts/verify-gelombang2.ts` dan `scripts/verify-gelombang4.ts` disesuaikan
untuk mencari akun berdasarkan `username`.

---

## 5. Alur Lupa Password, Reset 1-Klik & Ganti Password (tanpa email)

Sistem **tidak mengirim email**. Seluruh pemulihan kredensial dilakukan oleh
Admin.

### 5.1 Halaman login — “Lupa Password?”

- `src/components/auth/login-form.tsx` menampilkan tautan **“Lupa Password?”**
  di bawah kolom password.
- Saat diklik muncul `Alert` informasi: reset password hanya dapat dilakukan
  Admin; pengguna diminta menghubungi Admin untuk memperoleh password
  sementara, lalu menggantinya melalui menu **Ganti Password** di header
  setelah login.

### 5.2 Reset password 1-klik oleh ADMIN

- Tombol **“Reset Password”** pada setiap baris tabel `/admin/users`
  (dengan konfirmasi sebelum eksekusi).
- `POST /api/admin/users/[userId]/reset-password` → `resetUserPassword()`:
  - guard `authorizeGlobalAccess(actorId, ['ADMIN'])` — role lain `403`;
  - membuat password sementara 12 karakter dengan CSPRNG `node:crypto`
    (`generateTemporaryPassword`: selalu memuat huruf besar, huruf kecil, dan
    angka; tanpa karakter ambigu `O 0 I l 1`);
  - hash bcrypt disimpan sehingga password lama langsung tidak berlaku;
  - `ActivityLog` mencatat `resetKredensial: true` dan
    `sumberReset: 'ADMIN'` (tanpa password/hash);
  - respons `{ user, temporaryPassword }` — plaintext **hanya dikirim sekali**,
    tidak pernah disimpan atau dicatat di audit.
- `src/components/admin/temporary-password-dialog.tsx` menampilkan password
  sementara dengan tombol **Salin Password** serta peringatan agar segera
  disalin dan diganti pengguna.

### 5.3 Ganti password mandiri di header

- `src/components/auth/change-password-dialog.tsx` — tombol
  **“Ganti Password”** di `app-header.tsx`, tersedia untuk semua role.
- Form: Password Saat Ini, Password Baru (minimal 8 karakter), Konfirmasi.
- `PATCH /api/auth/password` → `changeOwnPassword()`:
  - memverifikasi password saat ini (`401` bila salah);
  - menolak pemakaian ulang password lama (`422`);
  - audit `sumberReset: 'MANDIRI'` tanpa data sensitif.
- **Perbaikan lapisan modal:** `src/components/ui/modal.tsx` merender dialog dengan
  `createPortal(..., document.body)`. Header memakai `backdrop-blur`, dan
  `backdrop-filter` menjadikan header sebagai *containing block* untuk elemen
  `position: fixed`; tanpa portal, modal “Ganti Password” terjebak di area header
  dan tampil di belakang Portfolio Executive Dashboard.

---

## 6. Verifikasi

### Statis & data

```
npx prisma db seed                              # 5 akun demo, CQ = 0
npx tsc --noEmit                                # 0 error
npx eslint src scripts prisma --max-warnings=0  # bersih
npx vitest run                                  # 13 berkas, 126 test lulus
npx next build                                  # sukses
npm run db:verify                               # 17/17 (Gelombang 2)
npm run db:verify:export                        # 14/14 (Gelombang 4)
npm run db:verify:users                         # 18/18 (Gelombang 5)
```

Unit test baru:
`src/server/__tests__/userRules.test.ts` (6 test guard ADMIN terakhir),
`src/server/__tests__/userValidation.test.ts` (10 test username/password/role
global/ganti password), dan `src/server/__tests__/temporaryPassword.test.ts`
(5 test generator password sementara).

### Smoke test HTTP produksi (`next start -p 3216`) — 30/30 lulus

| Skenario | Hasil |
| --- | --- |
| Login `admin` / `f2m12345` | `200`, payload memuat `username` |
| Password salah / username tidak dikenal | `401`, pesan generik |
| `/api/auth/me` | memuat `username` |
| `/admin/users` sebagai ADMIN | `200`, halaman “Kelola Anggota” tampil |
| `GET /api/admin/users` | `200`, 5 pengguna + daftar proyek |
| DIREKSI `GET/POST /api/admin/users` | `403` |
| DIREKSI membuka `/admin/users` | halaman “Akses ditolak” |
| Tambah anggota (`Verifikasi5 `) | `201`, username menjadi `verifikasi5` |
| Username duplikat / password < 8 | `409` / `422` |
| Login anggota baru | `200` |
| PATCH role + reset password | `200`; password lama `401`, baru `200` |
| PATCH `isActive=false` | `200`; login ditolak `401` (“tidak aktif”) |
| PATCH `isActive=true` | `200`; login kembali `200` |
| ADMIN terakhir dinonaktifkan/diturunkan | `409` (`LAST_ACTIVE_ADMIN`) bila hanya tersisa satu ADMIN aktif; aturan murni diuji unit test |
| `ActivityLog` pengguna | `CREATE` + `UPDATE` tercatat, hash password tidak bocor |
| Data uji | dibersihkan setelah verifikasi |

### Smoke test alur password (`next start -p 3217`) — 21/21 lulus

| Skenario | Hasil |
| --- | --- |
| Halaman `/login` | `200`, tombol “Lupa Password?” tampil |
| Halaman `/admin/users` | tombol “Reset Password” dan header “Ganti Password” tampil |
| Reset 1-klik ADMIN | `200`, password sementara 12 karakter, password lama `401` |
| Login dengan password sementara | `200` |
| Ganti password dengan password saat ini salah | `401` |
| Ganti password mandiri | `200`; password sementara lama `401`, password baru `200` |
| Pemakaian ulang password | `422` |
| DIREKSI melakukan reset password | `403` |
| Ganti password tanpa sesi | `401` |
| Audit | bebas hash/password sementara; `sumberReset` `ADMIN` & `MANDIRI` tercatat |

### Pemeriksaan UI modal via CDP headless Chrome — 16/16 lulus

| Pemeriksaan | Hasil |
| --- | --- |
| Login browser `admin` | `200` |
| Tombol “Ganti Password” di header | tampil |
| Form modal Ganti Password | field password saat ini/baru/konfirmasi tampil |
| Posisi modal | **tidak** di dalam `<header>`, diportal langsung ke `document.body` |
| Overlay | `position: fixed`, menutup seluruh viewport |
| Lapisan | `elementFromPoint` di tengah dialog berada di dalam dialog (tidak tertutup dashboard) |
| Escape | menutup modal |
| Halaman `/admin/users` | tombol “Reset Password” & modal “Tambah Anggota” tampil di lapisan teratas |

---

## 7. Berkas Utama GELOMBANG 5

```
prisma/schema.prisma
prisma/migrations/20261214120000_username_auth_and_superadmin/migration.sql
prisma/seed.ts
src/server/auth/{authenticate,currentUser,password,index}.ts
src/server/rbac/{access,constants}.ts
src/server/validation/user.ts
src/server/services/{userService,userRules,projectService,index}.ts
src/server/__tests__/{userRules,userValidation,temporaryPassword}.test.ts
src/app/api/admin/users/route.ts
src/app/api/admin/users/[userId]/route.ts
src/app/api/admin/users/[userId]/reset-password/route.ts
src/app/api/auth/login/route.ts
src/app/api/auth/password/route.ts
src/app/admin/users/page.tsx
src/components/admin/{user-management,user-dialog,temporary-password-dialog}.tsx
src/components/auth/{login-form,change-password-dialog}.tsx
src/components/ui/modal.tsx
src/components/layout/app-header.tsx
src/components/projects/{member-dialog,master-tab}.tsx
src/app/login/page.tsx
scripts/verify-gelombang2.ts
scripts/verify-gelombang4.ts
scripts/verify-gelombang5.ts
```

GELOMBANG 5 + alur lupa/ganti password selesai dan terverifikasi.
