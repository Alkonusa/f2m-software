import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { upsertSplitPurchaseOrder } from '@/server/services';
import type { SplitPurchaseOrderInput } from '@/server/validation';

/**
 * POST /api/projects/[id]/procurement/split — Split PO atomik.
 * Satu item anggaran (pbBudgetValue) dipecah menjadi beberapa PO sekaligus.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    const body: unknown = await request.json().catch(() => null);
    const result = await upsertSplitPurchaseOrder(user.id, id, body as SplitPurchaseOrderInput);

    return Response.json(result, { status: 201 });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/projects/[id]/procurement/split', method: 'POST', userId });
  }
}
