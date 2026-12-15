# Sinkronisasi Layer `services` dan `validation`

Dokumen ini mencatat hasil audit keterkaitan antara layer **validasi (zod)** dan layer **service (Prisma/RBAC)** pada aplikasi F2M Schedule MOS & Cash Flow. Fokus audit adalah memastikan payload yang lolos validasi benar-benar dapat dieksekusi service, dan sebaliknya setiap perilaku service memiliki kontrak skema yang sesuai.

- **Tanggal audit:** 15 Desember 2026
- **Ruang lingkup:** `src/server/validation/**`, `src/server/services/**`, `src/server/index.ts`, route API yang mengonsumsi skema tersebut, serta kolom `prisma/schema.prisma` sebagai sumber kebenaran.
- **Status verifikasi:** `npx tsc --noEmit` bersih dan `npx vitest run` lulus **135 test / 14 file**.

---

## 1. Alur validasi yang berlaku

```
Request HTTP
   │
   ▼
Route API ................. validasi bentuk payload minimal (aksi/parameter)
   │
   ▼
Service ................... zod.parse(skema) → otorisasi RBAC → field-level guard
   │                        → transaksi Prisma → ActivityLog
   ▼
PostgreSQL
```

Prinsip yang dipakai:

1. **Skema zod = kontrak bentuk data.** Semua payload masuk wajib di-`parse` ulang di service (bukan hanya di route), sehingga service aman dipanggil langsung dari server action/script.
2. **Aturan yang butuh konteks database berada di service.** Contoh: rentang periode cash flow proyek, keunikan kode proyek, rekonsiliasi `CQ = 0`, dan status pembayaran yang sudah diverifikasi.
3. **Field opsional harus punya semantik jelas.** `undefined` berarti "tidak dikirim/pertahankan nilai lama", sedangkan `null` berarti "kosongkan nilai".

---

## 2. Ringkasan temuan

