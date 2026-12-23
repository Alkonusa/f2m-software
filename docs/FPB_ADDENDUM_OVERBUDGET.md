# FPB Addendum & Overbudget

Status: **aktif** (ditambahkan 2026-12-21). Data disimpan di database PostgreSQL,
bukan localStorage.

## 1. Ringkasan

FPB Addendum (kerja tambah) dan FPB Overbudget adalah dua jenis Form Permintaan
Barang untuk material yang diambil dari seluruh Master Material, tanpa budget
table dan tanpa batas qty. Keduanya memakai tabel sendiri (`BudgetFpb`) yang
terpisah dari modul FPB utama (`MaterialRequest`).

- Route daftar: `/operasional/fpb/addendum` dan `/operasional/fpb/overbudget`.
- Route ringkasan material: `/operasional/fpb/addendum/material` dan
  `/operasional/fpb/overbudget/material`.
- Halaman dapat dibuka `ADMIN`, `DIREKSI`, `QS`, dan `PIC_PROYEK`.
- Hanya `ADMIN` yang membuat/mengajukan FPB; approval mengikuti jenis FPB.

## 2. Model Database

| Tabel | Isi |
|---|---|
| `budget_fpbs` (`BudgetFpb`) | Nomor FPB, jenis, status, proyek, pemohon, tanggal, catatan, keputusan akhir |
| `budget_fpb_items` (`BudgetFpbItem`) | Baris material + snapshot kode/nama/UOM dari Master Material dan qty |
| `budget_fpb_approvals` (`BudgetFpbApproval`) | Tahap approval berjenjang (role, status, keputusan, catatan) |

Enum `BudgetFpbKind` berisi `ADDENDUM` dan `OVERBUDGET`. Status memakai enum
yang sudah ada (`MaterialRequestStatus`, `MaterialRequestApprovalStatus`) dan
role approval memakai `SystemRole`.

Nomor urut memakai `OperationalDocumentCounter` dengan key `FPB`, sehingga satu
seri nomor dipakai bersama modul FPB lain.

## 3. Nomor Dokumen

- Addendum: `{urut 4 digit}/FPB-P/KT/{kode proyek}/ATI-SBY/{MM-yy}`
- Overbudget: `{urut 4 digit}/FPB-P/OVER/{kode proyek}/ATI-SBY/{MM-yy}`

Nomor dibuat server di dalam transaksi dan tidak berubah setelah tersimpan.
Engine murni: `buildBudgetFpbNumber` di `src/core/engine/budgetFpb.ts`.

## 4. Approval

| Jenis | Rantai |
|---|---|
| Addendum | QS → Direksi |
| Overbudget | PIC Proyek → Direksi |

- Hanya tahap aktif yang dapat diputuskan.
- Aksi: `submit`, `approve`, `reject`, `clarify`, `answer`, `cancel`.
- Penolakan membatalkan tahap berikutnya.
- Klarifikasi menahan FPB sampai pengaju (atau ADMIN) menjawab.
- Direksi bersifat global; QS/PIC harus anggota proyek dengan role yang sama.

## 5. RBAC & Audit

- Baca halaman: `ADMIN`, `DIREKSI`, `QS`, `PIC_PROYEK`.
- Buat/ajukan/batalkan: `ADMIN`.
- Keputusan approval: role pada tahap aktif.
- Entitas `BudgetFpb`, `BudgetFpbItem`, dan `BudgetFpbApproval` terdaftar di
  `AUDIT_ENTITIES`/`ENTITY_FIELDS`.
- Setiap mutasi dicatat ke `ActivityLog` dalam transaksi yang sama.

## 6. API

| Method | Route | Fungsi |
|---|---|---|
| GET | `/api/operasional/budget-fpb?kind=&q=&status=&page=` | Daftar + hitungan status |
| POST | `/api/operasional/budget-fpb` | Buat FPB (ADMIN) |
| GET | `/api/operasional/budget-fpb/[id]` | Detail |
| POST | `/api/operasional/budget-fpb/[id]/action` | Aksi workflow |
| GET | `/api/operasional/budget-fpb/summary?kind=` | Ringkasan material |

Semua route memakai `toErrorResponse(error, { route, method, userId })` dan
`requireAuth`.

## 7. Ringkasan Material

- Menjumlahkan qty per material + UOM dari FPB berstatus aktif: `DIAJUKAN`,
  `PERLU_KLARIFIKASI`, dan `DISETUJUI`.
- `DITOLAK` dan `DIBATALKAN` tidak dihitung.
- Contoh: FPB1 material `MAT-0001` qty 5 + FPB2 material `MAT-0001` qty 3 =
  total 8 pada satu baris.
- Agregasi memakai `decimal.js` di engine (`summarizeBudgetFpbMaterials`), bukan
  float JavaScript.
- Kolom: Kode Material, Nama, UOM, Total Qty, Jumlah FPB, Nomor FPB.

## 8. Berkas Utama

- `prisma/schema.prisma` — enum `BudgetFpbKind`, model `BudgetFpb`,
  `BudgetFpbItem`, `BudgetFpbApproval`.
