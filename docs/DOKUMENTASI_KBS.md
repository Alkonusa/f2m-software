# Dokumentasi Sistem KBS — Kas Proyek Mingguan

Dokumen ini menjelaskan detail sistem **KBS (Kas Proyek Mingguan)** berdasarkan implementasi aktual di repository ini (`kbs-alur-kas`).

Sumber acuan utama:

- Spesifikasi/prompt: `promp_kbs.md`
- Skema DB: `prisma/schema.prisma`
- Logika domain murni: `src/core/engine/alur-kas/alur-kas.ts`
- Server actions/flow: `src/app/actions.ts`, `src/app/master/actions.ts`, `src/app/login/actions.ts`
- Auth/RBAC: `src/lib/auth.ts`, `src/lib/role.ts`, `src/middleware.ts`
- Seed demo: `prisma/seed.ts`

---

## 1. Ringkasan Sistem

**Kas Proyek Mingguan (KBS)** adalah modul standalone untuk mengelola pengajuan kas mingguan proyek konstruksi/operasional proyek.

Fungsi utama:

- Admin Proyek membuat pengajuan kas mingguan (per proyek, per tanggal pengajuan) berisi beberapa baris rincian pengeluaran.
- Keuangan memeriksa setiap baris (setuju/tolak) dan menentukan sumber transfer untuk baris yang disetujui.
- QS memeriksa hasil cek Keuangan (read-only) lalu menyetujui / tidak menyetujui pengajuan secara keseluruhan.
- Direksi memberikan persetujuan akhir.
- Pengajuan yang disetujui Direksi masuk rekap dan dapat diekspor ke CSV.

### Prinsip isolasi modul

Modul ini **berdiri sendiri**:

- Tidak membaca/menulis/berelasi ke modul PO, `PoPaymentTerm`, budget, Cash In, Cash Out, atau Snapshot.
- Master proyek adalah master modul KBS sendiri (`CashFlowProject`), bukan proyek modul lain.
- Yang dipakai bersama hanya infrastruktur aplikasi umum (auth sesi, RBAC, activity log modul ini, util error/UI).
- Tabel DB modul ini memakai prefix `CashFlow*`.

---

## 2. Stack & Arsitektur Teknis

| Komponen         | Teknologi                                                                  |
| ---------------- | -------------------------------------------------------------------------- |
| Framework        | Next.js 15 (App Router), React 19, TypeScript                              |
| Database         | PostgreSQL                                                                 |
| ORM              | Prisma (`@prisma/client`)                                                  |
| Validasi         | Zod                                                                        |
| Perhitungan uang | `decimal.js` (nominal disimpan `Decimal(18,2)`)                            |
| Tanggal          | `date-fns` + locale `id`                                                   |
| Auth             | Session cookie httpOnly + token hash SHA-256 di DB, password hash `scrypt` |
| Deploy           | Docker image + `docker-compose.yml` (service `db` + `app`)                 |
| Test             | Vitest (`src/core/engine/alur-kas/alur-kas.test.ts`)                       |

Struktur penting:

```text
src/
  app/                        # route Next.js (UI + server actions)
    actions.ts                # action bisnis alur kas (buat, cek keuangan, QS, direksi)
    api/rekap/export/route.ts # endpoint export CSV rekap
    baru/                     # form pengajuan baru (Admin Proyek)
    daftar/                   # daftar + detail pengajuan
    qs/                       # antrean + detail pemeriksaan QS
    rekap/                    # rekap disetujui direksi + export
    master/                   # master proyek & akun (Superadmin)
    login/                    # login/logout
  core/engine/alur-kas/       # logika domain murni (tanpa React/Next/Prisma)
  lib/                        # auth, role/rbac, db, format, errors, password
prisma/
  schema.prisma               # skema DB
  seed.ts                     # seed data demo
```

---

## 3. Alur Proses (Workflow)

### 3.1 State Machine Status Pengajuan

Status utama (`CashFlowStatus`):

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Admin simpan draft
    [*] --> MENUNGGU_KEUANGAN: Admin ajukan ke Keuangan
    DRAFT --> MENUNGGU_KEUANGAN: (draft belum diimplementasikan sebagai lanjut submit; draft dibuat terpisah)

    MENUNGGU_KEUANGAN --> DITOLAK_KEUANGAN: Keuangan simpan hasil cek & SEMUA baris ditolak
    MENUNGGU_KEUANGAN --> MENUNGGU_KEUANGAN: Keuangan simpan hasil cek (ada yang disetujui), belum diajukan ke QS
    MENUNGGU_KEUANGAN --> DIAJUKAN_QS: Keuangan klik Ajukan ke QS (ada baris disetujui)

    DIAJUKAN_QS --> TIDAK_DISETUJUI_QS: QS tidak setujui
    DIAJUKAN_QS --> DISETUJUI_QS: QS setujui

    DISETUJUI_QS --> DISETUJUI_DIREKSI: Direksi approve

    DITOLAK_KEUANGAN --> [*]
    TIDAK_DISETUJUI_QS --> [*]
    DISETUJUI_DIREKSI --> [*]
