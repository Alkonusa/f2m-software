# Modul Estimasi Budget Proyek

Modul mandiri untuk menyusun estimasi material dan tarikan per pekerjaan pada tiap proyek.
Modul ini **belum terhubung** ke PO, termin pembayaran, maupun Cash Flow F2M; datanya
berdiri sendiri dan hanya memakai identitas proyek serta Master Material.

## 1. Navigasi & halaman

| Halaman | Fungsi |
| --- | --- |
| `/estimasi/budget` | Daftar proyek + KPI total estimasi, kode budget, dan item material |
| `/estimasi/budget/[idproject]` | Workspace Master-Detail: HEADER Kode Budget → CONTENT material & tarikan |

Grup sidebar baru **Estimasi** (setara Finance dan Master Data) dengan item **Budget Proyek**.
RBAC: `ESTIMATION_ROLES = ['ADMIN', 'ESTIMATOR', 'QS']`. `ESTIMATOR` mengisi/mengubah/menghapus
budget pada proyek tempat ia menjadi `ProjectMember`; `QS` hanya membaca dan tetap menjadi
approver FPB Addendum; `ADMIN` akses penuh.

## 2. Skema database

```prisma
model EstimationBudgetHeader {
  id            String   @id @default(cuid())
  projectId     String
  kodeBudget    String
  namaPekerjaan String
  budgetKind    EstimationBudgetKind @default(KONTRAK)
  sourceReference String?
  sortOrder     Int      @default(0)
  ...
  @@unique([projectId, kodeBudget])
  @@map("estimation_budget_headers")
}

model EstimationBudgetItem {
  id               String  @id @default(cuid())
  headerId         String
  materialMasterId String?
  no               String
  materialName     String
  specification    String?
  deskripsiTarikan String  @default("")
  qty              Decimal @db.Decimal(18, 4)
  uom              String
  hargaSatuan      Decimal @db.Decimal(18, 2)
  sortOrder        Int     @default(0)
  ...
  @@unique([headerId, no])
  @@map("estimation_budget_items")
}
```

- `projectId` → FK ke `Project` **hanya untuk identitas/scoping**; tidak ada relasi ke tabel
  procurement atau cash flow.
- `materialMasterId` → FK opsional ke `MaterialMaster` (`onDelete: SetNull`) agar snapshot
  `materialName` tetap aman bila master dihapus.
- `budgetKind` (`KONTRAK`/`ADDENDUM`/`OVERBUDGET`) menentukan pool FPB dan rantai approval:
  Kontrak → Direksi, Addendum (KT) → QS → Direksi, Overbudget → PIC Proyek → Direksi.
- `sourceReference` menyimpan nomor addendum/VO/memo owner sebagai dasar budget.
- `lineTotal` **tidak disimpan**; total selalu dihitung dengan `decimal.js`.

Diterapkan dengan `npx prisma db push` + `npx prisma generate`.

## 3. Kode Budget otomatis

Pola Romawi + huruf: `I.A`, `I.B`, … `I.Z`, `II.A`, `II.B`, dst.
Helper murni `nextBudgetCode()` di `src/core/engine/estimation.ts`.
Kode dibuat server; **tidak ada fitur edit header**. Header hanya bisa ditambah dan dihapus
(hapus = konfirmasi + cascade seluruh item).

## 4. Sumber material

- Satu-satunya sumber: **Master Material**.
- Tombol **Tambah Item** membuka modal dengan pencarian + **maksimal 15 material** dan checkbox.
- Material terpilih otomatis menjadi baris CONTENT: nama material & UOM dari master;
  QTY, deskripsi tarikan, spesifikasi, dan harga satuan menjadi input estimator.
  QTY dan harga satuan wajib terisi angka minimal 1 (tidak boleh kosong/0); divalidasi di UI sebelum simpan dan di skema server (`422`).
- Tidak ada input nama material manual di modul ini. Material baru dibuat di
  Master Data → Material.

## 5. API

| Method | Endpoint | Fungsi |
| --- | --- | --- |
| GET | `/api/estimation/budget/[projectId]` | Detail header + item + total |
| PUT | `/api/estimation/budget/[projectId]` | Simpan seluruh pekerjaan (transaksi) |
| POST | `/api/estimation/budget/[projectId]/headers` | Tambah Kode Budget (auto increment) |
| PUT | `/api/estimation/budget/[projectId]/headers/[headerId]` | Simpan satu pekerjaan |
| DELETE | `/api/estimation/budget/[projectId]/headers/[headerId]` | Hapus Kode Budget |
| GET | `/api/master/materials/options?q=` | Pencarian material untuk picker (maks. 15) |

Semua route memakai `toErrorResponse(error, { route, method, userId })`.

## 6. Aturan simpan & buka

- **Simpan Pekerjaan**: menyimpan item pada Kode Budget aktif.
- **Simpan Semua**: menyimpan seluruh header + item dalam satu transaksi.
- **Cancel**: mengembalikan draft ke snapshot terakhir yang tersimpan.
- Server menghitung ulang total dan membuat `no` item (`I.A.1`, `I.A.2`, …); nilai dari klien
  tidak dipercaya.
- Payload item dibatasi 500 baris per pekerjaan dan 50 Kode Budget per proyek.

## 7. Audit

Entity `EstimationBudgetHeader` dan `EstimationBudgetItem` terdaftar di
`src/server/rbac/constants.ts`. Setiap CREATE/UPDATE/DELETE dicatat ke `ActivityLog`
dalam transaksi yang sama, sehingga tampil di halaman Activity Log (superadmin).

## 8. File terkait

