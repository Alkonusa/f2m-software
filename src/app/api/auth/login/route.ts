import { z } from 'zod';

import { login } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';

const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1, 'Username wajib diisi.')
    .max(64, 'Username terlalu panjang.'),
  password: z.string().min(1, 'Password wajib diisi.').max(200, 'Password terlalu panjang.'),
});

export async function POST(request: Request): Promise<Response> {
  try {
    const body: unknown = await request.json().catch(() => null);
    const parsed = loginSchema.parse(body);
    const result = await login(parsed);

    return Response.json(
      {
        user: result.user,
        expiresAt: result.expiresAt.toISOString(),
      },
      { status: 200 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