```

Catatan implementasi penting:

- **Draft** (`DRAFT`): disimpan tanpa nomor pengajuan (`number = null`), belum terkirim. Saat ini tidak ada alur "edit/submit draft" lanjutan di UI; draft hanya tercatat di daftar.
- **Nomor pengajuan** (`AKP-000001`) diterbitkan **hanya saat diajukan ke Keuangan** (mode `ajukan`), dialokasi atomik lewat tabel counter dalam transaksi DB.
- Dari `MENUNGGU_KEUANGAN`, Keuangan bisa menyimpan hasil cek berkali-kali sebelum meneruskan ke QS. Simpan hasil cek:
  - jika ada minimal 1 baris disetujui: status tetap `MENUNGGU_KEUANGAN`, sistem menampilkan panel "Hasil Pengecekan Keuangan" (`?hasil=1`) dan tombol **Ajukan ke QS**.
  - jika semua baris ditolak: status menjadi `DITOLAK_KEUANGAN` (akhir).
- **Ajukan ke QS** hanya bisa jika status masih `MENUNGGU_KEUANGAN` dan ada baris berkeputusan `DISETUJUI`.
- Setelah `DIAJUKAN_QS`, data terkunci untuk Keuangan (read-only). QS memutuskan keseluruhan pengajuan.
- **Approve Direksi** hanya dari status `DISETUJUI_QS` menjadi `DISETUJUI_DIREKSI` (satu klik, tanpa tahap tolak/transfer tambahan).
- Hanya `DISETUJUI_DIREKSI` yang masuk rekap.

### 3.2 Status & Makna

| Status               | Label UI                        | Makna                                        | Aktor/Langkah berikutnya                                                   |
| -------------------- | ------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------- |
| `DRAFT`              | Draft                           | Draft admin, belum bernomor, belum terkirim  | (tersimpan; belum ada flow submit draft)                                   |
| `MENUNGGU_KEUANGAN`  | Menunggu Keuangan               | Sudah diajukan/menunggu pemeriksaan Keuangan | Keuangan cek per baris, simpan, lalu ajukan ke QS / berakhir ditolak semua |
| `DITOLAK_KEUANGAN`   | Ditolak Keuangan                | Semua baris ditolak Keuangan                 | Akhir                                                                      |
| `DIAJUKAN_QS`        | Di QS — Menunggu Persetujuan    | Diteruskan ke QS, terkunci untuk Keuangan    | QS setujui / tidak setujui                                                 |
| `TIDAK_DISETUJUI_QS` | Tidak Disetujui QS              | QS menolak pengajuan                         | Akhir (koreksi via WA di luar sistem)                                      |
| `DISETUJUI_QS`       | Disetujui QS — Menunggu Direksi | QS setuju, menunggu approve akhir            | Direksi approve                                                            |
| `DISETUJUI_DIREKSI`  | Disetujui Direksi               | Final disetujui, masuk rekap                 | Rekap / export CSV                                                         |

### 3.3 Keputusan Per Baris (Level Item)

Keputusan Keuangan per baris (`CashFlowDecision`, nullable di item):

- `null` = Belum Dicek
- `DISETUJUI`
- `DITOLAK`

Aturan:

- Baris `DISETUJUI` **wajib** punya `sumberTransfer`.
- Baris `DITOLAK` sumber transfer dikosongkan (`null`).
- Baris ditolak ditampilkan tercoret di detail dan **tidak ikut** total disetujui, subtotal per sumber, payload ke QS, maupun rekap.
- Validasi form Keuangan (`financeReviewSchema`): tidak boleh simpan jika belum ada keputusan sama sekali; baris yang disetujui harus punya sumber transfer valid.

### 3.4 Sumber Transfer

Enum tetap (`TransferSource` / label UI):

| Enum DB     | Label UI              |
| ----------- | --------------------- |
| `SMEP`      | Transfer by SMEP      |
| `BU_LULUK`  | Transfer by Bu Luluk  |
| `BU_REGINA` | Transfer by Bu Regina |
| `KANTOR`    | Transfer by Kantor    |

Sumber transfer dipilih **per baris** oleh Keuangan saat menyetujui baris.

### 3.5 Alur End-to-End per Peran

1. **Superadmin** menyiapkan master data: membuat proyek, membuat akun, menugaskan Admin Proyek ke proyek, dan mengisi slot anggota proyek (QS/Keuangan/Direksi).
2. **Admin Proyek** login → buka **Pengajuan Baru** → pilih proyek (hanya proyek yang ditugaskan) + tanggal + isi baris keterangan/nominal → **Ajukan ke Keuangan** (atau Simpan Draft).
3. Sistem membuat `CashFlowSubmission` + `CashFlowItem`, mencatat history & activity log. Jika diajukan: nomor AKP dialokasikan atomik.
4. **Keuangan** login → buka antrean/detail pengajuan status `MENUNGGU_KEUANGAN` → set keputusan per baris + sumber transfer untuk yang disetujui → **Simpan Hasil Pengecekan**.
5. Jika ada baris disetujui, Keuangan review panel hasil cek lalu klik **Ajukan ke QS**. Jika semua ditolak, pengajuan langsung berakhir `DITOLAK_KEUANGAN`.
6. **QS** login → buka antrean QS (`DIAJUKAN_QS`) → lihat detail read-only (hanya baris disetujui) → isi catatan opsional → **Setujui** / **Tidak Setujui**.
7. Jika disetujui QS, status `DISETUJUI_QS`. **Direksi** login → buka Daftar Pengajuan / detail → klik **Approve ke Direksi**.
8. Status menjadi `DISETUJUI_DIREKSI`, masuk **Rekap**. Direksi/Superadmin dapat filter tanggal dan export CSV.

### 3.6 Diagram Alur Operasional (Ringkas)

```text
[Superadmin]
  |- kelola proyek
  |- kelola akun
  |- assign admin proyek & anggota (QS/Keuangan/Direksi) per proyek
        |
        v
