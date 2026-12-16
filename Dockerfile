# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Base: Node 20 Alpine + OpenSSL (dibutuhkan engine Prisma)
# ---------------------------------------------------------------------------
FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---------------------------------------------------------------------------
# Dependensi penuh (untuk build)
# ---------------------------------------------------------------------------
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# ---------------------------------------------------------------------------
# Dependensi produksi (untuk runtime: Prisma CLI, engine, dsb.)
# ---------------------------------------------------------------------------
FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# ---------------------------------------------------------------------------
# Build aplikasi Next.js (output standalone)
# ---------------------------------------------------------------------------
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN ./node_modules/.bin/prisma generate
RUN npm run build

# Compile seeder TypeScript menjadi JavaScript mandiri. Dependensi runtime
# (Prisma Client, bcryptjs, decimal.js, date-fns) dibiarkan eksternal karena
# sudah tersedia di stage runner; engine kalkulasi ikut di-bundle.
RUN ./node_modules/.bin/esbuild prisma/seed.ts \
      --bundle \
      --platform=node \
      --target=node20 \
      --format=cjs \
      --outfile=prisma/seed.js \
      --external:@prisma/client \
      --external:bcryptjs \
      --external:decimal.js \
      --external:date-fns

# ---------------------------------------------------------------------------
# Runtime
# ---------------------------------------------------------------------------
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

# Pertama: seluruh dependensi produksi (termasuk Prisma CLI untuk migrate).
COPY --from=prod-deps /app/node_modules ./node_modules

# Lalu hasil standalone (menimpa subset node_modules dengan artefak ter-trace).
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma

# Regenerasi client di lokasi final agar sesuai binary engine Alpine.
# Selalu memakai binary lokal agar versi sama persis dengan package.json
# (tidak ada unduhan Prisma lain saat build/runtime).
RUN ./node_modules/.bin/prisma generate

RUN chown -R nextjs:nodejs /app

USER nextjs
EXPOSE 3000

# Startup produksi:
# 1. `db push` menyinkronkan skema tanpa menghapus data (migrasi proyek belum
#    memuat seluruh model, mis. `notifications`).
# 2. Seeder produksi hanya membuat/menyegarkan akun ADMIN awal.
# 3. Server standalone Next.js.
CMD ["sh", "-c", "set -e; ./node_modules/.bin/prisma db push --skip-generate; node prisma/seed.js; exec node server.js"]
