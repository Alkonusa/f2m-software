import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { listFinancePurchaseOrders } from '@/server/services';

const QUERY_KEYS = [
  'projectId',
  'vendor',
  'status',
  'view',
  'method',
  'dateFrom',
  'dateTo',
  'q',
  'page',
  'pageSize',
] as const;

/**
 * GET /api/finance/po — daftar seluruh PO lintas proyek beserta KPI.
 *
 * Filter: `projectId`, `vendor`, `status`, `q`, `page`, `pageSize`.
 * Hanya ADMIN, DIREKSI, KEUANGAN, dan PURCHASING yang boleh mengakses; role
 * lain dibatasi pada proyek tempat ia terdaftar sebagai anggota.
 */
export async function GET(request: Request): Promise<Response> {
  let userId: string | undefined;

  try {
    const user = await requireAuth();
    userId = user.id;

    const params = new URL(request.url).searchParams;
    const input: Record<string, string> = {};

    for (const key of QUERY_KEYS) {
      const value = params.get(key);

      if (value !== null && value.trim() !== '') {
        input[key] = value.trim();
      }
    }

    return Response.json(await listFinancePurchaseOrders(user.id, input));
  } catch (error) {
    return toErrorResponse(error, { route: '/api/finance/po', method: 'GET', userId });
  }
}
