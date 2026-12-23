# 02 — Arsitektur dan Konvensi Kode

## 1. Stack teknologi

| Lapisan | Teknologi | Versi baseline |
| --- | --- | --- |
| Framework | Next.js App Router | `16.5.1` |
| UI runtime | React / React DOM | `19.3.1` |
| Bahasa | TypeScript (`strict: true`) | `^5` |
| Database | PostgreSQL | 16 (image `postgres:16-alpine`) |
| ORM | Prisma Client & CLI | `^6.19.3` |
| Styling | Tailwind CSS + `@tailwindcss/turbopack` | `4.3.3` |
| Validasi | Zod | `^4.6.7` |
| Presisi uang | decimal.js | `^10.6.0` |
| Tanggal | date-fns | `^4.4.0` |
| Grafik | Recharts | `^3.11.3` |
| Excel | ExcelJS | `^4.4.0` |
| Hash password | bcryptjs | `^3.0.3` |
| Ikon | lucide-react | `^1.91.0` |
| Unit/component test | Vitest + Testing Library + jsdom | `^5.1.2` |

`package.json` skrip yang harus ada: `dev`, `build`, `start`, `lint`, `test` (`vitest run`), `test:watch`, `typecheck` (`tsc --noEmit`), `db:generate`, `db:push`, `db:migrate`, `db:seed`, dan `build:seed` (esbuild seeder).

> Catatan: Next.js versi ini memiliki perubahan breaking dibanding pengetahuan umum. Dokumentasi lokalnya ada di `node_modules/next/dist/docs/`; baca sebelum menulis kode framework.

## 2. Prinsip lapisan

Aplikasi dibagi menjadi tiga lapisan dengan aturan ketergantungan satu arah:

```
src/app  ──────►  src/server  ──────►  src/core/engine
(UI & API)        (service, auth,        (fungsi murni)
                   RBAC, Prisma)
   │                   │
   └───────────────────┴──────►  src/lib (helper murni/klien)
```

### 2.1 `src/core/engine` — perhitungan murni

- **Dilarang** mengimpor `react`, `next`, `@prisma/client`, atau melakukan I/O (database, file, jaringan).
- Hanya boleh memakai TypeScript murni, `decimal.js`, `date-fns`, dan helper murni lain.
- Setiap fungsi diekspor lewat `src/core/engine/index.ts`.
- Setiap modul memiliki unit test di `src/core/engine/__tests__/`.
- Aturan kemurnian ditegakkan oleh test `purity.test.ts`.
- Modul: `cashInCalculator`, `paymentTerms`, `liquidityEngine`, `poSplitter`, `portfolioCashFlow`, `cashFlowChart`, `billingKpi`, `billingMatrix`, `financePo`, `financeBilling`, `budgetFpb`, `fpbBudget`, `estimation`, `operational`, `progressComparison`, `purchasingPo`, `poTotals`, `period`, `dates`, `decimal`.

### 2.2 `src/server` — orkestrasi backend

| Folder/berkas | Tanggung jawab |
| --- | --- |
| `db.ts` | Singleton Prisma Client |
| `errors.ts` | `AppError` + turunan, `normalizeError`, `toErrorResponse`, `logRouteError` |
| `auth/` | cookie sesi, token HMAC, `requireAuth`, `requireRole`, bcrypt, current user |
| `rbac/` | `constants.ts` (entity, field, action policy), `access.ts`, `permissions.ts`, `audit.ts` |
| `validation/` | Seluruh skema Zod per domain |
| `services/` | Logika bisnis, transaksi, DTO. Tidak boleh mengembalikan model Prisma mentah. |
| `export/` | Pembuatan workbook Excel |
| `serializers.ts` | Konversi `Decimal`/`Date` ke DTO |
| `__tests__/` | Test server, RBAC, error |

### 2.3 `src/app` — Next.js App Router

- `api/**/route.ts`: route handler tipis. Pola wajib:

  ```ts
  export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
    let userId: string | undefined;
    try {
      const user = await requireAuth();
      userId = user.id;
      const { id } = await params;
      const body = await request.json().catch(() => null);
      const result = await someService(user.id, id, body);
      return Response.json({ result }, { status: 201 });
    } catch (error) {
      return toErrorResponse(error, { route: '/api/...', method: 'POST', userId });
    }
  }
  ```

- `page.tsx`: Server Component membaca user dan data awal, lalu meneruskan `userRole`/DTO ke komponen client.
- Komponen client berada di `src/components/<modul>/`.
- Tidak ada logika bisnis di komponen; perhitungan dilakukan server atau engine murni.

### 2.4 `src/lib` dan `src/test`

- `src/lib` berisi helper lintas lapisan: `api.ts` (`apiRequest`, `errorMessage`), `roles.ts` (daftar role per modul), `app-navigation.ts`, `navigation.ts` (safe redirect), `format.ts`, `money.ts`, `decimal-input.ts`, `demo-accounts.ts`, `master.ts`, `operasional.ts`, `dto.ts`, `cn.ts`.
- `src/test/setup.ts` menyiapkan jsdom dan matcher jest-dom; `fixtures.ts` menyediakan data uji.

## 3. Struktur folder

