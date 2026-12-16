import { requireRole } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { syncRemindersForUser } from '@/server/services';


/**
 * POST /api/notifications/sync — fallback tanpa cron eksternal.
 * Dipanggil lonceng notifikasi maksimal sekali per hari per sesi saat user
 * KEUANGAN membuka aplikasi. Hanya memindai proyek milik user tersebut.
 */
export async function POST(): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireRole('KEUANGAN');
    userId = user.id;

    const result = await syncRemindersForUser(user.id);

    return Response.json({
      ok: true,
      checkedAt: result.checkedAt,
      remindersCreated: result.remindersCreated,
      remindersSkipped: result.remindersSkipped,
      projectIds: result.projectIds,
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/notifications/sync',
      method: 'POST',
      userId,
    });
  }
}
