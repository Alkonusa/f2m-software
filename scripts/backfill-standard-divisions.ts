/**
 * Backfill 5 divisi pekerjaan standar (A–E) untuk semua proyek yang belum
 * memilikinya. Idempoten: proyek yang sudah lengkap dilewati.
 *
 * Skrip ini pelengkap self-heal di `getProjectDetail` — berguna saat deploy
 * agar seluruh proyek langsung pulih tanpa menunggu tiap proyek dibuka.
 *
 * Catatan: skrip ini tidak menulis ActivityLog (tidak ada userId pelaku);
 * divisi yang dibuat lewat halaman proyek tetap tercatat normal.
 *
 * Jalankan: npx tsx --env-file=.env scripts/backfill-standard-divisions.ts
 */
import { PrismaClient } from '@prisma/client';

const STANDARD_DIVISIONS = [
  { code: 'A', name: 'PEKERJAAN HVAC', sortOrder: 1 },
  { code: 'B', name: 'PEKERJAAN MEKANIKAL', sortOrder: 2 },
  { code: 'C', name: 'PEKERJAAN ELEKTRIKAL', sortOrder: 3 },
  { code: 'D', name: 'PEKERJAAN ELEKTRONIK', sortOrder: 4 },
  { code: 'E', name: 'PEKERJAAN LAIN-LAIN', sortOrder: 5 },
] as const;

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const projects = await prisma.project.findMany({
    select: { id: true, code: true },
    orderBy: { code: 'asc' },
  });

  let totalCreated = 0;

  for (const project of projects) {
    const existing = await prisma.division.findMany({
      where: { projectId: project.id },
      select: { code: true },
    });
    const existingCodes = new Set(existing.map((row) => row.code));
    const missing = STANDARD_DIVISIONS.filter(
      (division) => !existingCodes.has(division.code),
    );

    if (missing.length === 0) {
      console.log(`${project.code}: divisi lengkap, dilewati.`);
      continue;
    }

    await prisma.division.createMany({
      data: missing.map((division) => ({
        projectId: project.id,
        code: division.code,
        name: division.name,
        sortOrder: division.sortOrder,
      })),
    });

    totalCreated += missing.length;
    console.log(
      `${project.code}: menambah ${missing.length} divisi (${missing
        .map((division) => division.code)
        .join(', ')}).`,
    );
  }

  console.log(`Selesai. ${totalCreated} divisi ditambahkan.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
