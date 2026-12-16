# Audit Umpan Balik Interaktif, Toast Global, dan Error API

Tanggal verifikasi: **2026-12-16**

## Tujuan

Memastikan setiap aksi pengguna memiliki umpan balik yang jelas dan konsisten:

1. **Loading:** tombol/aksi dinonaktifkan, menampilkan spinner, `aria-busy="true"`, dan menolak klik ganda; state loading selalu dipulihkan di blok `finally`.
2. **Sukses:** pesan toast sukses yang spesifik (hijau) menandakan aksi selesai, bukan sekadar perubahan tampilan.
3. **Gagal:** pesan error berbahasa Indonesia yang spesifik melalui `errorMessage(error)`; aksi di dalam modal menampilkan `Alert` di dalam modal **sekaligus** toast error global.
4. **Backend:** tidak ada `catch` kosong/silent; error tak terduga dicatat terstruktur (`route`, `method`, `userId`, status, kode, pesan) dan respons JSON konsisten.

## Ringkasan Perubahan Kode

### Frontend — toast global & umpan balik aksi

- `src/components/ui/toast.tsx` — ditingkatkan menjadi sistem notifikasi global:
  - `ToastProvider` dipasang sekali di root layout (`src/app/layout.tsx`) dan menampilkan tumpukan toast di pojok kanan bawah.
  - Hook `useToast()` menyediakan `toast(tone, message, options)` / `notify(...)` / `dismiss(id)`; fallback no-op bila dirender di luar provider (mis. unit test terisolasi).
  - Tone `success` (hijau, judul "Berhasil"), `danger` (merah, judul "Gagal", `role="alert"`), `warning` (kuning, judul "Perhatian"), `info` (biru, judul "Informasi").
  - Tutup manual via tombol **Tutup** dan auto-dismiss (sukses/info 5 detik, peringatan 7 detik, gagal 8 detik; dapat dikustomisasi via `durationMs`).
- `src/components/projects/project-workspace.tsx` — memakai `useToast()` global; **Export Excel (.xlsx)** kini memakai `fetch` + blob dengan state loading, guard klik ganda, toast sukses, dan toast error yang ramah (termasuk membaca pesan error JSON server).
- `src/components/admin/user-management.tsx` — memakai toast global untuk sukses/gagal aktivasi akun, reset password, dan simpan dialog pengguna (Alert lokal dihapus).
- `src/components/projects/procurement-tab.tsx` — menambahkan state loading + guard anti klik ganda pada **Hapus item anggaran** dan **Hapus PO**.
- `src/components/projects/master-tab.tsx` — menambahkan state loading + guard pada **Hapus kontrak**, **Keluarkan anggota**, dan submit identitas proyek; pesan sukses lebih spesifik (menyebut nama kontrak/anggota).
- `src/components/projects/cash-flow-tab.tsx` — guard anti klik ganda pada **Simpan Progres** dan **Tandai Lunas/Lunas**.
- `src/components/projects/closing-tab.tsx` — modal **Buka Kembali Periode** kini menampilkan `Alert` error di dalam modal sekaligus toast error; guard loading dipertahankan.
- `src/components/auth/login-form.tsx` — kegagalan login menampilkan `Alert` + toast error.
- `src/components/layout/logout-button.tsx` — `catch` kosong dihapus; kegagalan logout dicatat ke console dan memberi toast peringatan sebelum tetap mengarahkan ke `/login`.
- `src/components/admin/activity-log-viewer.tsx` — kegagalan memuat log menampilkan `Alert` + toast error.
- Dialog lain (`contract-dialog`, `member-dialog`, `budget-item-dialog`, `purchase-order-dialog`, `split-po-dialog`, `change-password-dialog`, `user-dialog`, `new-project-dialog`) kini juga memanggil toast error global di samping `Alert` di dalam modal, termasuk error validasi sisi klien.
- `src/components/projects/project-workspace.tsx` — tipe `NotifyFn` tetap kompatibel dengan tab (success/danger/info). Toast lokal di workspace & user-management dihapus karena sudah terpusat.

### Klien API — normalisasi error