[Admin Proyek] --buat/ajukan pengajuan--> (DRAFT / MENUNGGU_KEUANGAN)
                                                |
                                                v
                                        [Keuangan cek per baris]
                                          |                |
                                 semua ditolak      ada yg disetujui
                                          |                |
                                          v                v
                                 DITOLAK_KEUANGAN    (simpan hasil cek)
                                                           |
                                                    Ajukan ke QS
                                                           |
                                                           v
                                                     DIAJUKAN_QS
                                                           |
                                                     [QS review RO]
                                                     /            \
                                              Tidak Setujui     Setujui
                                                   |               |
                                                   v               v
                                         TIDAK_DISETUJUI_QS   DISETUJUI_QS
                                                                   |
                                                            [Direksi Approve]
                                                                   |
                                                                   v
                                                         DISETUJUI_DIREKSI
                                                                   |
                                                                   v
                                                            Rekap + Export CSV
```

---

## 4. Skema Database

Sumber: `prisma/schema.prisma` (PostgreSQL).

### 4.1 Enum

#### `CashFlowStatus`

- `DRAFT`
- `MENUNGGU_KEUANGAN`
- `DITOLAK_KEUANGAN`
- `DIAJUKAN_QS`
- `TIDAK_DISETUJUI_QS`
- `DISETUJUI_QS`
- `DISETUJUI_DIREKSI`

#### `CashFlowDecision`

- `DISETUJUI`
- `DITOLAK`

#### `TransferSource`

- `SMEP`
- `BU_LULUK`
- `BU_REGINA`
- `KANTOR`

#### `CashFlowRole`

- `SUPERADMIN`
- `ADMIN_PROYEK`
- `KEUANGAN`
- `QS`
- `DIREKSI`

### 4.2 Tabel / Model

#### `CashFlowProject` (master proyek modul KBS)

| Kolom       | Tipe              | Keterangan  |
| ----------- | ----------------- | ----------- |
| `id`        | String (cuid, PK) | ID proyek   |
| `name`      | String (unique)   | Nama proyek |
| `createdAt` | DateTime          | Waktu buat  |

Relasi:

- 1 project punya banyak `submissions`
- 1 project punya banyak `members` (`CashFlowProjectMember`)
- 1 project punya banyak `admins` (`CashFlowProjectAdmin`)

#### `CashFlowAccount` (akun pengguna)

| Kolom          | Tipe                   | Keterangan                                      |
| -------------- | ---------------------- | ----------------------------------------------- |
| `id`           | String (cuid, PK)      | ID akun                                         |
| `name`         | String (unique)        | Nama tampil                                     |
| `username`     | String (unique)        | Username login (disimpan lowercase saat create) |
| `passwordHash` | String                 | Hash password `scrypt` format `salt:hash`       |
| `role`         | `CashFlowRole`         | Role global akun                                |
| `active`       | Boolean (default true) | Status aktif; nonaktif memblok login/sesi       |
| `createdAt`    | DateTime               | Waktu buat                                      |

Relasi:

- sessions, members, adminOf, createdSubmissions.

#### `CashFlowSession` (sesi login)

| Kolom       | Tipe              | Keterangan                                            |
| ----------- | ----------------- | ----------------------------------------------------- |
| `id`        | String (cuid, PK) | ID sesi                                               |
| `accountId` | String (FK)       | Pemilik sesi                                          |
| `tokenHash` | String (unique)   | SHA-256 hash token cookie (token asli tidak disimpan) |
| `expiresAt` | DateTime          | Kedaluwarsa (30 hari)                                 |
| `createdAt` | DateTime          | Waktu buat                                            |

Catatan:

- `onDelete: Cascade` ke account.
- Index: `accountId`.

#### `CashFlowProjectMember` (anggota pelaksana per proyek)

| Kolom       | Tipe           | Keterangan                                        |
| ----------- | -------------- | ------------------------------------------------- |
| `projectId` | String (FK)    | Proyek                                            |
| `accountId` | String (FK)    | Akun anggota                                      |
| `role`      | `CashFlowRole` | Slot peran anggota (praktik: QS/KEUANGAN/DIREKSI) |

Constraint/index:

- Unique: `(projectId, accountId)`
- Index: `accountId`
- `onDelete: Cascade` untuk project/account.

#### `CashFlowProjectAdmin` (admin proyek per proyek)

| Kolom       | Tipe        | Keterangan        |
| ----------- | ----------- | ----------------- |
| `projectId` | String (FK) | Proyek            |
| `accountId` | String (FK) | Akun admin proyek |

Constraint/index:

- Unique: `(projectId, accountId)`
- Index: `accountId`
- `onDelete: Cascade`.

#### `CashFlowSubmission` (header pengajuan)

| Kolom         | Tipe                               | Keterangan                                |
| ------------- | ---------------------------------- | ----------------------------------------- |
| `id`          | String (cuid, PK)                  | ID pengajuan                              |
| `number`      | String? (unique)                   | Nomor `AKP-xxxxxx`; `null` saat draft     |
| `projectId`   | String (FK)                        | Proyek tujuan                             |
| `createdById` | String? (FK)                       | Akun pembuat (set null jika akun dihapus) |
| `date`        | Date (`@db.Date`)                  | Tanggal pengajuan (diinput admin)         |
| `status`      | `CashFlowStatus` (default `DRAFT`) | Status alur                               |
| `qsNote`      | String (default `""`)              | Catatan QS opsional                       |
| `createdAt`   | DateTime                           | Dasar urut daftar terbaru->terlama        |
| `updatedAt`   | DateTime                           | Auto update                               |

Relasi:

- items, history, activityLog.

Index:

- `status`, `createdAt`.

#### `CashFlowItem` (baris rincian pengajuan)

| Kolom            | Tipe                | Keterangan                             |
| ---------------- | ------------------- | -------------------------------------- |
| `id`             | String (cuid, PK)   | ID item                                |
| `submissionId`   | String (FK)         | Header pengajuan                       |
| `keterangan`     | String              | Uraian pengeluaran                     |
| `nominal`        | Decimal(18,2)       | Nominal Rupiah (> 0)                   |
| `keputusan`      | `CashFlowDecision`? | Keputusan Keuangan per baris           |
| `sumberTransfer` | `TransferSource`?   | Sumber transfer (wajib jika disetujui) |
| `urutan`         | Int (default 0)     | Urutan baris                           |

Catatan:

- `onDelete: Cascade` ke submission.
- Index: `submissionId`.

#### `CashFlowHistory` (riwayat status/kejadian)

| Kolom          | Tipe                   | Keterangan         |
| -------------- | ---------------------- | ------------------ |
| `id`           | String (cuid, PK)      | ID history         |
| `submissionId` | String (FK)            | Pengajuan terkait  |
| `text`         | String                 | Deskripsi kejadian |
| `at`           | DateTime (default now) | Waktu kejadian     |

#### `CashFlowCounter` (counter nomor pengajuan)

| Kolom | Tipe                | Keterangan          |
| ----- | ------------------- | ------------------- |
| `id`  | Int (PK, default 1) | Single-row counter  |
| `seq` | Int (default 0)     | Nomor urut terakhir |

Dipakai untuk alokasi nomor atomik:

- `INSERT ... ON CONFLICT (id) DO NOTHING`
- `UPDATE ... SET seq = seq + 1 ... RETURNING seq` dalam transaksi yang sama dengan pembuatan submission.

#### `CashFlowActivityLog` (audit log modul)

| Kolom          | Tipe                  | Keterangan                                             |
| -------------- | --------------------- | ------------------------------------------------------ |
| `id`           | String (cuid, PK)     | ID log                                                 |
| `submissionId` | String? (FK)          | Pengajuan terkait (nullable)                           |
| `actorRole`    | String                | Role aktor saat aksi                                   |
| `actorId`      | String?               | ID akun aktor                                          |
| `action`       | String                | Kode aksi (mis. `SUBMISSION_SUBMITTED`, `QS_APPROVED`) |
| `detail`       | String (default `""`) | Detail tambahan                                        |
| `at`           | DateTime              | Waktu aksi                                             |

Index: `submissionId`.

### 4.3 Relasi Utama (ER ringkas)

```text
CashFlowAccount 1---N CashFlowSession
CashFlowAccount 1---N CashFlowProjectAdmin N---1 CashFlowProject
CashFlowAccount 1---N CashFlowProjectMember N---1 CashFlowProject
CashFlowAccount 1---N CashFlowSubmission (createdBy, optional)

