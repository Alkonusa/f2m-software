export const instant = false;

// Export CSV §8: satu file rekap-kas-disetujui-direksi.csv (BOM UTF-8, ';', CRLF, semua nilai quoted).
import { requireAuth } from '@/server/auth';
import { isAppError } from '@/server/errors';
import { resolveKbsAccess, requireKbsRole } from '@/server/kbs/access';
import { listRekap, buildRekapCsvFile } from '@/server/kbs/service';

export async function GET(req: Request) {
  let user;
  try {
    user = await requireAuth();
  } catch (err) {
    if (isAppError(err)) return new Response(err.message, { status: err.status });
    throw err;
  }
  try {
    const access = await resolveKbsAccess(user);
    requireKbsRole(access, ['DIREKSI', 'SUPERADMIN']);
  } catch (err) {
    if (isAppError(err)) return new Response(err.message, { status: err.status });
    throw err;
  }
  const { searchParams } = new URL(req.url);
  const from = searchParams.get('from') ?? undefined;
  const to = searchParams.get('to') ?? undefined;
  let rows;
  try {
    rows = await listRekap(user, from, to);
  } catch (err) {
    if (isAppError(err)) return new Response(err.message, { status: err.status });
    throw err;
  }
  const csv = buildRekapCsvFile(rows);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv;charset=utf-8',
      'Content-Disposition': 'attachment; filename="rekap-kas-disetujui-direksi.csv"',
    },
  });
}
