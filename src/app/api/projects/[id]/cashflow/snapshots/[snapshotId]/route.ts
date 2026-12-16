import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { getPeriodSnapshot } from '@/server/services';

/** GET /api/projects/[id]/cashflow/snapshots/[snapshotId] — data beku snapshot. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; snapshotId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id, snapshotId } = await params;

    return Response.json({ snapshot: await getPeriodSnapshot(user.id, id, snapshotId) });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/projects/[id]/cashflow/snapshots/[snapshotId]', method: 'GET', userId });
  }
}