CashFlowProject 1---N CashFlowSubmission
CashFlowSubmission 1---N CashFlowItem
CashFlowSubmission 1---N CashFlowHistory
CashFlowSubmission 1---N CashFlowActivityLog

CashFlowCounter (single row) -> generate nomor AKP
```

### 4.4 Catatan Integritas / Perilaku Data

- Nominal uang memakai `Decimal(18,2)`; kalkulasi di aplikasi memakai `decimal.js`.
- `number` unik dan hanya terisi saat submit ke Keuangan.
- Hapus project diblokir jika project sudah punya submission (`deleteProject`).
- `createdById` pada submission `SetNull` jika akun dihapus (riwayat submission tetap ada).
- Item/history/activity log cascade delete saat submission dihapus.
- Session dihapus saat logout, saat reset password akun, dan saat akun dinonaktifkan.

---

## 5. RBAC (Role-Based Access Control)

### 5.1 Model RBAC

RBAC memakai kombinasi:

1. **Role global akun** (`CashFlowRole` pada `CashFlowAccount`)
2. **Penugasan per proyek**:
   - `CashFlowProjectAdmin` untuk role `ADMIN_PROYEK`
   - `CashFlowProjectMember` untuk anggota pelaksana proyek (slot role: QS/Keuangan/Direksi)
3. **Guard status pengajuan** (state-based access): aksi hanya valid pada status tertentu.

### 5.2 Mekanisme Autentikasi

- Login: username + password (`/login`, server action `loginAction`).
- Password diverifikasi dengan `scrypt` (`src/lib/password.ts`).
- Session:
  - token random 32 byte (`base64url`) disimpan di cookie httpOnly `kbs_session`.
  - DB hanya menyimpan `tokenHash` (SHA-256), bukan token asli.
  - masa berlaku 30 hari (`SESSION_DAYS = 30`).
- Logout: sesi DB dihapus + cookie dihapus.
- Middleware (`src/middleware.ts`):
  - guard kasar di edge: jika tidak ada cookie sesi, redirect ke `/login?next=...`.
  - pengecualian matcher: asset Next.js, favicon, dan `api/rekap/export` (route export tetap cek auth sendiri).
- Validasi penuh (sesi valid, belum expired, akun aktif, role) dilakukan di server component/server action.

### 5.3 Otorisasi (Guard)

Fungsi utama (`src/lib/role.ts`):

- `getAccount()` / `getRole()`: ambil akun/role dari sesi.
- `requireRole(...allowed)`: wajib login dan role termasuk yang diizinkan; jika tidak, redirect `/login` atau `forbidden`.
- `requireAccount(...allowed)`: seperti `requireRole` tapi juga mengembalikan akun.
- `projectIdsForAdmin(accountId)`: daftar projectId tempat akun jadi Admin Proyek.
- `projectIdsForMember(accountId, role)`: daftar projectId tempat akun terdaftar sebagai member role tersebut.
- `visibleProjectIds(account)`: scope visibilitas data daftar.
- `assertProjectAccess(account, projectId)`: guard akses aksi/detail terhadap project tertentu.

### 5.4 Aturan Scope Akses Proyek

#### `visibleProjectIds(account)`

- `SUPERADMIN` → `null` (tidak dibatasi; lihat semua).
- `ADMIN_PROYEK` → array projectId dari `CashFlowProjectAdmin` (bisa kosong).
- `KEUANGAN/QS/DIREKSI` → array projectId dari `CashFlowProjectMember` untuk role tersebut; **jika kosong, return `null` (tidak dibatasi / global)**.

Implikasi: member KEUANGAN/QS/DIREKSI yang belum ditugaskan ke project manapun dapat melihat data global (sesuai implementasi saat ini). Admin Proyek yang belum ditugaskan tidak melihat project.

#### `assertProjectAccess(account, projectId)`

- `SUPERADMIN` → lolos.
- `ADMIN_PROYEK` → harus ada row di `CashFlowProjectAdmin` untuk `(projectId, accountId)`, jika tidak `forbidden`.
- `KEUANGAN/QS/DIREKSI`:
  - cek apakah project punya slot member untuk role tersebut (`slotFilled`).
  - jika **tidak ada slot terisi** untuk role itu di project: akses **diizinkan** (role global tetap boleh).
  - jika slot ada tapi akun bukan member slot tsb: `forbidden`.

### 5.5 Matriks Akses Fitur (Implementasi)

| Fitur / Aksi                                    |     SUPERADMIN |          ADMIN_PROYEK |                   KEUANGAN |                         QS |                    DIREKSI |
| ----------------------------------------------- | -------------: | --------------------: | -------------------------: | -------------------------: | -------------------------: |
| Login/logout                                    |             Ya |                    Ya |                         Ya |                         Ya |                         Ya |
| Lihat Master Proyek / Akun (`/master*`)         |             Ya |                 Tidak |                      Tidak |                      Tidak |                      Tidak |
| CRUD proyek + assignment + akun                 |             Ya |                 Tidak |                      Tidak |                      Tidak |                      Tidak |
| Buat pengajuan (`/baru`, `createSubmission`)    |          Tidak |                    Ya |                      Tidak |                      Tidak |                      Tidak |
| Lihat daftar pengajuan (`/daftar`)              |    Ya (global) | Ya (project assigned) | Ya (scoped/member/global*) | Ya (scoped/member/global*) | Ya (scoped/member/global*) |
| Simpan hasil cek Keuangan (`saveFinanceReview`) |          Tidak |                 Tidak |                         Ya |                      Tidak |                      Tidak |
| Ajukan ke QS (`forwardToQs`)                    |          Tidak |                 Tidak |                         Ya |                      Tidak |                      Tidak |
| Lihat antrean/detail QS (`/qs`)                 | Ya (view-only) |              Redirect |                   Redirect |                         Ya |                   Redirect |
| Keputusan QS (`qsDecide`)                       |          Tidak |                 Tidak |                      Tidak |                         Ya |                      Tidak |
| Approve Direksi (`approveDireksi`)              |          Tidak |                 Tidak |                      Tidak |                      Tidak |                         Ya |
| Lihat Rekap (`/rekap`)                          |             Ya |              Redirect |                   Redirect |                   Redirect |                         Ya |
| Export CSV rekap (`/api/rekap/export`)          |             Ya |           Tidak (403) |                Tidak (403) |                Tidak (403) |                         Ya |

\* "global" untuk KEUANGAN/QS/DIREKSI berlaku bila akun belum punya assignment member pada project manapun (sesuai `visibleProjectIds`). Aksi pada project tertentu tetap lewat `assertProjectAccess`.

### 5.6 Guard Status (State-Based)

Selain role, aksi dibatasi status:

- `saveFinanceReview`: hanya saat `MENUNGGU_KEUANGAN`
- `forwardToQs`: hanya saat `MENUNGGU_KEUANGAN` dan ada baris disetujui
- `qsDecide`: hanya saat `DIAJUKAN_QS`
- `approveDireksi`: hanya saat `DISETUJUI_QS`

Jika status tidak sesuai, sistem mengembalikan konflik (`409`) dengan pesan "Status pengajuan sudah berubah/tidak sesuai tahap ini."

---

## 6. Role & Tanggung Jawab

## 6.1 SUPERADMIN

**Tujuan peran:** mengelola master data dan kontrol akses modul KBS.

**Tanggung jawab utama:**

- Mengelola master proyek KBS (buat, ubah nama, hapus bila belum ada pengajuan).
- Mengelola akun pengguna (buat akun, set aktif/nonaktif, reset password).
- Menetapkan penugasan akses proyek:
  - memilih Admin Proyek per proyek (bisa banyak akun).
  - memilih anggota proyek untuk slot QS, Keuangan, Direksi per proyek.
- Memantau rekap dan melakukan export CSV (akses rekap disediakan).

**Batasan/penguard:**

- Tidak bisa menonaktifkan akun SUPERADMIN.
- Tidak bisa menghapus proyek yang sudah memiliki pengajuan.
- Bisa melihat antrean QS (mode lihat), tetapi **tidak bisa** memberi keputusan QS (`qsDecide` khusus role QS).
- Tidak menjalankan aksi alur operasional pengajuan (buat/cek keuangan/forward QS/approve direksi) kecuali yang memang disediakan oleh UI/aksi; implementasi aksi alur utama dibatasi ke role operasional terkait.

**Navigasi default:** `/master` (Master Proyek, Akun, Rekap).

## 6.2 ADMIN_PROYEK

**Tujuan peran:** membuat dan mengajukan kas mingguan untuk proyek yang menjadi tanggung jawabnya.

**Tanggung jawab utama:**

- Membuat pengajuan kas mingguan per proyek yang ditugaskan.
- Mengisi tanggal pengajuan dan baris rincian (keterangan + nominal).
- Menyimpan sebagai **Draft** atau **Ajukan ke Keuangan**.
- Memantau daftar/status pengajuan proyeknya.

**Batasan/penguard:**

- Hanya bisa membuat pengajuan untuk proyek tempat akun terdaftar di `CashFlowProjectAdmin`.
- Jika belum ditugaskan ke proyek mana pun, form pengajuan menampilkan pesan untuk menghubungi Superadmin.
- Tidak bisa memeriksa baris Keuangan, tidak bisa memutuskan QS, tidak bisa approve Direksi.
- Tidak bisa mengakses halaman master/rekap.
- Tombol **Edit (nanti)** ada di UI tetapi belum berfungsi (placeholder).

**Navigasi default:** `/daftar` (menu: Pengajuan Baru, Daftar Pengajuan).

## 6.3 KEUANGAN

**Tujuan peran:** memverifikasi rincian pengajuan dan menentukan kelayakan per baris serta sumber dana transfer.

**Tanggung jawab utama:**

- Memeriksa pengajuan berstatus `MENUNGGU_KEUANGAN`.
- Menetapkan keputusan per baris: **Setujui / Tolak / Belum Dicek**.
- Memilih **Keterangan Transfer** untuk setiap baris yang disetujui.
- Menyimpan hasil pengecekan.
- Meneruskan pengajuan ke QS jika ada baris yang disetujui.
- Menyelesaikan pengajuan sebagai `DITOLAK_KEUANGAN` bila semua baris ditolak (otomatis saat simpan hasil cek).

**Batasan/penguard:**

- Hanya bisa memproses pengajuan yang masih `MENUNGGU_KEUANGAN`.
- Tidak bisa menyetujui baris tanpa memilih sumber transfer.
- Tidak bisa menyimpan jika belum ada keputusan sama sekali.
- Tidak bisa mengubah pengajuan setelah diteruskan ke QS (`DIAJUKAN_QS` terkunci).
- Akses project dibatasi oleh assignment/member rule (`assertProjectAccess`).

**Navigasi default:** `/daftar?status=MENUNGGU_KEUANGAN` (menu: Antrean Keuangan, Semua Pengajuan).

## 6.4 QS

**Tujuan peran:** melakukan pemeriksaan akhir sisi QS terhadap hasil cek Keuangan.

**Tanggung jawab utama:**

- Melihat antrean pengajuan status `DIAJUKAN_QS`.
- Memeriksa detail read-only (hanya baris yang disetujui Keuangan + subtotal per sumber).
- Memberi keputusan keseluruhan: **Setujui** atau **Tidak Setujui**.
- Menambahkan catatan singkat opsional (maks. 500 karakter) yang dicatat ke riwayat.

**Batasan/penguard:**

- Hanya role QS yang bisa memberi keputusan (`qsDecide`).
- QS tidak bisa mengubah nominal/keterangan/sumber transfer/keputusan per baris.
- Koreksi rinci disampaikan di luar sistem (via WA), bukan fitur komentar dalam sistem.
- Keputusan hanya valid saat status `DIAJUKAN_QS`.
- Akses project dibatasi oleh assignment/member rule.

**Navigasi default:** `/qs` (menu: Pemeriksaan QS, Daftar Pengajuan).

## 6.5 DIREKSI

**Tujuan peran:** memberikan persetujuan akhir atas pengajuan yang sudah disetujui QS.

**Tanggung jawab utama:**

- Memantau pengajuan berstatus `DISETUJUI_QS`.
- Melakukan **Approve ke Direksi** (satu klik) untuk memfinalkan pengajuan.
- Melihat rekap pengajuan yang sudah disetujui Direksi.
- Menggunakan filter tanggal dan export CSV rekap.

**Batasan/penguard:**

- Hanya bisa approve saat status `DISETUJUI_QS`.
- Tidak ada aksi tolak Direksi, tidak ada ubah nominal, tidak ada tahap transfer/bukti transfer di sistem.
- Akses export CSV hanya untuk DIREKSI dan SUPERADMIN.
- Akses project dibatasi oleh assignment/member rule.

**Navigasi default:** `/daftar` (menu: Daftar Pengajuan, Rekap & Export).

---

## 7. Halaman / Route & Perilaku

| Route               | Akses                           | Fungsi                                                                                                                                                       |
| ------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/`                 | semua (sesudah login diarahkan) | Redirect ke `ROLE_HOME` sesuai role; jika belum login ke `/login`                                                                                            |
| `/login`            | publik (tanpa sesi)             | Form login username/password                                                                                                                                 |
| `/baru`             | `ADMIN_PROYEK`                  | Form pengajuan baru (proyek assigned saja)                                                                                                                   |
| `/daftar`           | login (sesuai scope)            | Daftar pengajuan + filter status/proyek + aksi approve Direksi pada row `DISETUJUI_QS`                                                                       |
| `/daftar/[id]`      | login (sesuai scope)            | Detail pengajuan; mode form Keuangan saat `MENUNGGU_KEUANGAN` + role Keuangan; panel hasil cek; tombol ajukan QS; tombol approve direksi saat `DISETUJUI_QS` |
| `/qs`               | `QS`, `SUPERADMIN` (view)       | Antrean QS (status `DIAJUKAN_QS`)                                                                                                                            |
| `/qs/[id]`          | `QS`, `SUPERADMIN` (view)       | Detail QS read-only + form keputusan QS (hanya QS aktif)                                                                                                     |
| `/rekap`            | `DIREKSI`, `SUPERADMIN`         | Rekap `DISETUJUI_DIREKSI`, filter tanggal, detail, export CSV, placeholder Excel/PDF                                                                         |
| `/master`           | `SUPERADMIN`                    | Master proyek + assignment admin/anggota                                                                                                                     |
| `/master/[id]`      | `SUPERADMIN`                    | Edit proyek & assignment                                                                                                                                     |
| `/master/akun`      | `SUPERADMIN`                    | Kelola akun (buat, aktif/nonaktif, reset password)                                                                                                           |
| `/api/rekap/export` | `DIREKSI`, `SUPERADMIN`         | Download CSV rekap (BOM UTF-8, delimiter `;`, CRLF)                                                                                                          |

