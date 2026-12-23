/**
 * Nomor formulir manual untuk dokumen operasional (FPB, TTM, FPMP).
 *
 * Nomor asli berasal dari kertas formulir permintaan/penerimaan, sehingga
 * diinput pengguna. Nilai dinormalisasi (trim, spasi dirapatkan, uppercase)
 * lalu dicek unik per proyek oleh database (`@@unique([projectId, formNumber])`).
 */

export const FORM_NUMBER_MIN_LENGTH = 3;
export const FORM_NUMBER_MAX_LENGTH = 80;

/** Huruf, angka, spasi, dan pemisah yang lazim dipakai pada nomor formulir. */
const FORM_NUMBER_PATTERN = /^[A-Z0-9][A-Z0-9 /._()-]*$/u;

/** Normalisasi nomor formulir sebelum disimpan/dibandingkan. */
export function normalizeFormNumber(value: string): string {
  return value.trim().replace(/\s+/gu, ' ').toUpperCase();
}

/**
 * Validasi nomor formulir ternormalisasi.
 * Mengembalikan pesan kesalahan berbahasa Indonesia, atau `null` bila valid.
 */
export function validateFormNumber(value: string): string | null {
  const normalized = normalizeFormNumber(value);

  if (normalized.length === 0) {
    return 'Nomor formulir wajib diisi.';
  }

  if (normalized.length < FORM_NUMBER_MIN_LENGTH) {
    return `Nomor formulir minimal ${FORM_NUMBER_MIN_LENGTH} karakter.`;
  }

  if (normalized.length > FORM_NUMBER_MAX_LENGTH) {
    return `Nomor formulir maksimal ${FORM_NUMBER_MAX_LENGTH} karakter.`;
  }

  if (!FORM_NUMBER_PATTERN.test(normalized)) {
    return 'Nomor formulir hanya boleh berisi huruf, angka, spasi, dan karakter / - . _ ( ).';
  }

  return null;
}

/** `true` bila nomor formulir valid setelah dinormalisasi. */
export function isValidFormNumber(value: string): boolean {
  return validateFormNumber(value) === null;
}
