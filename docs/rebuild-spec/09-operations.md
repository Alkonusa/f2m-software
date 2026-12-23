# 09 — Operasional, Environment, dan Deployment

## 1. Prasyarat

- Node.js 20 (Dockerfile memakai `node:20-alpine`; dev lokal boleh lebih baru).
- PostgreSQL 16 (lokal atau container `postgres:16-alpine`).
- npm dengan `package-lock.json` yang sama dengan baseline.

## 2. Variabel environment

Seluruh konfigurasi dibaca server-side; tidak ada `NEXT_PUBLIC_*`.

| Variabel | Wajib | Default | Fungsi |
| --- | --- | --- | --- |
| `DATABASE_URL` | ya | — | Koneksi Prisma PostgreSQL |
| `POSTGRES_USER` | ya (compose) | — | User database container |
| `POSTGRES_PASSWORD` | ya (compose) | — | Password database; gunakan karakter URL-safe atau percent-encoding |
| `POSTGRES_DB` | ya (compose) | — | Nama database |
| `DB_PORT` | tidak | `5432` | Port host database |
| `APP_PORT` | tidak | `3000` | Port host aplikasi |
| `AUTH_SECRET` | ya | — | Secret HMAC cookie sesi, minimal 16 karakter |
| `AUTH_SESSION_TTL_HOURS` | tidak | `8` | Masa berlaku sesi (maks. 720) |
| `COOKIE_SECURE` | tidak | `false` | `true` hanya bila diakses via HTTPS |
| `BCRYPT_COST` | tidak | `12` | Biaya hash password (8–15) |
| `CRON_SECRET` | disarankan | — | Secret header `x-cron-secret` untuk endpoint cron; kosong = cron hanya via sesi ADMIN |
| `DEMO_ACCOUNT_PASSWORD` | tidak | `f2m12345` (non-produksi) | Password akun demo |
| `ADMIN_USERNAME` | produksi | `admin` | Username ADMIN awal |
| `ADMIN_EMAIL` | produksi | `admin@f2m.co.id` | Email ADMIN awal |
| `ADMIN_NAME` | produksi | `Administrator Sistem` | Nama ADMIN awal |
| `ADMIN_PASSWORD` | produksi | — | Password ADMIN awal, minimal 8 karakter |
| `ADMIN_RESET_PASSWORD` | tidak | `false` | `true` menimpa password ADMIN saat startup |
| `ALLOWED_DEV_ORIGINS` | tidak | — | Origin tambahan untuk resource development (khusus dev) |
| `DUMP_FILE` | tidak | — | File Excel untuk `scripts/dump-xlsx.mjs` |

Salin `.env.example` menjadi `.env`; jangan pernah meng-commit `.env` asli.

## 3. Menjalankan di lokal

```bash
# 1. Siapkan PostgreSQL (docker)
docker compose up -d db

# 2. Konfigurasi
cp .env.example .env
# isi AUTH_SECRET, DATABASE_URL, POSTGRES_*, ADMIN_PASSWORD

# 3. Dependensi & database
npm ci
npx prisma generate
npx prisma db push
npx prisma db seed

# 4. Jalankan
npm run dev
```

Buka `http://localhost:3000/login` dan masuk dengan akun demo (lihat `00-baseline.md`).

Perintah lain:

```bash
npm run typecheck     # tsc --noEmit
npm test              # vitest run
npm run build         # next build
npm run build:seed    # compile prisma/seed.ts -> seed.js (esbuild)
```

## 4. Seeder

`prisma/seed.ts` bersifat idempoten (upsert / `createMany({ skipDuplicates })`).

- **Mode produksi** (`NODE_ENV=production`): hanya `upsert` akun ADMIN awal dari `ADMIN_*`. Password hanya di-set saat akun dibuat, kecuali `ADMIN_RESET_PASSWORD=true`.
- **Mode demo** (selain produksi): 8 akun demo, 1 proyek sampel lengkap (divisi, kontrak, item PB, PO, termin, progres rencana/realisasi), serta 1000 baris master supplier/material/subkon per jenis dengan kode berurutan.

Menjalankan seeder dua kali tidak boleh menambah data ganda.

## 5. Docker

Dockerfile multi-stage:

1. `deps` / `prod-deps`: `npm ci` (produksi tanpa dev).
2. `builder`: `prisma generate`, `next build` (output standalone), lalu esbuild seeder → `prisma/seed.js`.
3. `runner`: Node 20 Alpine, user non-root `nextjs`, menyalin standalone + static + public + prisma, `prisma generate` di lokasi final, expose 3000.

