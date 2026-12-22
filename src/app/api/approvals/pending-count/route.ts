import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { countPendingBudgetFpbApprovals } from '@/server/services';

/**
 * GET /api/approvals/pending-count
 * Jumlah approval FPB Addendum/Overbudget yang menunggu keputusan pengguna,
 * dipakai badge merah pada navigasi dan tab operasional.
 */
export async function GET(): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;

    const counts = await countPendingBudgetFpbApprovals(user.id, user.role);

    return Response.json(counts);
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/approvals/pending-count',
      method: 'GET',
      userId,
    });
  }
}
