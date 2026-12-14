import { NextResponse, type NextRequest } from 'next/server';

import { SESSION_COOKIE, verifySessionToken } from '@/server/auth/token';

/**
 * Edge Middleware — gerbang autentikasi seluruh halaman dan API domain.
 *
 * Hanya mengimpor `auth/token.ts` (Web Crypto, Edge-safe). Modul `auth/session.ts`
 * TIDAK boleh diimpor di sini karena bergantung pada `next/headers`.
 */

const LOGIN_PATH = '/login';
const PUBLIC_PREFIXES = ['/api/auth'];
const PUBLIC_FILES = ['/favicon.ico', '/robots.txt'];

function isPublicPath(pathname: string): boolean {
  if (pathname === LOGIN_PATH) {
    return true;
  }

  if (PUBLIC_FILES.includes(pathname)) {
    return true;
  }

  return PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function unauthorizedJson(): NextResponse {
  return NextResponse.json(
    {
      error: {
        code: 'UNAUTHORIZED',
        message: 'Sesi tidak valid atau sudah berakhir. Silakan login kembali.',
      },
    },
    { status: 401 },
  );
}

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value ?? null;
  const session = await verifySessionToken(token);

  if (pathname === LOGIN_PATH) {
    if (session) {
      return NextResponse.redirect(new URL('/', request.url));
    }

    return NextResponse.next();
  }

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  if (!session) {
    if (pathname.startsWith('/api/')) {
      return unauthorizedJson();
    }

    const loginUrl = new URL(LOGIN_PATH, request.url);
    const target = `${pathname}${search}`;

    if (target !== '/') {
      loginUrl.searchParams.set('next', target);
    }

    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Semua rute kecuali aset statis Next.js dan berkas publik.
     */
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)$).*)',
  ],
};