---

## 8. Aturan Bisnis Penting

- **Satu pengajuan = satu proyek + satu tanggal pengajuan** yang ditentukan admin (konsep mingguan tidak divalidasi rentang kalender oleh sistem).
- **Minimal 1 baris**; setiap baris wajib keterangan dan nominal > 0.
- **Draft**: disimpan tanpa nomor, status `DRAFT`.
- **Submit**: nomor `AKP-xxxxxx` dialokasikan atomik, status awal `MENUNGGU_KEUANGAN`, history + activity log dicatat.
- **Pengecekan Keuangan** disimpan per baris; bisa diubah sebelum diajukan ke QS.
- **Semua baris ditolak** oleh Keuangan => status akhir `DITOLAK_KEUANGAN`.
- **Ajukan ke QS** hanya jika ada baris disetujui.
- **QS read-only** terhadap isi baris; keputusan berlaku untuk keseluruhan pengajuan.
- **Direksi approve** satu klik dari `DISETUJUI_QS` => `DISETUJUI_DIREKSI`.
- **Rekap** hanya berisi `DISETUJUI_DIREKSI`; total rekap = total baris disetujui.
- **Audit trail**: setiap aksi penting menulis `CashFlowHistory` dan `CashFlowActivityLog` dalam transaksi yang sama (untuk action utama).

