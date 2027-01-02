import { requireAuth } from '@/server/auth';
import { toErrorResponse, ValidationError } from '@/server/errors';
import {
  createProjectRealization,
  createProjectSender,
  deleteProjectRealization,
  reviewProjectRealizationItem,
  saveProjectTransfer,
  setProjectOpeningBalance,
} from '@/server/services';
import type {
  ProjectRealizationCreateInput,
  ProjectRealizationReviewInput,
  ProjectTransferCreateInput,
} from '@/server/validation';

type AdminProyekAction =
  | ({ action: 'create-realization' } & ProjectRealizationCreateInput)
  | { action: 'delete-realization'; projectId: string; realizationId: string }
  | ({ action: 'review-item' } & ProjectRealizationReviewInput)
  | { action: 'set-opening-balance'; projectId: string; amount: string }
  | { action: 'create-sender'; name: string }
  | ({ action: 'save-transfer' } & ProjectTransferCreateInput);

/** POST /api/admin-proyek — aksi tulis modul mandiri Admin Proyek. */
export async function POST(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const body = (await request.json().catch(() => null)) as AdminProyekAction | null;

    if (!body || typeof body !== 'object' || !('action' in body)) {
      throw new ValidationError('Aksi wajib diisi.');
    }

    switch (body.action) {
      case 'create-realization': {
        const { action: _action, ...input } = body;
        const result = await createProjectRealization(user.id, input);
        return Response.json(result, { status: 201 });
      }
      case 'delete-realization': {
        await deleteProjectRealization(user.id, body.realizationId);
        return Response.json({ ok: true });
      }
      case 'review-item': {
        const { action: _action, ...input } = body;
        await reviewProjectRealizationItem(user.id, input);
        return Response.json({ ok: true });
      }
      case 'set-opening-balance': {
        await setProjectOpeningBalance(user.id, {
          projectId: body.projectId,
          amount: body.amount,
        });
        return Response.json({ ok: true });
      }
      case 'create-sender': {
        const result = await createProjectSender(user.id, { name: body.name });
        return Response.json(result, { status: 201 });
      }
      case 'save-transfer': {
        const { action: _action, ...input } = body;
        const result = await saveProjectTransfer(user.id, input);
        return Response.json(result, { status: 201 });
      }
      default:
        throw new ValidationError('Aksi modul Admin Proyek tidak dikenal.');
    }
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/admin-proyek',
      method: 'POST',
      userId,
    });
  }
}
