import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { summarizeBudgetFpbMaterialTotals } from '@/server/services';

/**
 * GET /api/operasional/budget-fpb/summary?kind=ADDENDUM|OVERBUDGET
 * Total qty per material dari seluruh FPB aktif pada jenis tersebut.
 */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { searchParams } = new URL(request.url);

    return Response.json({
      summary: await summarizeBudgetFpbMaterialTotals(user.id, {
        kind: (searchParams.get('kind') ?? 'ADDENDUM') as 'ADDENDUM' | 'OVERBUDGET',
      }),
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/operasional/budget-fpb/summary',
      method: 'GET',
      userId,
    });
  }
}
