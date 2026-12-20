import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { getEstimationBudget, saveEstimationBudget } from '@/server/services';
import type { SaveEstimationBudgetInput } from '@/server/validation';

/**
 * GET /api/estimation/budget/[projectId] — detail estimasi satu proyek.
 * PUT /api/estimation/budget/[projectId] — simpan seluruh pekerjaan + item.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId } = await params;

    return Response.json({ budget: await getEstimationBudget(user.id, projectId) });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/estimation/budget/[projectId]',
      method: 'GET',
      userId,
    });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId } = await params;
    const body: unknown = await request.json().catch(() => null);
    const budget = await saveEstimationBudget(
      user.id,
      projectId,
      body as SaveEstimationBudgetInput,
    );

    return Response.json({ budget }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/estimation/budget/[projectId]',
      method: 'PUT',
      userId,
    });
  }
}