```
prisma/
  schema.prisma          # 30 model, 19 enum
  seed.ts / seed.js      # seeder demo & produksi
src/
  middleware.ts          # gerbang sesi Edge
  app/
    layout.tsx, page.tsx, globals.css
    login/
    projects/[id]/
    finance/{po,tagihan}/
    purchasing/po/
    estimasi/budget/[idproject]/
    operasional/fpb/{addendum,overbudget}/
    master/, master/proyek/[id]/
    admin/{users,activity-logs}/
    api/**/route.ts
  components/
    ui/ (button, field, modal, toast, dll.)
    layout/ (app-shell, sidebar, header, notification-bell)
    auth/, dashboard/, projects/, finance/, purchasing/, estimation/,
    operasional/, master/, admin/
  core/engine/
  server/{auth,rbac,services,validation,export}/
  lib/
  test/
docs/
  rebuild-spec/
scripts/                 # verify-* dan dump-xlsx
Dockerfile, docker-compose.yml, .env.example
```

## 4. Siklus satu request

1. **Middleware Edge** (`src/middleware.ts`): memverifikasi cookie sesi bertanda tangan. Path publik: `/login` dan `/api/auth/*`. Tanpa sesi: API mendapat `401` JSON, halaman dialihkan ke `/login?next=...`. Middleware hanya boleh mengimpor `auth/token.ts` (Web Crypto, Edge-safe), bukan `auth/session.ts`.
2. **Route handler**: `requireAuth()` memuat user aktif dari sesi; parameter dinamis di-`await` (Next 16).
3. **Validasi**: service mem-parse payload dengan Zod; input mentah tidak pernah dipakai langsung.
4. **Otorisasi**: service memanggil `authorizeGlobalAccess` atau `authorizeProjectAccess` (role global + keanggotaan proyek + role efektif), lalu `assertFieldPermissions` untuk perubahan field.
5. **Transaksi**: mutasi berjalan dalam `withTransaction`; log audit ditulis pada transaksi yang sama.
6. **DTO**: hasil Prisma dipetakan ke DTO (`Decimal` → string uang, `Date` → `YYYY-MM-DD`).
7. **Respons**: `Response.json` dengan status sukses, atau `toErrorResponse(error, { route, method, userId })`.

## 5. Konvensi data

- **Uang** tidak pernah dikirim sebagai `number`; gunakan `moneyString`/`percentageString` pada input dan `decimalToMoneyString` pada output.
- **Tanggal** dikirim `YYYY-MM-DD` (`isoDateString`); kolom database `@db.Date` dinormalkan dengan `formatDatabaseDate` agar tidak bergeser zona waktu.
- **Periode** selalu pasangan integer `periodYear` + `periodMonth`, bukan nama bulan. Manipulasi tanggal memakai `date-fns`.
- **ID** string `cuid`, divalidasi `idString` (1–64 karakter).
- **Timezone bisnis** WIB (UTC+7) untuk keterlambatan pembayaran dan penomoran dokumen.

## 6. Keamanan

- Sesi memakai cookie HTTP-only bertanda tangan HMAC (`AUTH_SECRET`, minimal 16 karakter), TTL default 8 jam (maks. 720), `COOKIE_SECURE=true` hanya di HTTPS.
- Password di-hash bcrypt (`BCRYPT_COST` 8–15, default 12) dan minimal 8 karakter.
- Open redirect dicegah `resolveSafeNextPath`: hanya path internal, tanpa `//`, backslash, atau karakter kontrol.
- CSRF: tidak ada token CSRF terpisah; API memakai cookie `SameSite`/same-origin dan route login form. Jangan menambahkan cross-origin access.
- Rahasia tidak boleh masuk image; lihat `.gitignore`/`.dockerignore`.

## 7. Audit dan governance

- Setiap CREATE/UPDATE/DELETE pada entitas terdaftar menulis `ActivityLog` (`userId`, `action`, `entityName`, `entityId`, `oldValue`, `newValue`, `ipAddress?`) dalam transaksi yang sama.
- `PeriodSnapshot` membekukan payload Cash Flow. Mutasi yang menyentuh periode tertutup ditolak `409`; pembukaan kembali hanya `ADMIN`/`DIREKSI` dengan alasan dan tercatat.

## 8. Strategi pengujian

| Perintah | Cakupan |
| --- | --- |
| `npx vitest run` | Seluruh test (engine, server, lib, komponen) |
| `npx vitest run src/core/engine` | Rumus murni |
| `npx vitest run src/components` | Komponen jsdom |
| `npx tsc --noEmit` | Typecheck ketat |
| `npx next build` | Build produksi |

Test harus menguji perilaku publik (fungsi, endpoint, komponen), bukan detail implementasi. Untuk rebuild, test yang sama dijadikan acceptance contract: hasil rebuild dinyatakan setara bila seluruh test lulus tanpa melemahkan assertion.

## 9. Larangan yang harus dipatuhi

1. Jangan mengimpor Prisma/React/Next ke `src/core/engine`.
2. Jangan memakai `number` untuk penjumlahan, pembagian, atau agregasi nominal uang.
3. Jangan mencocokkan periode memakai nama bulan string.
4. Jangan menaruh otorisasi hanya di UI; backend wajib menolak dengan `403`.
5. Jangan melakukan `catch` kosong; setiap error route handler dinormalisasi.
6. Jangan mengubah atau menghapus data periode tertutup tanpa reopen yang sah.
7. Jangan mengembalikan objek Prisma mentah (`Decimal`, `Date`, relasi internal) dari service.
