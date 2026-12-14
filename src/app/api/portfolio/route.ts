import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { getPortfolioSummary } from '@/server/services';

/** GET /api/portfolio — ringkasan eksekutif seluruh proyek yang boleh diakses. */
export async function GET(): Promise<Response> {
  try {
    const user = await requireAuth();

    return Response.json({ portfolio: await getPortfolioSummary(user.id) });
  } catch (error) {
    return toErrorResponse(error);
  }
}
