import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { voidPurchaseInvoice } from '@/server/services';
import type { PurchaseInvoiceVoidInput } from '@/server/validation';

/** POST /api/accounting/nota-beli/[projectId]/[id]/void — batalkan Nota Beli dengan alasan. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string; id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId, id } = await params;
    const body = (await request.json().catch(() => null)) as PurchaseInvoiceVoidInput;
    return Response.json({
      purchaseInvoice: await voidPurchaseInvoice(user.id, projectId, id, body),
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/accounting/nota-beli/[projectId]/[id]/void',
      method: 'POST',
      userId,
    });
  }
}
