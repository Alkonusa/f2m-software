import { requireAuth } from '@/server/auth';
import { toErrorResponse } from '@/server/errors';
import { buildProjectExcelReport } from '@/server/export';

/**
 * GET /api/projects/[id]/export — unduh laporan Excel (.xlsx) proyek.
 *
 * Dapat diakses seluruh role yang memiliki akses baca proyek (termasuk DIREKSI
 * yang bersifat read-only). Angka laporan berasal langsung dari service layer,
 * sehingga identik dengan tampilan layar dan tetap menjaga `CQ = 0`.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let userId: string | undefined;
  try {
    const user = await requireAuth();
    userId = user.id;
    const { id } = await params;
    const report = await buildProjectExcelReport(user.id, id, { generatedBy: user.name });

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
    return toErrorResponse(error, { route: '/api/projects/[id]/export', method: 'GET', userId });
  }
}