Perintah startup container:

```sh
set -e
./node_modules/.bin/prisma db push --skip-generate
node prisma/seed.js
exec node server.js
```

`db push` dipakai karena folder migrasi belum memuat seluruh model aktual; perintah ini menambah tabel/kolom tanpa menghapus data. Untuk perubahan yang menghapus kolom secara sengaja, gunakan `--accept-data-loss` hanya setelah backup.

Build & jalankan:

```bash
docker build -t <user>/f2m-mos-cashflow:latest .
docker push <user>/f2m-mos-cashflow:latest
docker compose up -d
```

`docker-compose.yml` menyediakan service `db` (aktif, dengan healthcheck `pg_isready` dan volume `db_data`) serta contoh service `app` (saat ini dikomentari). Saat mengaktifkan `app`: gunakan `env_file: .env`, override `DATABASE_URL` ke `db:5432`, set `AUTH_SECRET` dan `ADMIN_PASSWORD` fail-fast, dan `depends_on db: condition: service_healthy`.

## 6. Cron pengingat

Endpoint: `GET`/`POST /api/cron/overdue-reminders`.

- Otentikasi: header `x-cron-secret: <CRON_SECRET>` atau `Authorization: Bearer <CRON_SECRET>`; fallback sesi `ADMIN`.
- Jadwalkan **08:00 WIB = 01:00 UTC** setiap hari (cron host atau sidecar Docker):

```cron
0 1 * * * curl -fsS -X POST -H "x-cron-secret: $CRON_SECRET" http://app:3000/api/cron/overdue-reminders
```

- Pengingat termin: terlambat ≥ 14 hari, berulang per siklus 14 hari.
- Pengingat tagihan: jatuh tempo ≥ 2 hari untuk tagihan belum lunas.
- Tanpa cron, `NotificationBell` menyinkronkan maksimal 1× per hari per sesi saat `KEUANGAN` membuka aplikasi; unique constraint tetap mencegah duplikasi.

## 7. Timezone dan tanggal

- Zona bisnis: **WIB (UTC+7)**. Perhitungan hari terlambat dan periode penomoran dokumen memakai WIB.
- Tanggal bisnis disimpan sebagai kolom `@db.Date`; jangan menyimpan jam pada tanggal bisnis.
- Di API, tanggal dikirim `YYYY-MM-DD`; format ulang hanya untuk tampilan.

## 8. Keamanan operasional

- `.env`, kunci privat, `secrets/`, dan credential tidak boleh masuk git atau image Docker.
- `AUTH_SECRET` dan `CRON_SECRET` dibuat acak kuat (`openssl rand -base64 48`) dan berbeda per lingkungan.
- `COOKIE_SECURE=true` bila ada reverse proxy HTTPS.
- Password minimal 8 karakter; hash bcrypt.
- Backup database sebelum `db push` yang berpotensi menghapus kolom.
- Rotasi kredensial database dan ADMIN secara berkala.

## 9. Troubleshooting

| Gejala | Penyebab umum | Solusi |
| --- | --- | --- |
| `EPERM ... query_engine-windows.dll.node` saat `prisma generate` | Dev server Windows masih mengunci engine | Hentikan `npm run dev`/proses Node, lalu ulangi |
| `P1001` koneksi database gagal | PostgreSQL belum jalan / URL salah | `docker compose up -d db`, periksa `DATABASE_URL` |
| `db push` ingin menghapus data | Schema berubah menghapus kolom | Backup lalu `--accept-data-loss` jika disengaja |
| Login gagal setelah deploy | Seeder tidak dijalankan / password tidak di-reset | Jalankan seeder; `ADMIN_RESET_PASSWORD=true` sekali |
| Cron tidak membuat notifikasi | `CRON_SECRET` kosong/salah atau tanggal belum terlambat | Periksa secret dan tanggal efektif termin |
| Error 500 tanpa detail | Error tak terduga | Cari `[api-error]` di log server dengan route/method/userId |

## 10. Observability

- Error 5xx dicatat terstruktur: `console.error('[api-error]', { timestamp, route, method, userId, status, code, prismaCode, name, message })`.
- Error 4xx tidak dianggap error tak terduga dan tidak dicatat sebagai 5xx.
- Tidak ada integrasi APM; log container adalah sumber utama.