- `src/lib/api.ts`:
  - Kegagalan jaringan (`TypeError: Failed to fetch`, `NetworkError`, `Load failed`) dinormalisasi menjadi `ApiClientError` status `0` kode `NETWORK_ERROR` dengan pesan: "Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi."
  - Timeout internal 15 detik menjadi `408 REQUEST_TIMEOUT`; pembatalan eksternal (`AbortError`/`TimeoutError`) menjadi `499 REQUEST_ABORTED`.
  - Respons non-JSON (mis. halaman HTML 502/504/503 dari proxy) tidak lagi membocorkan error parse; dipetakan ke pesan default Indonesia per status (`BAD_GATEWAY`, `SERVICE_UNAVAILABLE`, `GATEWAY_TIMEOUT`), demikian juga 400/401/403/404/409/422/429/500.
  - Respons 2xx yang bukan JSON valid ditolak sebagai `INVALID_RESPONSE` dengan pesan Indonesia.
  - `errorMessage()` selalu mengembalikan pesan tidak kosong berbahasa Indonesia, tidak pernah `undefined`, dan tidak menampilkan pesan teknis mentah seperti `Failed to fetch`.

### Backend — respons & logging error konsisten

- `src/server/errors.ts`:
  - `toErrorResponse(error, context)` kini menerima konteks `{ route, method, userId }` dan mengembalikan `NextResponse.json` dengan struktur `{ error: { code, message, details? } }`.
  - `logRouteError()` mencatat error 5xx secara terstruktur dengan `console.error('[api-error]', { timestamp, route, method, userId, status, code, prismaCode, name, message })`; error 4xx yang sudah terpetakan (validasi/izin/konflik) tidak dianggap error tak terduga.
  - Pemetaan Prisma: `P2002 -> 409 CONFLICT` ("Data dengan nilai unik yang sama sudah ada."), `P2025 -> 404 NOT_FOUND` ("Data yang ingin diubah atau dihapus tidak ditemukan."), `P2003 -> 409 CONFLICT`, `PrismaClientValidationError -> 422`, `PrismaClientInitializationError -> 503`, kode Prisma lain -> `500 INTERNAL_ERROR` dengan pesan Indonesia.
  - `TypeError` tidak lagi membocorkan pesan internal JS; dikembalikan sebagai `422 VALIDATION_ERROR` generik. `RangeError` engine tetap `422` dengan pesan validasi yang sudah berbahasa Indonesia.
  - Error tak terduga selalu `500` dengan pesan generik Indonesia (tanpa stack/detail internal).
- Seluruh 25 route handler di `src/app/api/**/route.ts` diaudit:
  - Setiap route meneruskan `toErrorResponse(error, { route, method, userId })` dengan `userId` aktor yang diambil dari `requireAuth()` bila tersedia.
  - `src/app/api/projects/[id]/members/route.ts` memakai `logRouteError` untuk error tak terduga (sebelumnya hanya log di non-produksi tanpa konteks/userId); pemetaan khusus anggota (Zod/ValidationError 400, duplikat P2002 409 dengan pesan spesifik, ConflictError 409, AppError pass-through) dipertahankan.
  - Catch internal untuk parsing body (`request.json().catch(() => null)`) bukan silent error: `null` ditangani sebagai payload wajib/validasi 400/422.
  - Tidak ada `catch` kosong pada route handler maupun service; pengecualian audit log di `projectService` tetap dicatat dengan `console.error` konteks.

### Pengujian

- `src/components/ui/__tests__/toast.test.tsx` (baru) — tone sukses/gagal/peringatan, warna & judul, role alert, tutup manual, auto-dismiss per tone dengan fake timers, tumpukan toast, fallback di luar provider.
- `src/lib/__tests__/api.test.ts` (baru) — sukses JSON/204, kegagalan jaringan, timeout 15 detik, abort eksternal, respons non-JSON 502/503/504, default 401/403, field error 422, respons 2xx non-JSON, dan `errorMessage()` untuk nilai kosong/aneh.
- `src/server/__tests__/errors.test.ts` (diperluas) — P2003/TypeError, kode Prisma tak dikenal, `toErrorResponse` P2002/P2025, log terstruktur 500 dengan route/method/userId, dan tidak ada log untuk 4xx.
- `src/components/admin/__tests__/admin-buttons.test.tsx` — dibungkus `ToastProvider`; memverifikasi aksi sukses memunculkan toast dan kegagalan modal menampilkan `Alert` di dialog + toast error global.
- `src/components/projects/__tests__/finance-closing-buttons.test.tsx` — uji Export Excel diperbarui untuk alur `fetch` + blob + toast sukses, ditambah kasus gagal 403 yang menampilkan toast error dan melepas loading.
- `src/components/dashboard/__tests__/project-member-buttons.test.tsx` — ekspektasi pesan sukses anggota dikeluarkan disesuaikan dengan pesan spesifik baru.
- `src/components/auth/__tests__/auth-buttons.test.tsx` — memverifikasi error logout dicatat ke console dan tetap redirect.

