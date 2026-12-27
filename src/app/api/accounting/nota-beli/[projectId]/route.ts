import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { createPurchaseInvoice } from '@/server/services';
import type { PurchaseInvoiceCreateInput } from '@/server/validation';

/** POST /api/accounting/nota-beli/[projectId] — catat Nota Beli minimal dari TTM terpilih. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId } = await params;
    const body = (await request.json().catch(() => null)) as PurchaseInvoiceCreateInput;
    return Response.json(
      { purchaseInvoice: await createPurchaseInvoice(user.id, projectId, body) },
      { status: 201 },
    );
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/accounting/nota-beli/[projectId]',
      method: 'POST',
      userId,
    });
  }
}
