const FALLBACK_PATH = '/';
const MAX_PATH_LENGTH = 500;

/**
 * Memvalidasi tujuan redirect setelah login.
 *
 * Hanya menerima path internal (`/...`). Nilai seperti `//evil.com`,
 * `https://evil.com`, `javascript:...`, atau path dengan backslash ditolak
 * untuk mencegah open redirect.
 */
export function resolveSafeNextPath(value: unknown, fallback = FALLBACK_PATH): string {
  if (typeof value !== 'string') {
    return fallback;
  }

  const candidate = value.trim();

  if (
    candidate.length === 0 ||
    candidate.length > MAX_PATH_LENGTH ||
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    candidate.includes('\\') ||
    // Cegah karakter kontrol yang dapat mengecoh parser URL.
    /[\u0000-\u001f\u007f]/u.test(candidate)
  ) {
    return fallback;
  }

  try {
    const url = new URL(candidate, 'http://internal.local');

    if (url.origin !== 'http://internal.local') {
      return fallback;
    }

    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Tujuan setelah login: hormati `next` bila diisi, selain itu gunakan halaman
 * awal sesuai role. Estimator langsung diarahkan ke modul Budget Proyek.
 */
export function resolveLandingPath(role: string, next?: unknown): string {
  const requested = resolveSafeNextPath(next);

  if (requested !== FALLBACK_PATH) {
    return requested;
  }

  return role === 'ESTIMATOR' ? '/estimasi/budget' : FALLBACK_PATH;
}
