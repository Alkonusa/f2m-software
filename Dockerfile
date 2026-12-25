FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN ./node_modules/.bin/prisma generate
RUN npm run build
RUN ./node_modules/.bin/esbuild prisma/seed.ts --bundle --platform=node --target=node20 --format=cjs --outfile=prisma/seed.js --external:@prisma/client --external:bcryptjs --external:decimal.js --external:date-fns

FROM base AS runner
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

# Seluruh node_modules (termasuk transitive/deps Prisma CLI seperti 'effect',
# @prisma/config, engines, serta @prisma/client hasil generate) agar `db push`
# dan `seed.js` berjalan normal tanpa MODULE_NOT_FOUND.
COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules

# Output standalone Next.js (server.js mandiri) + static & public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

# Artefak Prisma untuk sinkronisasi skema + seed saat container start
COPY --from=builder --chown=nextjs:nodejs /app/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=builder --chown=nextjs:nodejs /app/prisma/migrations ./prisma/migrations
COPY --from=builder --chown=nextjs:nodejs /app/prisma/seed.js ./prisma/seed.js

USER nextjs
EXPOSE 3000
CMD ["sh", "-c", "set -e; node ./node_modules/prisma/build/index.js db push --skip-generate --accept-data-loss; node prisma/seed.js; exec node server.js"]
