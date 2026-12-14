import { db } from '../db';
import { UnauthorizedError } from '../errors';
import type { AuthUser } from './currentUser';
import { verifyPassword } from './password';
import { clearSessionCookie, setSessionCookie } from './session';

export const GENERIC_LOGIN_ERROR = 'Username atau password salah.';

/**
 * Hash dummy untuk mitigasi serangan berbasis waktu (timing attack):
 * password tetap diverifikasi walau username tidak ditemukan.
 */
const DUMMY_PASSWORD_HASH = '$2b$10$lyLNVoGF/IG.TfRDxvQ6kOsLjXD29J2waOotxVvxtG/jaOC5tQMzy';

export interface LoginInput {
  username: string;
  password: string;
}

export interface LoginResult {
  user: AuthUser;
  expiresAt: Date;
}

/** Username selalu disimpan & dicari dalam huruf kecil tanpa spasi tepi. */
export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

/** Autentikasi username + password lalu menulis cookie sesi HTTP-only. */
export async function login(input: LoginInput): Promise<LoginResult> {
  const username = normalizeUsername(input.username);

  const user = await db.user.findUnique({
    where: { username },
    select: {
      id: true,
      username: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      passwordHash: true,
    },
  });

  if (!user) {
    await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
    throw new UnauthorizedError(GENERIC_LOGIN_ERROR);
  }

  const isPasswordValid = await verifyPassword(input.password, user.passwordHash);

  if (!isPasswordValid) {
    throw new UnauthorizedError(GENERIC_LOGIN_ERROR);
  }

  if (!user.isActive) {
    throw new UnauthorizedError('Akun Anda tidak aktif. Hubungi administrator.');
  }

  const { expiresAt } = await setSessionCookie({ id: user.id, role: user.role });

  return {
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    expiresAt,
  };
}

/** Menghapus cookie sesi. */
export async function logout(): Promise<void> {
  await clearSessionCookie();
}
