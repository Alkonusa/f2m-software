import { requireAuth } from '@/server/auth';
import { ValidationError, toErrorResponse } from '@/server/errors';
import {
  approveMonthlyProgress,
  createPeriodSnapshot,
  getProjectCashFlow,
  listPeriodSnapshots,
  reopenPeriod,
  saveMonthlyProgressPlans,
  setCashOutSchedulePaid,
} from '@/server/services';
import type {
  ApproveProgressInput,
  CreateSnapshotInput,
  ReopenPeriodInput,
  SaveProgressPlansInput,
  SetCashOutPaidInput,
} from '@/server/validation';

/** GET /api/projects/[id]/cashflow — matriks arus kas + daftar snapshot periode. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;

    const [cashFlow, snapshots] = await Promise.all([
      getProjectCashFlow(user.id, id),
      listPeriodSnapshots(user.id, id),
    ]);

    return Response.json({ cashFlow, snapshots });
  } catch (error) {
    return toErrorResponse(error, { route: '/api/projects/[id]/cashflow', method: 'GET', userId });
  }
}

type CashFlowAction =
  | { action: 'save-progress'; payload: SaveProgressPlansInput }
  | { action: 'approve-progress'; contractId: string; payload: ApproveProgressInput }
  | { action: 'set-paid'; scheduleId: string; payload: SetCashOutPaidInput }
  | { action: 'create-snapshot'; payload: CreateSnapshotInput }
  | { action: 'reopen-period'; payload: ReopenPeriodInput };

/**
 * POST /api/projects/[id]/cashflow — aksi tulis pada modul arus kas:
 * simpan progres rencana, verifikasi pembayaran, atau tutup periode (snapshot).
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
    const body = (await request.json().catch(() => null)) as CashFlowAction | null;

    if (!body || typeof body !== 'object' || !('action' in body)) {
      throw new ValidationError('Aksi arus kas wajib diisi.');
    }

    if (body.action === 'save-progress') {
      const result = await saveMonthlyProgressPlans(user.id, id, body.payload);

      return Response.json({ progress: result });
    }

    if (body.action === 'approve-progress') {
      if (!body.contractId) {
        throw new ValidationError('ID kontrak wajib diisi untuk approval progres.');
      }

      const approval = await approveMonthlyProgress(user.id, id, {
        ...body.payload,
        contractId: body.contractId,
      });

      return Response.json({ approval });
    }

    if (body.action === 'set-paid') {
      if (!body.scheduleId) {
        throw new ValidationError('ID jadwal pembayaran wajib diisi.');
      }

      const schedule = await setCashOutSchedulePaid(user.id, body.scheduleId, body.payload);

      return Response.json({ schedule });
    }

    if (body.action === 'create-snapshot') {
      const snapshot = await createPeriodSnapshot(user.id, id, body.payload);

      return Response.json({ snapshot }, { status: 201 });
    }

    if (body.action === 'reopen-period') {
      const reopen = await reopenPeriod(user.id, id, body.payload);

      return Response.json({ reopen });
    }

    throw new ValidationError('Aksi arus kas tidak dikenal.');
  } catch (error) {
    return toErrorResponse(error, { route: '/api/projects/[id]/cashflow', method: 'POST', userId });
  }
}