- Engine & test: `src/core/engine/estimation.ts`, `src/core/engine/__tests__/estimation.test.ts`
- Validasi: `src/server/validation/estimation.ts`
- Service: `src/server/services/estimationService.ts`
- API: `src/app/api/estimation/**`, `src/app/api/master/materials/options/route.ts`
- Halaman: `src/app/estimasi/budget/**`
- UI: `src/components/estimation/estimation-workspace.tsx`,
  `src/components/estimation/material-picker-modal.tsx`
- Test komponen: `src/components/estimation/__tests__/estimation-workspace.test.tsx`
- Test validasi: `src/server/__tests__/estimationValidation.test.ts`

## 9. Status verifikasi (2026-12-20)

- `npx prisma db push` + `npx prisma generate`: sukses.
- `npx tsc --noEmit`: lulus.
- `npx vitest run`: 54 file test lulus (termasuk 10 test engine, 8 test validasi, 9 test komponen estimasi).
- `npx next build`: sukses; route `/estimasi/budget` dan `/estimasi/budget/[idproject]` terdaftar.

## 10. Tindak lanjut

- Integrasi ke `MaterialBudgetItem`/PO bila modul F2M nanti disambungkan.
- Role khusus estimator bila dibutuhkan (saat ini ADMIN).
- Versi/revisi RAB dan approval bila diperlukan.
- Export Excel RAB.

## 11. Akun demo Estimator & QS (Ditambahkan 2026-12-23)

- `DEMO_ACCOUNTS` di `src/lib/demo-accounts.ts` kini mencakup `estimator` (`ESTIMATOR`) dan `qs` (`QS`), sehingga tombol quick login di `/login` menampilkan kedua role tersebut.
- Akun database `estimator` dan `qs` sudah dibuat oleh seeder demo; password default `f2m12345` (atau `DEMO_ACCOUNT_PASSWORD`).
- `DemoAccount.role` diperluas dengan `ESTIMATOR` dan `QS`; `findDemoAccountByRole` dipakai Server Action login demo tanpa mengirim kredensial ke client.
- Verifikasi 2026-12-23: `npx tsc --noEmit` lulus; `npx vitest run` 62 file / 548 test lulus; `npx next build` sukses.

## 12. Navigasi Estimator: hanya Master Data & Budget (Ditambahkan 2026-12-23)

- `src/lib/app-navigation.ts`: item **Portfolio Eksekutif** memakai `PORTFOLIO_ROLES` (seluruh role kecuali `ESTIMATOR`). Sidebar `ESTIMATOR` kini hanya menampilkan grup **Estimasi** (Budget Proyek) dan **Master Data**.
- Tes: `src/lib/__tests__/app-navigation.test.ts` (estimator hanya dua grup) dan `src/components/layout/__tests__/rbac-navigation.test.tsx` disesuaikan.
- Verifikasi 2026-12-23: `npx tsc --noEmit` lulus; `npx vitest run` 63 file / 550 test lulus; `npx next build` sukses.

## 13. Redirect Estimator ke Budget Proyek (Ditambahkan 2026-12-23)

- `src/lib/navigation.ts`: helper `resolveLandingPath(role, next)` mengembalikan `next` bila diisi, selain itu `/estimasi/budget` untuk `ESTIMATOR` dan `/` untuk role lain.
- Dipakai oleh login demo (`src/app/login/actions.ts`), login reguler (`src/components/auth/login-form.tsx`), fallback form tanpa JavaScript (`src/app/api/auth/login/route.ts`), dan halaman `/login` saat sesi sudah aktif.
- `src/app/page.tsx`: `ESTIMATOR` yang membuka `/` langsung dialihkan ke `/estimasi/budget` agar bookmark/URL lama tetap konsisten.
- Verifikasi 2026-12-23: `npx tsc --noEmit` lulus; `npx vitest run` 63 file / 551 test lulus; `npx next build` sukses.

## 14. Approval Direksi Budget Estimasi (Ditambahkan 2026-12-25)

- Status approval per proyek (`EstimationBudgetApproval`, 1:1 dengan proyek): `DRAFT` → `DIAJUKAN` → `DISETUJUI`/`DITOLAK`. Proyek lama tanpa record dianggap `DRAFT`.
- `POST /api/estimation/budget/[projectId]/action`: `submit` (ADMIN/ESTIMATOR, status DRAFT/DITOLAK, budget minimal 1 item), `approve`/`reject` (hanya DIREKSI, status DIAJUKAN; reject wajib alasan).
- Edit (tambah/ubah/hapus header & item) untuk ADMIN/ESTIMATOR saat `DRAFT`/`DITOLAK`; `DIAJUKAN`/`DISETUJUI` terkunci di service (`409`). QS read-only. ESTIMATOR hanya dapat mengedit proyek tempat ia menjadi `ProjectMember`; sidebar-nya tetap hanya Master Data dan Budget Proyek.
- UI: badge status + tombol Ajukan ke Direksi (nonaktif bila perubahan belum disimpan); DIREKSI melihat Setujui/Tolak; badge sidebar pada menu Budget Proyek menghitung budget `DIAJUKAN`.
- Notifikasi: submit membuat notifikasi in-app untuk seluruh DIREKSI aktif (`Notification.estimationBudgetApprovalId`, unik per siklus pengajuan via `approvalStep`); approve/reject menandai notifikasi belum dibaca menjadi dibaca. Panel lonceng hanya menampilkan notifikasi estimasi saat status masih `DIAJUKAN` dan menaut ke halaman budget proyek.
- Riwayat pengajuan per proyek ditampilkan di workspace, diambil dari `ActivityLog` entitas `EstimationBudgetApproval` (status, aktor, alasan, waktu) — tidak ada tabel riwayat terpisah.
