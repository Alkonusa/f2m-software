/**
 * Normalisasi input nominal/decimal dari pengguna:
 * - buang spasi,
 * - hapus pemisah ribuan titik bila format ribuan Indonesia (15.000.000),
 * - ubah koma desimal menjadi titik (20,5 → 20.5).
 */
export function sanitizeDecimalInput(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) return '';

  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(trimmed)) {
    return trimmed.replace(/\./g, '').replace(',', '.');
  }

  if (/^\d+,\d+$/.test(trimmed)) {
    return trimmed.replace(',', '.');
  }

  return trimmed.replace(/,/g, '');
}
