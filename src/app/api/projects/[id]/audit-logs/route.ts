import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listProjectActivity } from '@/server/services';

/**
 * GET /api/projects/[id]/audit-logs — alias riwayat perubahan proyek.
 * Hanya ADMIN yang diizinkan; role lain menerima HTTP 403 Forbidden.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    const limitParam = new URL(request.url).searchParams.get('limit');
    const limit = limitParam === null ? 60 : Number.parseInt(limitParam, 10);

    const logs = await listProjectActivity(
      user.id,
      id,
      Number.isFinite(limit) ? limit : 60,
    );

    return Response.json({ logs });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/projects/[id]/audit-logs', method: 'GET', userId });
  }
}