| ID | Komponen | Temuan | Dampak | Status |
|----|----------|--------|--------|--------|
| SV-01 | `services/projectService.ts` | Import `../dates` padahal berkas sudah dipindah ke `validation/dates.ts` | `tsc` gagal (TS2307), build terblokir | **Diperbaiki** |
| SV-02 | `services/procurementService.ts` | Typo import `../validaton/dates` (kurang huruf `i`) | `tsc` gagal (TS2307), build terblokir | **Diperbaiki** |
| SV-03 | `server/index.ts` | Re-export `./dates` sudah tidak ada | `tsc` gagal (TS2307) | **Diperbaiki** |
| SV-04 | `validation/index.ts` | Tidak mengekspor `./dates`, sehingga utilitas tanggal tidak tersedia dari barrel `@/server/validation` | Import path liar/berbeda antar modul | **Diperbaiki** |
| SV-05 | `projectUpdateSchema` ↔ `updateProject` | Skema menerima `code`, service tidak menulis kolom tersebut | Perubahan kode proyek "sukses" tetapi tidak tersimpan | **Diperbaiki** |
| SV-06 | `projectUpdateSchema.leadTimes` | `leadTimes: {}` lolos validasi karena `isNonEmptyObject` hanya memeriksa `undefined` | Request no-op dianggap berhasil | **Diperbaiki** |
| SV-07 | `validation/project.ts` | `contractInputSchema` dan `contractUpsertSchema` didefinisikan duplikat | Risiko aturan kontrak berbeda di kemudian hari | **Diperbaiki** |
| SV-08 | `upsertContract` (update) | Field opsional tidak dikirim justru di-reset ke default (`20%`, `5%`, `null`) | DP/retensi/tanggal DP kontrak lama hilang tanpa peringatan | **Diperbaiki** |
| SV-09 | `upsertContract` (update) | `type` jatuh ke default `UTAMA` bila tidak dikirim | ADDENDUM bisa berubah tipe saat edit parsial | **Diperbaiki** |
| SV-10 | `purchaseOrderUpsertSchema` ↔ route `PATCH /procurement/[poId]` | `budgetItemId` wajib walau `id` PO sudah ada di URL | PATCH PO gagal bila klien tidak mengirim ulang `budgetItemId` | **Diperbaiki** |
| SV-11 | `validation/procurement.ts` | `purchaseOrderCreateSchema`, `purchaseOrderUpdateSchema`, `purchaseOrderItemSchema` tidak dipakai konsumen mana pun | Skema mati berpotensi menyimpang dari skema aktif | Terdokumentasi |
| SV-12 | `validation/user.ts` ↔ `updateUser` | `userUpdateSchema` tidak memiliki `email`, padahal `ENTITY_FIELDS.User` mengizinkan `email` | Email pengguna tidak dapat diubah lewat API | Terdokumentasi |
| SV-13 | `validation/common.ts` ↔ `schema.prisma` | Enum `SYSTEM_ROLES`, `PROJECT_STATUSES`, `CONTRACT_TYPES` ditulis manual | Bisa tidak sinkron saat enum Prisma berubah | Terdokumentasi |
| SV-14 | `api/auth/login/route.ts` | `loginSchema` lokal (`max 64`, tanpa lowercase) berbeda dari `usernameSchema` (`max 32`, lowercase) | Aturan username tidak konsisten antara login dan pembuatan akun | **Diperbaiki** |
| SV-15 | RBAC `PeriodSnapshot` | KEUANGAN diizinkan `DELETE` di policy, tetapi belum ada service/route hapus snapshot | Kewenangan tidak dapat dipakai (gap fitur) | Terdokumentasi |
| SV-16 | `components/auth/login-form.tsx` | Quick Fill menyimpan password demo di bundle client, menampilkannya di UI, dan hanya mengisi field (bukan login) | Kredensial demo terekspos ke browser; UX quick fill ambigu | **Diperbaiki** |
| SV-17 | `app/login/page.tsx` | Parameter `next` hanya dicek `startsWith('/')`; parameter kredensial lain tidak dibersihkan | Risiko open redirect dan kredensial bertahan di URL | **Diperbaiki** |
| SV-18 | `next.config.ts` | `allowedDevOrigins` belum diisi, sehingga dev server memblokir `/_next/hmr` saat diakses lewat IP LAN | Halaman tampil (SSR) tetapi **tidak pernah ter-hydrate**: semua tombol mati, form melakukan submit GET | **Diperbaiki** |
| SV-19 | `components/auth/login-form.tsx` | Form login tidak punya `method`/`action`, sehingga submit sebelum hidrasi mengirim kredensial lewat **GET** (`/login?username=...&password=...`) | Username & password bocor ke URL, riwayat, dan log proxy | **Diperbaiki** |
| SV-20 | `components/auth/login-form.tsx` | Tombol Quick Fill memakai `onClick`, jadi tidak berfungsi sebelum React ter-hydrate atau saat JavaScript gagal dimuat | Klik tidak bereaksi tanpa error apa pun | **Diperbaiki** |

---

## 3. Detail perbaikan

### SV-01 — SV-04: Path dan barrel modul tanggal

Berkas `src/server/dates.ts` sudah dipindah menjadi `src/server/validation/dates.ts`, tetapi tiga konsumen masih menunjuk lokasi lama dan satu salah ketik. Perbaikan:

```ts
// services/projectService.ts
import { formatDatabaseDate, toDatabaseDate } from "../validation/dates";

// services/procurementService.ts
import {
  formatDatabaseDate,
  milestoneToDatabaseDate,
  toDatabaseDate,
} from "../validation/dates";

// server/index.ts
export {
  toDatabaseDate,
  formatDatabaseDate,
  milestoneToDatabaseDate,
  periodIndexFromParts,
} from './validation/dates';

// validation/index.ts
export * from './common';
export * from './dates';   // ditambahkan
export * from './project';
```

**Konsekuensi:** seluruh utilitas tanggal kini hanya punya satu sumber (`validation/dates.ts`) dan dapat diimpor lewat `@/server/validation` maupun `@/server`.

### SV-05: `code` proyek diterima skema tetapi diabaikan service

Sebelumnya `projectUpdateSchema` adalah `projectBaseSchema.partial()`, sehingga `code` lolos validasi. Namun `data` pada `updateProject` tidak memuat `code`, jadi perubahan dibuang diam-diam.

Perbaikan di service:

```ts
if (rest.code !== undefined && rest.code !== project.code) {
  const duplicate = await db.project.findUnique({
    where: { code: rest.code },
    select: { id: true },
  });

  if (duplicate) {
    throw new ConflictError(`Kode proyek "${rest.code}" sudah digunakan.`);
  }
}

const data: Prisma.ProjectUpdateInput = {
  ...(rest.code === undefined ? {} : { code: rest.code }),
  // ...
};
```