---

## 9. Export CSV Rekap

Endpoint: `GET /api/rekap/export?from=YYYY-MM-DD&to=YYYY-MM-DD`

Aturan (sesuai spec §8 / implementasi):

- Sumber data: submission status `DISETUJUI_DIREKSI` (terfilter tanggal jika ada).
- Nama file: `rekap-kas-disetujui-direksi.csv`.
- Encoding: UTF-8 dengan BOM (`\ufeff`) agar aman dibuka Excel.
- Delimiter: `;`
- Semua nilai dikutip (`"`), escape kutip ganda digandakan.
- Line ending: CRLF.
- Kolom:
  1. Nomor Pengajuan
  2. Tanggal Pengajuan
  3. Proyek
  4. Total Disetujui
  5. Transfer by SMEP
  6. Transfer by Bu Luluk
  7. Transfer by Bu Regina
  8. Transfer by Kantor
- Nilai nominal diekspor angka 2 desimal (`toFixed(2)`), subtotal per sumber dihitung dari baris disetujui.

Catatan: Export Excel/PDF di UI masih **placeholder** (belum menghasilkan file).

---

## 10. Keamanan & Operasional

- **Password**: hash `scrypt` (Node crypto), verifikasi dengan `timingSafeEqual`.
- **Session token**: random, hanya hash SHA-256 yang disimpan di DB.
- **Cookie sesi**: `httpOnly`, `sameSite: "lax"`, `path=/`, max-age 30 hari.
- **Nonaktif akun**: akun nonaktif tidak bisa login; saat dinonaktifkan sesi akun dihapus.
- **Reset password**: password diupdate dan semua sesi akun dicabut.
- **Error handling**: `AppError` dipetakan ke pesan aman Bahasa Indonesia; error tak terduga jadi pesan umum server.
- **Aksi server**: validasi input dengan Zod, cek role + cek akses project + cek status sebelum mutasi.

