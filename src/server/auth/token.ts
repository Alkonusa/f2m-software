import type { SystemRole } from '@prisma/client';

export const SESSION_VERSION = 1 as const;
export const DEFAULT_SESSION_TTL_HOURS = 8;
/** Nama cookie sesi — didefinisikan pada modul Edge-safe agar bisa dipakai middleware. */
export const SESSION_COOKIE = 'f2m_session';

const DEV_FALLBACK_SECRET = 'f2m-mos-cashflow-development-secret-jangan-dipakai-di-produksi';
const MIN_SECRET_LENGTH = 16;
const textEncoder = new TextEncoder();

export interface SessionPayload {
  v: typeof SESSION_VERSION;
  sub: string;
  role: SystemRole;
  iat: number;
  exp: number;
}

export interface SessionUserInput {
  id: string;
  role: SystemRole;
}

const SYSTEM_ROLES: readonly SystemRole[] = [
  'ADMIN',
  'DIREKSI',
  'ESTIMATOR',
  'PIC_PROYEK',
  'QS',
  'PM_PROYEK',
  'PURCHASING',
  'KEUANGAN',
  'ACCOUNTING',
  'ADMIN_PROYEK',
];

// Pemeriksaan compile-time: bila enum SystemRole (Prisma) mendapat role baru,
// daftar di atas wajib diperbarui atau build TypeScript gagal.
type MissingSystemRole = Exclude<SystemRole, (typeof SYSTEM_ROLES)[number]>;
const _assertAllSystemRolesListed: MissingSystemRole extends never ? true : never = true;
void _assertAllSystemRolesListed;

export function resolveSessionTtlSeconds(): number {
  const raw = process.env.AUTH_SESSION_TTL_HOURS?.trim();
  const parsed = raw === undefined || raw === '' ? Number.NaN : Number.parseFloat(raw);

  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 24 * 30) {
    return DEFAULT_SESSION_TTL_HOURS * 3600;
  }

  return Math.round(parsed * 3600);
}

/**
 * Secret penandatangan sesi. Di produksi wajib diisi; di development memakai
 * fallback agar aplikasi tetap bisa dijalankan tanpa konfigurasi tambahan.
 */
export function resolveSessionSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();

  if (secret !== undefined && secret.length >= MIN_SECRET_LENGTH) {
    return secret;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET wajib diisi minimal 16 karakter pada lingkungan produksi.');
  }

  return DEV_FALLBACK_SECRET;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/u, '');
}

function base64UrlDecode(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export interface SignSessionOptions {
  ttlSeconds?: number;
  issuedAt?: Date;
}

/**
 * Membuat token sesi `base64url(payload).base64url(HMAC-SHA256)`.
 * Memakai Web Crypto agar tetap kompatibel dengan runtime Edge bila
 * middleware ditambahkan pada gelombang berikutnya.
 */
export async function signSessionToken(
  user: SessionUserInput,
  options: SignSessionOptions = {},
): Promise<string> {
  const issuedAtSeconds = Math.floor((options.issuedAt ?? new Date()).getTime() / 1000);
  const ttlSeconds = options.ttlSeconds ?? resolveSessionTtlSeconds();

  const payload: SessionPayload = {
    v: SESSION_VERSION,
    sub: user.id,
    role: user.role,
    iat: issuedAtSeconds,
    exp: issuedAtSeconds + ttlSeconds,
  };

  const payloadBytes = textEncoder.encode(JSON.stringify(payload));
  const key = await importHmacKey(resolveSessionSecret());
  const signature = await globalThis.crypto.subtle.sign('HMAC', key, payloadBytes);

  return `${base64UrlEncode(payloadBytes)}.${base64UrlEncode(new Uint8Array(signature))}`;
}

function isSessionPayload(value: unknown): value is SessionPayload {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<SessionPayload>;

  return (
    candidate.v === SESSION_VERSION &&
    typeof candidate.sub === 'string' &&
    candidate.sub.length > 0 &&
    typeof candidate.role === 'string' &&
    SYSTEM_ROLES.includes(candidate.role as SystemRole) &&
    typeof candidate.iat === 'number' &&
    Number.isFinite(candidate.iat) &&
    typeof candidate.exp === 'number' &&
    Number.isFinite(candidate.exp)
  );
}

/** Memverifikasi token sesi; mengembalikan `null` bila tidak valid/kedaluwarsa. */
export async function verifySessionToken(
  token: string | null | undefined,
): Promise<SessionPayload | null> {
  if (!token) {
    return null;
  }

  const separatorIndex = token.indexOf('.');

  if (separatorIndex <= 0 || separatorIndex === token.length - 1) {
    return null;
  }

  const payloadPart = token.slice(0, separatorIndex);
  const signaturePart = token.slice(separatorIndex + 1);

  try {
    const payloadBytes = base64UrlDecode(payloadPart);
    const signatureBytes = base64UrlDecode(signaturePart);
    const key = await importHmacKey(resolveSessionSecret());

    const isValidSignature = await globalThis.crypto.subtle.verify(
      'HMAC',
      key,
      signatureBytes,
      payloadBytes,
    );

    if (!isValidSignature) {
      return null;
    }

    const decoded = JSON.parse(new TextDecoder().decode(payloadBytes)) as unknown;

    if (!isSessionPayload(decoded)) {
      return null;
    }

    const nowSeconds = Math.floor(Date.now() / 1000);

    if (decoded.exp <= nowSeconds) {
      return null;
    }

    return decoded;
  } catch {
    return null;
  }
}