`code` juga ditambahkan ke `oldValue` dan `newValue` pada `ActivityLog` agar jejak audit lengkap. Ini sekaligus menyelaraskan dengan `ENTITY_FIELDS.Project` di RBAC yang memang mencantumkan `code` sebagai field yang boleh ditulis.

### SV-06: `leadTimes: {}` lolos validasi

`isNonEmptyObject` memeriksa `Object.values(value).some((entry) => entry !== undefined)`. Objek kosong `{}` tetap dihitung "ada" karena nilainya objek, bukan `undefined`. Akibatnya `PATCH { leadTimes: {} }` dianggap perubahan sah, padahal service tidak mengubah apa pun.

Perbaikan di skema:

```ts
export const projectUpdateSchema = projectBaseSchema
  .partial()
  .extend({ leadTimes: leadTimeUpdateSchema.optional() })
  .refine(isNonEmptyObject, 'Tidak ada perubahan proyek yang dikirim.');
```

`leadTimeUpdateSchema` sudah memiliki refine `Minimal satu konfigurasi lead-time harus diisi.`, sehingga objek kosong ditolak lebih awal dengan pesan validasi yang jelas.

### SV-07: Duplikasi skema kontrak

Sebelumnya:

```ts
export const contractInputSchema = contractBaseSchema.superRefine(validateContractValue);
export const contractUpsertSchema = contractBaseSchema.superRefine(validateContractValue);
```

Sekarang `contractUpsertSchema` adalah alias langsung dari `contractInputSchema`, sehingga aturan DP + retensi ≤ 100% dan pasangan bulan/tahun DP tidak mungkin berbeda antara pembuatan proyek dan upsert kontrak.

### SV-08 dan SV-09: Upsert kontrak tidak boleh menghapus data lama

Sebelumnya, saat `parsed.id` diisi:

```ts
dpPercentage: parsed.dpPercentage ?? "20",
retentionPercentage: parsed.retentionPercentage ?? "5",
dpPaymentYear: parsed.dpPaymentYear ?? null,
dpPaymentMonth: parsed.dpPaymentMonth ?? null,
signedDate: toDatabaseDate(parsed.signedDate ?? null),
```

Artinya klien yang hanya ingin mengubah `name` akan mereset DP menjadi 20%, retensi 5%, serta menghapus bulan pembayaran DP dan tanggal tanda tangan. Selain itu `const type = parsed.type ?? "UTAMA"` membuat ADDENDUM berubah menjadi UTAMA bila `type` tidak dikirim.

Perbaikan:

```ts
const existing = parsed.id
  ? await db.contract.findFirst({ where: { id: parsed.id, projectId } })
  : undefined;

if (parsed.id && !existing) {
  throw new NotFoundError("Kontrak tidak ditemukan pada proyek ini.");
}

const type = parsed.type ?? existing?.type ?? "UTAMA";
```

dan pada `data` update:

```ts
dpPercentage: parsed.dpPercentage ?? existing.dpPercentage.toString(),
retentionPercentage:
  parsed.retentionPercentage ?? existing.retentionPercentage.toString(),
dpPaymentYear:
  parsed.dpPaymentYear === undefined ? existing.dpPaymentYear : parsed.dpPaymentYear,
dpPaymentMonth:
  parsed.dpPaymentMonth === undefined ? existing.dpPaymentMonth : parsed.dpPaymentMonth,
signedDate:
  parsed.signedDate === undefined
    ? existing.signedDate
    : toDatabaseDate(parsed.signedDate),
sortOrder: parsed.sortOrder ?? existing.sortOrder,
```

**Semantik baru:** `undefined` = pertahankan nilai lama, `null` = kosongkan nilai (khusus field nullable). Perilaku create tidak berubah karena tetap memakai default `20` / `5` / `null`.

> Catatan: `name` dan `contractValue` tetap wajib pada update, sesuai `contractBaseSchema`. Klien harus mengirim keduanya saat mengubah kontrak.

### SV-10: PATCH PO tanpa `budgetItemId`

Route `PATCH /api/projects/[id]/procurement/[poId]` menyusun payload `{ ...body, id: poId }`. Karena `purchaseOrderUpsertSchema` mewajibkan `budgetItemId`, permintaan seperti `{ "mosTargetDate": "2026-03-01" }` (kasus role LAPANGAN) gagal di validasi walau identitas PO sudah ada di URL.

Perbaikan skema:

