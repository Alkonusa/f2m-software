import { randomInt } from 'node:crypto';

import { hash, compare } from 'bcryptjs';

const DEFAULT_BCRYPT_COST = 10;

const TEMP_PASSWORD_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const TEMP_PASSWORD_LOWER = 'abcdefghijkmnopqrstuvwxyz';
const TEMP_PASSWORD_DIGIT = '23456789';
const TEMP_PASSWORD_ALPHABET = `${TEMP_PASSWORD_UPPER}${TEMP_PASSWORD_LOWER}${TEMP_PASSWORD_DIGIT}`;

/** Panjang baku password sementara yang dibuat Admin. */
export const TEMPORARY_PASSWORD_LENGTH = 12;

function randomChar(source: string): string {
  return source.charAt(randomInt(source.length));
}

export function resolveBcryptCost(): number {
  const raw = process.env.BCRYPT_COST?.trim();
  const parsed = raw === undefined || raw === '' ? Number.NaN : Number.parseInt(raw, 10);

  if (!Number.isInteger(parsed) || parsed < 8 || parsed > 15) {
    return DEFAULT_BCRYPT_COST;
  }

  return parsed;
}

/** Membuat hash bcrypt untuk password pengguna. */
export async function hashPassword(plainPassword: string): Promise<string> {
  if (typeof plainPassword !== 'string' || plainPassword.length < 8) {
    throw new RangeError('Password minimal 8 karakter.');
  }

  return hash(plainPassword, resolveBcryptCost());
}

/** Memverifikasi password terhadap hash bcrypt tanpa pernah melempar error. */
export async function verifyPassword(plainPassword: string, passwordHash: string): Promise<boolean> {
  if (!plainPassword || !passwordHash) {
    return false;
  }

  try {
    return await compare(plainPassword, passwordHash);
  } catch {
    return false;
  }
}

/**
 * Membuat password sementara acak yang aman (CSPRNG `node:crypto`).
 * Selalu memuat huruf besar, huruf kecil, dan angka agar lolos kebijakan
 * password minimal 8 karakter. Dipakai Admin saat reset password 1-klik.
 */
export function generateTemporaryPassword(length = TEMPORARY_PASSWORD_LENGTH): string {
  const targetLength = Math.max(8, Math.trunc(length));
  const required = [
    randomChar(TEMP_PASSWORD_UPPER),
    randomChar(TEMP_PASSWORD_LOWER),
    randomChar(TEMP_PASSWORD_DIGIT),
  ];
  const remaining = Array.from({ length: targetLength - required.length }, () =>
    randomChar(TEMP_PASSWORD_ALPHABET),
  );
  const characters = [...required, ...remaining];

  // Fisher-Yates agar posisi karakter wajib tidak selalu di awal.
  for (let index = characters.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    const temporary = characters[index];
    characters[index] = characters[swapIndex];
    characters[swapIndex] = temporary;
  }

  return characters.join('');
}