- `src/core/engine/budgetFpb.ts` + test `src/core/engine/__tests__/budgetFpb.test.ts`.
- `src/server/validation/operational.ts` — skema create/action/list/summary.
- `src/server/services/budgetFpbService.ts` — baca, tulis, approval, ringkasan.
- `src/app/api/operasional/budget-fpb/**` — route API.
- `src/components/operasional/budget-fpb/**` — halaman daftar, dialog, badge,
  ringkasan, dan layar server.
- `src/app/operasional/fpb/addendum/**` dan
  `src/app/operasional/fpb/overbudget/**` — route halaman.

## 9. Verifikasi 2026-12-21

- `npx prisma db push` + `npx prisma generate` sukses.
- `npx tsc --noEmit` lulus.
- `npx vitest run` 60 file / 538 test lulus.
- `npx next build` sukses.

## 10. Pengganti Mockup

Halaman mockup lama (`/operasional/fpb/mockup`, localStorage) dihapus.
Dokumen `docs/MOCKUP_FPB_BUDGET_APPROVAL.md` hanya disimpan sebagai riwayat.

## 11. Badge & Notifikasi Approval (Ditambahkan 2026-12-22)

- Setiap FPB diajukan, sistem membuat notifikasi in-app untuk approver tahap aktif. Saat tahap disetujui, notifikasi lama ditandai dibaca dan notifikasi tahap berikutnya dibuat.
- Penerima: seluruh user `DIREKSI` aktif, atau anggota proyek dengan `projectRole` `QS`/`PIC_PROYEK` sesuai tahap.
- `Notification` menyimpan `budgetFpbId` dan `approvalStep` dengan unique `[userId, budgetFpbId, approvalStep]`, sehingga pengiriman ulang tidak membuat duplikat.
- Menu **Permintaan Barang** menampilkan badge angka merah dari `GET /api/approvals/pending-count`. Badge dihitung dari tahap yang benar-benar menunggu keputusan, bukan dari status sudah dibaca.
- Baris FPB menampilkan penanda **Perlu keputusan Anda** bila tahap aktif milik role pengguna.
- Lonceng notifikasi tersedia untuk `KEUANGAN`, `ADMIN`, `PIC_PROYEK`, `QS`, dan `DIREKSI`; item FPB mengarah ke halaman Addendum/Overbudget terkait.
- QS dapat melihat FPB Overbudget, tetapi tidak dapat approve karena tahap aktifnya milik `PIC_PROYEK`. Aturan ini ditegakkan di UI dan backend (`assertApprover`).

## 12. Tombol Kembali, Badge pada Tombol, dan Filter Notifikasi (Ditambahkan 2026-12-23)

- **Tombol Kembali:** halaman FPB Addendum dan Overbudget (`budget-fpb-page.tsx`) memiliki tombol **Kembali** ke `/operasional/fpb`.
- **Badge approval:** tombol **FPB Addendum** dan **FPB Overbudget** di `/operasional/fpb` menampilkan badge angka approval yang menunggu keputusan pengguna. Angka berasal dari `countPendingBudgetFpbApprovals` yang dihitung di server dan diteruskan ke `MaterialRequestPage`; badge hanya muncul bila jumlahnya lebih dari 0.
- **Notifikasi FPB setelah keputusan:** lonceng notifikasi (`listNotifications` di `reminderService.ts`) hanya menampilkan notifikasi FPB yang masih `DIAJUKAN` dan memiliki tahap `MENUNGGU`. Setelah FPB disetujui, ditolak, dibatalkan, atau diklarifikasi, notifikasinya tidak lagi muncul dan tidak dihitung pada `unreadCount`.
- **Berkas yang diubah:** `src/components/operasional/budget-fpb/budget-fpb-page.tsx`, `src/components/operasional/material-request-page.tsx`, `src/app/operasional/fpb/page.tsx`, `src/server/services/reminderService.ts`, beserta tes `src/server/services/__tests__/reminderService.test.ts` dan `src/components/operasional/__tests__/material-request-buttons.test.tsx`.

## 13. Verifikasi 2026-12-23

- `npx tsc --noEmit` lulus.
- `npx vitest run` 62 file / 548 test lulus.
- `npx next build` sukses.

## 14. Nomor Formulir Manual FPB Addendum/Overbudget (Ditambahkan 2026-12-23)

- `BudgetFpb.formNumber` menyimpan nomor dari formulir kertas; wajib diisi saat membuat FPB dan unik per proyek (`@@unique([projectId, formNumber])`).
- Nilai dinormalisasi dan divalidasi oleh `formNumberSchema` (`src/server/validation/common.ts`, engine `src/core/engine/documentNumber.ts`).
- Nomor internal `requestNumber` tetap dibuat otomatis dan ditampilkan sebagai teks kecil di daftar/detail.
- Nomor terkunci sejak FPB dibuat (tidak ada endpoint ubah), dan duplikat ditolak `409`.
- Ringkasan material memakai nomor formulir bila tersedia.

## 15. Verifikasi 2026-12-23

- `npx tsc --noEmit` lulus.
- `npx vitest run` lulus.
- `npx next build` sukses.
