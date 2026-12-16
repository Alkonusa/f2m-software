import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listActivityLogs } from '@/server/services';

/**
 * GET /api/admin/activity-logs — Activity Log terpusat lintas proyek dan
 * pengguna (khusus ADMIN). Mendukung filter `projectId`, `userId`, `role`,
 * `action`, `dateFrom`, `dateTo` (kalender WIB), serta paginasi `page` &
 * `pageSize`.
 */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const params = new URL(request.url).searchParams;
    const read = (key: string): string | undefined => {
      const value = params.get(key);
      return value === null || value.trim() === '' ? undefined : value.trim();
    };

    const result = await listActivityLogs(user.id, {
      page: read('page'),
      pageSize: read('pageSize'),
      projectId: read('projectId'),
      userId: read('userId'),
      role: read('role'),
      action: read('action'),
      dateFrom: read('dateFrom'),
      dateTo: read('dateTo'),
    });

    return Response.json(result);
  } catch (error) {
    return toErrorResponse(error, { route: '/api/admin/activity-logs', method: 'GET', userId });
  }
}
