import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { actOnEstimationBudget } from '@/server/services';

/** POST /api/estimation/budget/[projectId]/action — ajukan, setujui, atau tolak budget Estimasi. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId } = await params;
    const body: unknown = await request.json().catch(() => null);
    const budget = await actOnEstimationBudget(user.id, projectId, body);

    return Response.json({ budget });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/estimation/budget/[projectId]/action',
      method: 'POST',
      userId,
    });
  }
}