```ts
export const purchaseOrderUpsertSchema = purchaseOrderBaseSchema
  .partial()
  .extend({
    id: idString.optional(),
    /** Wajib untuk PO baru; boleh dihilangkan saat mengubah PO lewat `id`. */
    budgetItemId: idString.optional(),
    poValue: moneyString('Nilai PO').optional(),
  })
  .refine(
    (value) =>
      value.id !== undefined ||
      (value.budgetItemId !== undefined && value.poValue !== undefined),
    'Item anggaran dan Nilai PO wajib diisi untuk PO baru.',
  );
```

Perbaikan service: item anggaran dicari berdasarkan `budgetItemId` (bila ada) atau berdasarkan PO id (bila update):

```ts
if (input.budgetItemId === undefined && input.id === undefined) {
  throw new ValidationError("Item anggaran wajib diisi untuk pembuatan PO baru.");
}

const budgetWhere: Prisma.MaterialBudgetItemWhereInput =
  input.budgetItemId !== undefined
    ? { id: input.budgetItemId, projectId: project.id }
    : { projectId: project.id, purchaseOrders: { some: { id: input.id } } };
```

**Dampak:** `POST` PO baru tetap wajib menyertakan `budgetItemId` + `poValue`; `PATCH` PO kini cukup mengirim field yang berubah. Pencarian tetap dibatasi `projectId`, sehingga tidak ada celah lintas proyek.

---

## 4. Matriks pemetaan skema → service → route

| Skema (`src/server/validation`) | Service (`src/server/services`) | Route API |
|---|---|---|
| `projectCreateSchema` | `createProject` | `POST /api/projects` |
| `projectUpdateSchema` | `updateProject` | `PATCH /api/projects/[id]` (`body.project`) |
| `leadTimeUpdateSchema` | `updateLeadTimeConfig` | `PATCH /api/projects/[id]` (`body.leadTimes`) |
| `contractInputSchema` | `createProject` (kontrak awal) | `POST /api/projects` |
| `contractUpsertSchema` | `upsertContract` | `POST /api/projects/[id]/contracts`, `PATCH /api/projects/[id]` (`body.contracts[]`) |
| `projectMemberSchemaInput` | `upsertProjectMember` | `POST /api/projects/[id]/members` |
| `budgetItemCreateSchema` | `createBudgetItem` | `POST /api/projects/[id]/procurement` (`entity: budgetItem`) |
| `budgetItemUpdateSchema` | `updateBudgetItem` | `PATCH /api/projects/[id]/procurement/budget/[budgetItemId]` |
| `deleteBudgetItemSchema` | `deleteBudgetItem` | `DELETE /api/projects/[id]/procurement/budget/[budgetItemId]?cascade=true` |
| `purchaseOrderUpsertSchema` | `upsertPurchaseOrderItem` | `POST /api/projects/[id]/procurement` (`entity: purchaseOrder`), `PATCH /api/projects/[id]/procurement/[poId]` |
| `splitPurchaseOrderSchema` | `upsertSplitPurchaseOrder` | `POST /api/projects/[id]/procurement/split` |
| `saveProgressPlansSchema` | `saveMonthlyProgressPlans` | `POST /api/projects/[id]/cashflow` (`action: save-progress`) |
| `setCashOutPaidSchema` | `setCashOutSchedulePaid` | `POST /api/projects/[id]/cashflow` (`action: set-paid`) |
| `createSnapshotSchema` | `createPeriodSnapshot` | `POST /api/projects/[id]/cashflow` (`action: create-snapshot`) |
| `userCreateSchema` | `createUser` | `POST /api/admin/users` |
| `userUpdateSchema` | `updateUser` | `PATCH /api/admin/users/[userId]` |
| `changePasswordSchema` | `changeOwnPassword` | `PATCH /api/auth/password` |
| `idString` | `updateUser`, `resetUserPassword` (validasi path param) | `PATCH /api/admin/users/[userId]`, `POST .../reset-password` |
| `budgetItemCreateSchema` | `createBudgetItem` | `POST /api/projects/[id]/procurement` |

---

## 5. Matriks default dan field wajib (service ↔ `schema.prisma`)

