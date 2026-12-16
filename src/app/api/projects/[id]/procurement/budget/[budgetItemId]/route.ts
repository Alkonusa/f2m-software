import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { deleteBudgetItem, updateBudgetItem } from '@/server/services';
import type { BudgetItemUpdateInput } from '@/server/validation';

/** PATCH /api/projects/[id]/procurement/budget/[budgetItemId] — ubah item anggaran. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; budgetItemId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id, budgetItemId } = await params;
    const body: unknown = await request.json().catch(() => null);
    const budgetItem = await updateBudgetItem(
      user.id,
      id,
      budgetItemId,
      body as BudgetItemUpdateInput,
    );

    return Response.json({ budgetItem });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/projects/[id]/procurement/budget/[budgetItemId]', method: 'PATCH', userId });
  }
}

/** DELETE /api/projects/[id]/procurement/budget/[budgetItemId]?cascade=true */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; budgetItemId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id, budgetItemId } = await params;
    const cascade = new URL(request.url).searchParams.get('cascade') === 'true';

    await deleteBudgetItem(user.id, id, budgetItemId, { cascade });

    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/projects/[id]/procurement/budget/[budgetItemId]', method: 'DELETE', userId });
  }
}
