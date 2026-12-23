/**
 * Impor daftar material dari file markdown di root proyek ke Master Material.
 *
 * Sumber dan kategori:
 * - "Download Daftar Material Kabel (.md).md"        -> UTAMA
 * - "Download daftar_material_pipa_bs.md"            -> UTAMA
 * - "Download Daftar Material Pipa PVC & PPR (.md).md" -> UTAMA
 * - "Download Daftar Material Fitting BS (.md).md"   -> BANTU
 *
 * Aturan:
 * - Satuan dibaca dari kolom SATUAN tiap baris tabel.
 * - Nama dinormalisasi (uppercase, spasi dirapikan, kutip tipografis -> ") lalu
 *   dideduplikasi per (nama, satuan), sama seperti validasi duplikat di
 *   masterDataService.createMaterial.
 * - Kode dibuat otomatis berurutan MAT-0001, MAT-0002, ... mengikuti nextCode.
 * - Idempoten: nama + satuan yang sudah ada di database dilewati.
 *
 * Jalankan: npx tsx --env-file=.env scripts/import-material-master.ts
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PrismaClient, type MaterialCategory } from '@prisma/client';

const prisma = new PrismaClient();

interface Source {
  file: string;
  category: MaterialCategory;
}

const SOURCES: readonly Source[] = [
  { file: 'Download Daftar Material Kabel (.md).md', category: 'UTAMA' },
  { file: 'Download daftar_material_pipa_bs.md', category: 'UTAMA' },
  { file: 'Download Daftar Material Pipa PVC & PPR (.md).md', category: 'UTAMA' },
  { file: 'Download Daftar Material Fitting BS (.md).md', category: 'BANTU' },
];

interface ParsedMaterial {
  name: string;
  unit: string;
}

function normalizeName(raw: string): string {
  return raw
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function normalizeUnit(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().toUpperCase();
}

function parseMaterials(content: string): ParsedMaterial[] {
  const materials: ParsedMaterial[] = [];

  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$/);
    if (!match) continue;
    if (/^-+$/.test(match[1]) || match[1].trim().toUpperCase() === 'MATERIAL') continue;
    materials.push({ name: normalizeName(match[1]), unit: normalizeUnit(match[2]) });
  }

  return materials;
}

function nextCode(used: Set<string>): string {
  for (let index = 1; index <= 9999; index += 1) {
    const candidate = `MAT-${String(index).padStart(4, '0')}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }

  const fallback = `MAT-${Date.now()}`;
  used.add(fallback);
  return fallback;
}

function materialKey(name: string, unit: string): string {
  return `${name.toUpperCase()}|${unit}`;
}

async function main(): Promise<void> {
  const rootDir = process.cwd();

  const existing = await prisma.materialMaster.findMany({
    select: { code: true, name: true, unit: true },
  });
  const usedCodes = new Set(existing.map((row) => row.code));
  const existingKeys = new Set(existing.map((row) => materialKey(row.name, row.unit)));

  let totalImported = 0;

  for (const source of SOURCES) {
    const content = readFileSync(path.join(rootDir, source.file), 'utf8');
    const parsed = parseMaterials(content);

    const unique = new Map<string, ParsedMaterial>();
    for (const material of parsed) {
      const key = materialKey(material.name, material.unit);
      if (!unique.has(key)) unique.set(key, material);
    }

    const data: {
      code: string;
      name: string;
      category: MaterialCategory;
      unit: string;
    }[] = [];
    let skipped = 0;

    for (const [key, material] of unique) {
      if (existingKeys.has(key)) {
        skipped += 1;
        continue;
      }

      data.push({
        code: nextCode(usedCodes),
        name: material.name,
        category: source.category,
        unit: material.unit,
      });
      existingKeys.add(key);
    }

    if (data.length > 0) {
      await prisma.materialMaster.createMany({ data });
    }

    totalImported += data.length;

    console.log(
      [
        source.file,
        `  baris: ${parsed.length} | unik: ${unique.size} | sudah ada: ${skipped} | diimpor: ${data.length} (${source.category})`,
        `  kode baru: ${data.length > 0 ? `${data[0].code} - ${data[data.length - 1].code}` : '-'}`,
      ].join('\n'),
    );
  }

  console.log(`TOTAL diimpor: ${totalImported}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
