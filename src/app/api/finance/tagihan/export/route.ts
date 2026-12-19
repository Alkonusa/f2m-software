import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { buildFinanceBillingExcelReport } from '@/server/export';

const QUERY_KEYS = ['projectId', 'status', 'dateFrom', 'dateTo', 'q'] as const;

/**
 * GET /api/finance/tagihan/export — unduh laporan Excel (.xlsx) seluruh
 * tagihan lintas proyek dengan filter yang sama seperti tabel layar.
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

    const report = await buildFinanceBillingExcelReport(user.id, input);

    return new Response(new Uint8Array(report.buffer), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${report.fileName}"`,
        'Content-Length': String(report.buffer.byteLength),
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/finance/tagihan/export',
      method: 'GET',
      userId,
    });
  }
}