| Entitas | Field | Skema zod | Service | Database |
|---|---|---|---|---|
| Project | `approvalLeadDays` | opsional, 0–3650 | default `20` | `@default(20)` |
| Project | `poLeadDays` | opsional, 0–3650 | default `18` | `@default(18)` |
| Project | `dpLeadDays` | opsional, 0–3650 | default `15` | `@default(15)` |
| Project | `giroLeadDays` | opsional, 0–3650 | default `2` | `@default(2)` |
| Project | `status` | opsional, enum | default `PERENCANAAN` | `@default(PERENCANAAN)` |
| Contract | `type` | opsional, enum | create `UTAMA`; update pertahankan nilai lama | `@default(UTAMA)` |
| Contract | `dpPercentage` | opsional, 0–100 (4 desimal) | create `20`; update pertahankan | `@default(20)` |
| Contract | `retentionPercentage` | opsional, 0–100 (4 desimal) | create `5`; update pertahankan | `@default(5)` |
| Contract | `sortOrder` | opsional, 0–10.000 | create `0`; update pertahankan | `@default(0)` |
| MaterialBudgetItem | `sortOrder` | opsional, 0–100.000 | default `0` | `@default(0)` |
| PurchaseOrderItem | `isForecast` | opsional, boolean | default `true` | `@default(true)` |
| PurchaseOrderItem | `dpPercentage` | opsional, 0–100 | default `20` | `@default(20)` |
| PurchaseOrderItem | `settlementTermDays` | opsional, 0–3650 | default `30` | `@default(30)` |
| PurchaseOrderItem | `productionLeadDays` | opsional, 0–3650 | default `0` | `@default(0)` |
| CashOutSchedule | `isPaid` | wajib, boolean | diverifikasi KEUANGAN | `@default(false)` |

Catatan konsistensi: `dpPercentage`/`retentionPercentage` di database bertipe `Decimal(5,2)`, sedangkan skema menerima maksimal 4 desimal. Service menormalkan hasil ke string 2 desimal saat serialisasi (`decimalToMoneyString`).

---

## 6. Aturan yang sengaja berada di service (bukan di skema)

Aturan berikut membutuhkan konteks database/otorisasi sehingga tidak mungkin ditegakkan murni oleh zod. Pemisahan ini **disengaja**, bukan ketidaksinkronan:

| Aturan | Lokasi | Alasan |
|---|---|---|
| Periode progres harus berada dalam rentang cash flow proyek | `assertPeriodWithinProject` (`cashFlowService`) | Butuh data `cashFlowStart/End` proyek |
| Progres kumulatif tidak boleh menurun setelah digabung dengan data lama | `calculateProgressDeltas` (`core/engine`) | Validasi skema hanya memeriksa payload yang dikirim |
| Keunikan `code` proyek | `createProject`, `updateProject` | Butuh query database |
| Tepat satu kontrak `UTAMA` | `projectCreateSchema` + `upsertContract` | Skema memeriksa payload create; service memeriksa state database saat upsert |
| Rekonsiliasi `SUM(CashOut) = poValue` | `core/engine` (`reconcileCashOut`) | Butuh hasil distribusi DP/pelunasan |
| PO dengan `mosTargetDate = null` ditahan | `buildDistributionPlan` | Keputusan bisnis, bukan bentuk data |
| Otorisasi role dan field-level guard (403) | `assertFieldPermissions` | Butuh identitas pengguna dan `ProjectMember` |

---

## 7. Temuan lanjutan dan rekomendasi

### SV-11: Skema PO yang tidak terpakai

`schema.prisma`-style runtime hanya memakai `purchaseOrderUpsertSchema` dan `splitPurchaseOrderSchema`:

- `purchaseOrderCreateSchema` — tidak diimpor service/route.
- `purchaseOrderUpdateSchema` — tidak dipakai; route PATCH memakai skema upsert.
- `purchaseOrderItemSchema` — hanya alias `purchaseOrderBaseSchema`.

**Rekomendasi:** hapus ekspor yang mati, atau jadikan `purchaseOrderCreateSchema` sebagai basis `purchaseOrderUpsertSchema` agar hanya ada satu sumber aturan PO. Untuk saat ini dibiarkan agar tidak memutus import eksternal/tipe yang mungkin dipakai skrip verifikasi.

### SV-12: `email` pengguna tidak dapat diubah

`ENTITY_FIELDS.User` mencakup `email`, `createUser` menyimpan `email`, dan audit log mencatat `email`, tetapi `userUpdateSchema` tidak memiliki field `email` sehingga `updateUser` tidak pernah mengubahnya. Bila fitur ubah email dibutuhkan, tambahkan:

