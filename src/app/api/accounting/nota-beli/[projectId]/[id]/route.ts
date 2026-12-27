import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { updatePurchaseInvoice } from '@/server/services';
import type { PurchaseInvoiceUpdateInput } from '@/server/validation';

/** PATCH /api/accounting/nota-beli/[projectId]/[id] — revisi field manual Nota Beli aktif. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ projectId: string; id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId, id } = await params;
    const body = (await request.json().catch(() => null)) as PurchaseInvoiceUpdateInput;
    return Response.json({
      purchaseInvoice: await updatePurchaseInvoice(user.id, projectId, id, body),
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/accounting/nota-beli/[projectId]/[id]',
      method: 'PATCH',
      userId,
    });
  }
}
