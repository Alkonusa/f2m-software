import { requireAuth } from '@/server/auth';
import { ValidationError, toErrorResponse } from '@/server/errors';
import {
  createContractBilling,
  deleteContractBilling,
  listContractBillings,
  markContractBillingPaid,
} from '@/server/services';
import type { ContractBillingActionInput } from '@/server/validation';

/** GET /api/projects/[id]/billings — daftar tagihan kontrak pada proyek. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    const billings = await listContractBillings(user.id, id);

    return Response.json({ billings });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/projects/[id]/billings',
      method: 'GET',
      userId,
    });
  }
}

/**
 * POST /api/projects/[id]/billings — aksi penagihan:
 * create-billing, mark-billing-paid, atau delete-billing.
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
      | ContractBillingActionInput
      | null;

    if (!body || typeof body !== 'object' || !('action' in body)) {
      throw new ValidationError('Aksi penagihan wajib diisi.');
    }

    if (body.action === 'create-billing') {
      const billing = await createContractBilling(user.id, id, body.payload);

      return Response.json({ billing }, { status: 201 });
    }

    if (body.action === 'mark-billing-paid') {
      const billing = await markContractBillingPaid(user.id, id, body.payload);

      return Response.json({ billing });
    }

    if (body.action === 'delete-billing') {
      await deleteContractBilling(user.id, id, body.payload);

      return new Response(null, { status: 204 });
    }

    throw new ValidationError('Aksi penagihan tidak dikenal.');
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/projects/[id]/billings',
      method: 'POST',
      userId,
    });
  }
}
