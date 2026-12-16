import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { getPortfolioSummary } from '@/server/services';

/** GET /api/portfolio — ringkasan eksekutif seluruh proyek yang boleh diakses. */
export async function GET(): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;

    return Response.json({ portfolio: await getPortfolioSummary(user.id) });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/portfolio', method: 'GET', userId });
  }
}