```ts
email: optionalEmailSchema,   // pada userUpdateSchema
```

lalu tambahkan pengecekan keunikan dan penulisan `email` di `updateUser` (termasuk `ActivityLog`).

### SV-13: Duplikasi enum dengan Prisma

`validation/common.ts` menulis manual:

```ts
export const SYSTEM_ROLES = ['ADMIN', 'DIREKSI', 'LAPANGAN', 'PURCHASING', 'KEUANGAN'] as const;
export const PROJECT_STATUSES = ['PERENCANAAN', 'AKTIF', 'DITUNDA', 'SELESAI', 'ARSIP'] as const;
export const CONTRACT_TYPES = ['UTAMA', 'ADDENDUM'] as const;
```

Saat ini nilainya identik dengan enum di `prisma/schema.prisma`, tetapi penambahan nilai enum di database tidak akan otomatis diikuti validasi. **Rekomendasi:** turunkan tuple dari `Object.values(SystemRole)` / `ProjectStatus` / `ContractType` milik `@prisma/client`, atau tambahkan unit test pembanding nilai enum.

### SV-14: Skema login duplikat

`src/app/api/auth/login/route.ts` sebelumnya mendefinisikan `loginSchema` lokal dengan `username` maksimal 64 karakter dan tanpa normalisasi lowercase, berbeda dari `usernameSchema` (3–32 karakter, lowercase, pola karakter tertentu).

Perbaikan: skema login dipindahkan ke `src/server/validation/user.ts` dan memakai `usernameSchema` yang sama dengan pembuatan akun:

```ts
export const loginSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1, 'Password wajib diisi.').max(200, 'Password terlalu panjang.'),
});
```

Route login kini mengimpor `loginSchema` dari `@/server/validation` dan menambahkan header `cache-control: no-store` pada respons autentikasi.

### SV-15: Kewenangan hapus snapshot belum terealisasi

Policy RBAC memberikan `DELETE` pada `PeriodSnapshot` untuk KEUANGAN, tetapi belum ada fungsi `deletePeriodSnapshot` maupun route `DELETE /api/projects/[id]/cashflow/snapshots/[snapshotId]`. **Rekomendasi:** implementasikan service + route, atau cabut izin `DELETE` dari policy agar RBAC tidak menjanjikan fitur yang tidak ada.

### Catatan tambahan

- `getProjectCashFlow(..., openingBalance = "0")` belum memvalidasi `openingBalance` dengan `moneyString`. Route saat ini tidak mengirim parameter tersebut, tetapi bila nanti diekspos, tambahkan skema `moneyString('Saldo awal')` sebelum masuk engine.
- `updateLeadTimeConfig` menerima objek `parsed` yang masih memuat key `undefined`; Prisma mengabaikan `undefined`, dan `assertFieldPermissions` juga melewati nilai `undefined`, sehingga aman. Namun untuk konsistensi dapat digunakan `pickDefined(parsed)` seperti pada `updateProject`.

---

## 8. Keamanan login dan Quick Fill (SV-16 s.d. SV-20)

### Masalah sebelumnya

1. `DEMO_PASSWORD = 'f2m12345'` berada di komponen client (`login-form.tsx`), sehingga ikut terkirim ke browser, dan password dicetak pada teks bantuan UI.
2. Tombol Quick Fill hanya mengisi field; pengguna tetap harus menekan tombol Masuk.
3. `next` pada `/login?next=...` hanya divalidasi dengan `startsWith('/')`, sehingga varian seperti `//evil.com` sudah ditolak tetapi pola lain (backslash, karakter kontrol, skema lain) belum diuji eksplisit.
4. Tidak ada mekanisme yang membersihkan URL bila kredensial muncul pada query string.

### Akar masalah "login demo tidak bisa" (SV-18, SV-19, SV-20)

Gejala di lapangan: halaman login tampil normal, tetapi tombol Quick Fill tidak bereaksi dan login manual selalu kembali ke `/login`. Penyebabnya **bukan** kredensial atau database, melainkan halaman tidak pernah ter-hydrate:

