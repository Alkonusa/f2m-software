import { cookies } from 'next/headers';

import type { SessionUserInput } from './token';
import { SESSION_COOKIE, resolveSessionTtlSeconds, signSessionToken } from './token';

export * from './token';

/** Menulis cookie sesi HTTP-only bertanda tangan. */
export async function setSessionCookie(
  user: SessionUserInput,
): Promise<{ token: string; expiresAt: Date }> {
  const ttlSeconds = resolveSessionTtlSeconds();
  const token = await signSessionToken(user, { ttlSeconds });
  const cookieStore = await cookies();

  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    // Default `false` agar login tetap bekerja via HTTP LAN kantor; set
    // COOKIE_SECURE="true" bila aplikasi disajikan di balik reverse proxy HTTPS.
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: ttlSeconds,
  });

  return { token, expiresAt: new Date(Date.now() + ttlSeconds * 1000) };
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function readSessionToken(): Promise<string | null> {
  const cookieStore = await cookies();

  return cookieStore.get(SESSION_COOKIE)?.value ?? null;
}
