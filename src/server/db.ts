import { PrismaClient } from '@prisma/client';
import type { Prisma } from '@prisma/client';

/**
 * Singleton PrismaClient yang aman untuk hot-reload Next.js.
 * Saat development, instance disimpan di `globalThis` agar tidak membuat
 * koneksi baru setiap kali modul dievaluasi ulang.
 */
const globalForPrisma = globalThis as unknown as { __f2mPrisma?: PrismaClient };

function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    log: process.env.NODE_ENV === 'production' ? ['error'] : ['warn', 'error'],
  });
}

export const db: PrismaClient = globalForPrisma.__f2mPrisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__f2mPrisma = db;
}

export { PrismaClient };
export type { Prisma };

/** Klien Prisma biasa maupun klien di dalam transaksi interaktif. */
export type DbClient = PrismaClient | Prisma.TransactionClient;

export const TRANSACTION_OPTIONS = Object.freeze({
  maxWait: 10_000,
  timeout: 20_000,
});

/**
 * Menjalankan mutasi dalam satu transaksi interaktif dengan batas waktu yang
 * cukup untuk regenerasi jadwal cash out seluruh proyek.
 */
export async function withTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { maxWait?: number; timeout?: number },
): Promise<T> {
  return db.$transaction(fn, { ...TRANSACTION_OPTIONS, ...options });
}
