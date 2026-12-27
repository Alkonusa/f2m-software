import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import {
  actOnMaterialIssue,
  deleteMaterialIssue,
  getMaterialIssue,
  updateMaterialIssue,
} from '@/server/services';

/**
 * GET    /api/lapangan/fpmp/[projectId]/[issueId] — detail FPMP.
 * DELETE /api/lapangan/fpmp/[projectId]/[issueId] — hapus FPMP dan balikkan stok.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ projectId: string; issueId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId, issueId } = await params;

    return Response.json({
      materialIssue: await getMaterialIssue(user.id, projectId, issueId),
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/lapangan/fpmp/[projectId]/[issueId]',
      method: 'GET',
      userId,
    });
  }
}

/** PUT — revisi FPMP draft/ditolak. POST — submit/approve/reject/post/resetDraft. */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ projectId: string; issueId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId, issueId } = await params;
    const body: unknown = await request.json().catch(() => null);
    return Response.json({
      materialIssue: await updateMaterialIssue(user.id, projectId, issueId, body as never),
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/lapangan/fpmp/[projectId]/[issueId]',
      method: 'PUT',
      userId,
    });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string; issueId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId, issueId } = await params;
    const body: unknown = await request.json().catch(() => null);
    return Response.json({
      materialIssue: await actOnMaterialIssue(user.id, projectId, issueId, body),
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/lapangan/fpmp/[projectId]/[issueId]',
      method: 'POST',
      userId,
    });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ projectId: string; issueId: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { projectId, issueId } = await params;
    await deleteMaterialIssue(user.id, projectId, issueId);

    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/lapangan/fpmp/[projectId]/[issueId]',
      method: 'DELETE',
      userId,
    });
  }
}
