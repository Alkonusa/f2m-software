import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { actOnBudgetFpb } from '@/server/services';
import type { BudgetFpbActionInput } from '@/server/validation';

/**
 * POST /api/operasional/budget-fpb/[id]/action
 * Aksi workflow: submit/cancel/answer serta approve/reject/clarify oleh
 * approver aktif (QS, PIC Proyek, atau Direksi sesuai jenis FPB).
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

    return Response.json({
      budgetFpb: await actOnBudgetFpb(user.id, id, body as BudgetFpbActionInput),
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/operasional/budget-fpb/[id]/action',
      method: 'POST',
      userId,
    });
  }
}