1. Aplikasi diakses lewat `http://192.168.0.19:3000` (IP LAN), bukan `localhost`.
2. Next.js memblokir resource development lintas origin secara default. Log dev server mencatat `Blocked cross-origin request to Next.js dev resource /_next/hmr from "192.168.0.19"`, dan WebSocket HMR gagal (`ERR_INVALID_HTTP_RESPONSE`).
3. Tanpa HMR, komponen React di halaman itu tidak pernah aktif: `onClick` tidak terpasang (SV-20), dan form tanpa `method` melakukan submit **GET** bawaan browser sehingga kredensial muncul di query URL (SV-19).
4. Server sendiri tetap sehat: `POST /api/auth/login` via HTTP mengembalikan `200` + cookie sesi, dan halaman `/` mengembalikan `200` dengan cookie tersebut.

Bukti sebelum perbaikan (Chrome headless, `http://192.168.0.19:3000`):

| Pemeriksaan | `localhost:3000` | `192.168.0.19:3000` (sebelum) |
|---|---|---|
| Klik Quick Fill | masuk ke `/` | tidak ada request, tetap di `/login` |
| Submit form manual | `POST` JSON | `GET /login?username=admin&password=f2m12345` |
| Cookie sesi | ada | tidak ada |

### Perbaikan

**1. Izinkan origin development lokal** (`next.config.ts`, SV-18):

```ts
export default {
  // ...
  allowedDevOrigins: resolveAllowedDevOrigins(), // IP LAN mesin + override env
};
```

`resolveAllowedDevOrigins()` mengambil seluruh alamat IPv4 non-internal mesin (`os.networkInterfaces()`) dan dapat ditimpa lewat `ALLOWED_DEV_ORIGINS="host1,host2"` (tanpa skema/port). Setelah restart dev server, HMR tersambung (`[HMR] connected`) dan halaman ter-hydrate di origin LAN. Konfigurasi ini hanya berpengaruh pada mode development.

**2. Form login tidak boleh pernah memakai GET** (`login-form.tsx` + `POST /api/auth/login`, SV-19):

- Form kini memakai `method="post"` dan `action="/api/auth/login"`, sehingga submit sebelum hidrasi mengirim kredensial di **body**, bukan query string.
- Route login menerima `application/x-www-form-urlencoded`/`multipart/form-data` di samping JSON, lalu membalas `303` ke `next` yang sudah disanitasi (cookie sesi tetap diterapkan) atau ke `/login?error=1` bila gagal.
- Halaman login menampilkan pesan `Username atau password salah...` saat menerima `error=1`.

**3. Quick Fill sebagai `<form action>` Server Action** (`login-form.tsx`, SV-20):

- Setiap akun demo dirender sebagai `<form action={formAction}>` dengan hidden input `role` dan `next`, memakai `useActionState`.
- Tanpa JavaScript atau sebelum hidrasi, browser mengirim POST form yang langsung diproses Next.js sebagai Server Action — login tetap berhasil.
- Status `pending` dan pesan galat per akun ditangani `useActionState`, bukan state lokal.

**4. Password demo tetap hanya di server** (`src/app/login/actions.ts`, SV-16):

- Password dibaca `resolveDemoPassword()` (env `DEMO_ACCOUNT_PASSWORD` atau fallback development), tidak pernah masuk bundle client.
- Action menolak eksekusi bila `NODE_ENV === 'production'` (guard ganda: tombol juga disembunyikan).
- Role divalidasi terhadap `DEMO_ACCOUNTS` di server sebelum `login()` dipanggil.
- Server Action selalu POST, sehingga kredensial tidak pernah masuk ke query URL, riwayat, atau bundle.

**5. Kebersihan URL** (`src/app/login/page.tsx` + `src/lib/navigation.ts`, SV-17):

- `resolveSafeNextPath` hanya menerima path internal; menolak `//host`, `http(s)://host`, `javascript:`, backslash, karakter kontrol, dan nilai non-string.
- Bila URL login memuat parameter `username` atau `password` (link lama/bookmark), halaman langsung `redirect` ke `/login` (atau `/login?next=...` yang sudah disanitasi).
- Login manual via JavaScript tetap memakai `POST /api/auth/login` dengan body JSON.

**6. Konsistensi validasi login** (`src/server/validation/user.ts`, SV-14):

- `loginSchema` memakai `usernameSchema` yang sama dengan pembuatan akun (trim, lowercase, 3–32 karakter).
- Route login mengembalikan `cache-control: no-store`.

### Berkas yang berubah

