import { resolveLandingPath, resolveSafeNextPath } from '@/lib/navigation';
import { login } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { loginSchema } from '@/server/validation';

const FORM_CONTENT_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data'];

/**
 * Form yang dikirim tanpa JavaScript (sebelum hidrasi selesai, atau bila JS
 * gagal dimuat) tetap harus dapat login. Request seperti itu memakai
 * `application/x-www-form-urlencoded` dan mengharapkan halaman HTML, bukan JSON.
 */
function isNativeFormRequest(request: Request): boolean {
  const contentType = request.headers.get('content-type') ?? '';

  return FORM_CONTENT_TYPES.some((type) => contentType.startsWith(type));
}

async function readPayload(request: Request): Promise<unknown> {
  if (isNativeFormRequest(request)) {
    const form = await request.formData().catch(() => null);

    if (!form) {
      return null;
    }

    const entries: Record<string, string> = {};

    for (const [key, value] of form.entries()) {
      if (typeof value === 'string') {
        entries[key] = value;
      }
    }

    return entries;
  }

  return request.json().catch(() => null);
}

function redirectResponse(target: string): Response {
  return new Response(null, {
    status: 303,
    headers: {
      location: target,
      'cache-control': 'no-store',
    },
  });
}

function readNextPath(payload: unknown): string {
  if (typeof payload === 'object' && payload !== null && 'next' in payload) {
    return resolveSafeNextPath((payload as { next?: unknown }).next);
  }

  return resolveSafeNextPath(undefined);
}

export async function POST(request: Request): Promise<Response> {
  const formRequest = isNativeFormRequest(request);

  let userId: string | undefined;
  try {
    const payload = await readPayload(request);
    const parsed = loginSchema.parse(payload);
    const result = await login(parsed);

    if (formRequest) {
      // `cookies().set()` di dalam `login()` tetap diterapkan Next.js pada
      // respons ini, sehingga sesi langsung aktif setelah redirect.
      return redirectResponse(resolveLandingPath(result.user.role, readNextPath(payload)));
    }

    return Response.json(
      {
        user: result.user,
        expiresAt: result.expiresAt.toISOString(),
      },
      {
        status: 200,
        headers: { 'cache-control': 'no-store' },
      },
    );
  } catch (error) {
    if (formRequest) {
      return redirectResponse('/login?error=1');
    }

    return toErrorResponse(error, { route: '/api/auth/login', method: 'POST', userId });
  }
}
