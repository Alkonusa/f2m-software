import { requireAuth } from '@/server/auth';
import { ValidationError, toErrorResponse } from '@/server/errors';
import {
  createBudgetItem,
  listProcurementMatrix,
  upsertPurchaseOrderItem,
} from '@/server/services';
import type { BudgetItemCreateInput, PurchaseOrderUpsertInput } from '@/server/validation';

/** GET /api/projects/[id]/procurement — matriks PB vs PO (Split PO dihitung sekali). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;

    return Response.json({ procurement: await listProcurementMatrix(user.id, id) });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/projects/[id]/procurement', method: 'GET', userId });
  }
}

/**
 * POST /api/projects/[id]/procurement — membuat entitas pengadaan.
 * Body: `{ entity: 'budgetItem' | 'purchaseOrder', payload: {...} }`.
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
    const body = (await request.json().catch(() => null)) as
      | { entity?: string; payload?: unknown }
      | null;

    if (!body || typeof body !== 'object') {
      throw new ValidationError('Payload pengadaan wajib diisi.');
    }

    if (body.entity === 'budgetItem') {
      const budgetItem = await createBudgetItem(
        user.id,
        id,
        body.payload as BudgetItemCreateInput,
      );

      return Response.json({ budgetItem }, { status: 201 });
    }

    if (body.entity === 'purchaseOrder') {
      const result = await upsertPurchaseOrderItem(
        user.id,
        id,
        body.payload as PurchaseOrderUpsertInput,
      );

      return Response.json(result, { status: 201 });
    }

    throw new ValidationError('Entitas pengadaan tidak dikenal. Gunakan budgetItem atau purchaseOrder.');
  } catch (error) {
    return toErrorResponse(error, { route: '/api/projects/[id]/procurement', method: 'POST', userId });
  }
}