## Ringkasan Audit Endpoint API

Semua endpoint berikut memakai `toErrorResponse(error, context)` terpusat (kecuali `members` yang memakai handler khusus + `logRouteError`):

| Grup | Endpoint |
| --- | --- |
| Autentikasi | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PATCH /api/auth/password` |
| Portofolio & Pengguna | `GET /api/portfolio`, `GET /api/users`, `GET/POST /api/admin/users`, `PATCH /api/admin/users/[userId]`, `POST /api/admin/users/[userId]/reset-password`, `GET /api/admin/activity-logs` |
| Proyek | `GET/POST /api/projects`, `GET/PATCH /api/projects/[id]`, `GET /api/projects/[id]/activity`, `GET /api/projects/[id]/audit-logs`, `GET /api/projects/[id]/export` |
| Kontrak | `POST /api/projects/[id]/contracts`, `PATCH/DELETE /api/projects/[id]/contracts/[contractId]` |
| Pengadaan | `GET/POST /api/projects/[id]/procurement`, `PATCH/DELETE /api/projects/[id]/procurement/budget/[budgetItemId]`, `PATCH/DELETE /api/projects/[id]/procurement/[poId]`, `POST /api/projects/[id]/procurement/split` |
| Cash Flow & Snapshot | `GET/POST /api/projects/[id]/cashflow`, `GET /api/projects/[id]/cashflow/snapshots/[snapshotId]` |
| Anggota | `POST /api/projects/[id]/members`, `PATCH/DELETE /api/projects/[id]/members/[memberId]` |

## Aturan Terbaru (Wajib Dipatuhi)

1. **Toast global:** gunakan `useToast()` dari `@/components/ui/toast`; jangan membuat state `notice`/Toast lokal baru di komponen halaman. Provider sudah dipasang di `src/app/layout.tsx`.
2. **Umpan balik aksi:** setiap aksi async wajib memiliki:
   - guard anti klik ganda + state loading + reset di `finally`;
   - toast sukses spesifik setelah berhasil;
   - saat gagal: `errorMessage(error)` untuk toast error, dan bila aksi berada di modal, tampilkan juga `Alert` error di dalam modal tanpa menutup modal.
3. **Error pengguna:** selalu tampilkan pesan berbahasa Indonesia yang dapat ditindaklanjuti; dilarang menampilkan kode mentah, `undefined`, stack, atau pesan teknis browser (`Failed to fetch`). Gunakan `errorMessage()`.
4. **Pemanggilan API klien:** gunakan `apiRequest()` agar timeout, offline, non-JSON 502/504, dan error 4xx/5xx dinormalisasi. Untuk unduhan blob (Export Excel), baca pesan JSON error server bila ada dan tampilkan toast error.
5. **Route handler backend:**
   - wajib menangkap error dan memanggil `toErrorResponse(error, { route, method, userId })` (atau handler khusus yang memanggil `logRouteError` dengan konteks yang sama);
   - dilarang `catch` kosong; error tak terduga harus tercatat terstruktur di server;
   - struktur respons error konsisten: `{ error: { code, message, details? } }`;
   - Prisma `P2002 -> 409`, `P2025 -> 404`, `P2003 -> 409`, validasi Zod/TypeError -> `422`, kegagalan tak terduga -> `500` dengan pesan generik Indonesia.
6. **Pengujian:** tambahkan/perbarui test untuk setiap notifikasi sukses/gagal, toast, dan normalisasi error API. Jalankan:
   - `npx vitest run`
   - `npx vitest run src/components`
   - `npx tsc --noEmit`
   - `npx next build`

## Status Verifikasi (2026-12-16)

- `npx vitest run` — **26 file / 253 test lulus**.
- `npx tsc --noEmit` — **lulus tanpa error**.
- `npx next build` — **sukses** (exit code 0).
