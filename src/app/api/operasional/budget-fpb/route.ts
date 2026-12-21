import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { createBudgetFpb, listBudgetFpbs } from '@/server/services';
import type { BudgetFpbCreateInput } from '@/server/validation';

/**
 * GET  /api/operasional/budget-fpb?kind=ADDENDUM|OVERBUDGET&q=&status=&page=
 * POST /api/operasional/budget-fpb — buat FPB Addendum/Overbudget (ADMIN).
 */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { searchParams } = new URL(request.url);

    return Response.json({
      budgetFpb: await listBudgetFpbs(user.id, {
        kind: (searchParams.get('kind') ?? undefined) as 'ADDENDUM' | 'OVERBUDGET' | undefined,
        q: searchParams.get('q') ?? undefined,
        status: (searchParams.get('status') ?? undefined) as
          | 'DRAFT'
          | 'DIAJUKAN'
          | 'PERLU_KLARIFIKASI'
          | 'DISETUJUI'
          | 'DITOLAK'
          | 'DIBATALKAN'
          | undefined,
        page: searchParams.get('page') ? Number(searchParams.get('page')) : undefined,
        pageSize: searchParams.get('pageSize')
          ? Number(searchParams.get('pageSize'))
          : undefined,
      }),
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/operasional/budget-fpb',
      method: 'GET',
      userId,
    });
  }
}

export async function POST(request: Request): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const body: unknown = await request.json().catch(() => null);

    return Response.json(
      { budgetFpb: await createBudgetFpb(user.id, body as BudgetFpbCreateInput) },
      { status: 201 },
    );
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/operasional/budget-fpb',
      method: 'POST',
      userId,
    });
  }
}