| Berkas | Perubahan |
|---|---|
| `next.config.ts` | `allowedDevOrigins` dari IP LAN + `ALLOWED_DEV_ORIGINS` |
| `src/app/login/actions.ts` | Server Action login demo berbasis `FormData` (baru) |
| `src/lib/demo-accounts.ts` | Daftar akun demo tanpa password + resolver password server-only (baru) |
| `src/lib/navigation.ts` | `resolveSafeNextPath` anti open-redirect (baru) |
| `src/components/auth/login-form.tsx` | Quick Fill `<form action>`; form login `method="post"`; password demo dihapus dari client |
| `src/app/login/page.tsx` | Pembersihan parameter kredensial, sanitasi `next`, pesan `error=1` |
| `src/server/validation/user.ts` | `loginSchema` bersama |
| `src/app/api/auth/login/route.ts` | Menerima JSON & form-urlencoded, redirect 303, `no-store` |
| `src/server/__tests__/loginSecurity.test.ts` | Test open redirect, normalisasi login, akun demo |

> Catatan operasional: fallback password `f2m12345` harus sama dengan `prisma/seed.ts`. Bila seeder diubah, set `DEMO_ACCOUNT_PASSWORD` pada environment development agar Quick Fill tetap berfungsi. Bila aplikasi diakses lewat domain/tunnel, daftarkan hostname-nya di `ALLOWED_DEV_ORIGINS` agar halaman tetap interaktif saat development.

---

## 9. Verifikasi

Jalankan dari root proyek:

```bash
npx tsc --noEmit      # harus tanpa error
npx vitest run        # 145 test / 15 file harus lulus
npx eslint            # tanpa error
npm run build         # build produksi harus sukses
```

Test khusus sinkronisasi validasi: `src/server/__tests__/validationSync.test.ts`
Test khusus keamanan login: `src/server/__tests__/loginSecurity.test.ts`

Cakupan test tersebut:

1. `projectUpdateSchema` menolak payload kosong dan `leadTimes: {}`.
2. `leadTimes` parsial diterima.
3. `contractUpsertSchema` menerima kontrak tanpa DP/retensi (service wajib mempertahankan nilai lama).
4. `purchaseOrderUpsertSchema` menerima `{ id, mosTargetDate }` (PATCH parsial/LAPANGAN).
5. PO baru tanpa `budgetItemId` atau tanpa `poValue` ditolak.
6. Split PO menerima banyak PO bernilai penuh dan menolak PO tanpa nilai.
7. `resolveSafeNextPath` menolak URL eksternal, protocol-relative, backslash, skema berbahaya, dan karakter kontrol.
8. `loginSchema` menormalkan username dan menolak password kosong/username terlalu panjang.
9. Data `DEMO_ACCOUNTS` yang dikirim ke client tidak memuat password.
10. `demoLoginAction` menolak role yang tidak terdaftar tanpa menyentuh database.

### Uji end-to-end login (Chrome headless)

Dijalankan terhadap dev server di `http://192.168.0.19:3000` (origin LAN yang sebelumnya gagal):

| Skenario | Hasil |
|---|---|
| Quick Fill 5 role (klik tepat setelah `domcontentloaded`, sebelum hidrasi) | seluruhnya masuk ke `/` + cookie `f2m_session` |
| Quick Fill tanpa JavaScript | masuk ke `/` + cookie |
| Login manual dengan JavaScript | masuk ke `/` + cookie |
| Login manual tanpa JavaScript (form native) | `303` → `/`, cookie aktif, **tidak ada** `username`/`password` di URL |
| Login manual tanpa JavaScript dengan password salah | `/login?error=1` + pesan galat tampil |
| `GET /login?username=admin&password=f2m12345` | `307` → `/login` (kredensial dibersihkan) |
| HTML `/login` | tidak mengandung `f2m12345` |

---

## 10. Riwayat perubahan

| Tanggal | Perubahan |
|---|---|
| 15-12-2026 | Audit awal services ↔ validation; perbaikan SV-01 s.d. SV-10; penambahan test `validationSync.test.ts`; dokumentasi ini dibuat. |
| 15-12-2026 | Perbaikan login & Quick Fill (SV-14, SV-16, SV-17): login satu-klik via Server Action, sanitasi `next`, pembersihan kredensial dari URL, dan test `loginSecurity.test.ts`. |
| 15-12-2026 | Perbaikan akar masalah login demo (SV-18 s.d. SV-20): `allowedDevOrigins` agar halaman ter-hydrate di origin LAN, form login `method="post"` + dukungan `form-urlencoded` di route login, dan Quick Fill berbasis `<form action>` yang tetap bekerja tanpa JavaScript. |
