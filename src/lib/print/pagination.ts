/** Memecah daftar item menjadi halaman cetak. Daftar kosong tetap satu halaman. */
export function paginate<T>(items: readonly T[], perPage: number): T[][] {
  const size = Math.max(1, Math.trunc(perPage));

  if (items.length === 0) {
    return [[]];
  }

  const pages: T[][] = [];

  for (let index = 0; index < items.length; index += size) {
    pages.push(items.slice(index, index + size));
  }

  return pages;
}
