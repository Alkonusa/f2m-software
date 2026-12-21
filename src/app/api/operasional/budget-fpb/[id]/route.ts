import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { getBudgetFpb } from '@/server/services';

/** GET /api/operasional/budget-fpb/[id] — detail FPB Addendum/Overbudget. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;

    return Response.json({ budgetFpb: await getBudgetFpb(user.id, id) });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/operasional/budget-fpb/[id]',
      method: 'GET',
      userId,
    });
  }
}
