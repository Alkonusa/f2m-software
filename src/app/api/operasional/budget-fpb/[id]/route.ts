import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { getBudgetFpb, updateBudgetFpb } from '@/server/services';

/** PUT /api/operasional/budget-fpb/[id] — revisi FPB draft/ditolak. */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    const body: unknown = await request.json().catch(() => null);
    return Response.json({ budgetFpb: await updateBudgetFpb(user.id, id, body as never) });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/operasional/budget-fpb/[id]',
      method: 'PUT',
      userId,
    });
  }
}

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
