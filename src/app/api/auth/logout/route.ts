import { logout } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';

export async function POST(): Promise<Response> {
  let userId: string | undefined;
  try {
    await logout();
    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/auth/logout', method: 'POST', userId });
  }
}