---

## 11. Akun Demo (Seed)

`prisma/seed.ts` membuat data demo (idempoten: hapus lalu isi ulang data CashFlow*).

Password default semua akun demo: `demo1234`

| Nama            | Username     | Role           |
| --------------- | ------------ | -------------- |
| Super Admin     | `superadmin` | `SUPERADMIN`   |
| Andi Saputra    | `andi`       | `ADMIN_PROYEK` |
| Siti Rahma      | `siti`       | `ADMIN_PROYEK` |
| Budi Santoso    | `budi`       | `KEUANGAN`     |
| Dewi Lestari    | `dewi`       | `QS`           |
| Pak Agus Wijaya | `agus`       | `DIREKSI`      |

Penugasan demo:

- Proyek: `Gedung A — Jakarta`, `Jembatan B — Bekasi`
- Admin proyek:
  - Gedung A: Andi, Siti
  - Jembatan B: Andi
- Member proyek (keduanya): QS=Dewi, Keuangan=Budi, Direksi=Agus
- 5 submission demo (`AKP-000001` s.d. `AKP-000005`) mencakup status menunggu keuangan, diajukan QS, disetujui QS, disetujui direksi.

---

## 12. Catatan / Keterbatasan yang Terlihat di Implementasi Saat Ini

- Tombol **Edit (nanti)** pada detail pengajuan/QS masih placeholder (disabled).
- Export **Excel/PDF** masih placeholder; yang berfungsi baru **CSV**.
- Draft bisa disimpan, tetapi belum ada UI/aksi untuk melanjutkan submit draft menjadi pengajuan bernomor.
- Middleware hanya mengecek keberadaan cookie sesi (bukan validasi token penuh); validasi penuh ada di server component/action.
- `visibleProjectIds()` untuk KEUANGAN/QS/DIREKSI tanpa assignment member mengembalikan `null` (global view). Ini memudahkan operasi awal, tetapi perlu disadari saat pengaturan akses produksi.
- Endpoint export CSV mengecualikan diri dari matcher middleware, namun tetap melakukan pengecekan auth+role di handler.

---

## 13. Referensi Cepat Kode

- Schema DB: `prisma/schema.prisma`
- Enum/aturan domain: `src/core/engine/alur-kas/alur-kas.ts`
- Action alur: `src/app/actions.ts`
- Action master: `src/app/master/actions.ts`
- Auth session: `src/lib/auth.ts`, `src/lib/password.ts`, `src/lib/auth-cookie.ts`
- RBAC guard: `src/lib/role.ts`, `src/lib/role-labels.ts`
- Middleware: `src/middleware.ts`
- Export CSV: `src/app/api/rekap/export/route.ts`
- Seed: `prisma/seed.ts`
- Test domain: `src/core/engine/alur-kas/alur-kas.test.ts`
