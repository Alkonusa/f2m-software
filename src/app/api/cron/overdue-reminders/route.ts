import { timingSafeEqual } from 'node:crypto';

import { getCurrentUser } from '@/server/auth';
import { UnauthorizedError, toErrorResponse } from '@/server/errors';
import {
  dispatchBillingDueReminders,
  dispatchOverduePaymentReminders,
} from '@/server/services';


function safeCompare(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

function readProvidedSecret(request: Request): string | null {
  const headerSecret = request.headers.get('x-cron-secret');

  if (headerSecret && headerSecret.trim() !== '') {
    return headerSecret.trim();
  }

  const authorization = request.headers.get('authorization');

  if (authorization?.toLowerCase().startsWith('bearer ')) {
    return authorization.slice(7).trim();
  }

  return null;
}

/**
 * Otorisasi cron: header `x-cron-secret` (atau `Authorization: Bearer ...`)
 * yang sama dengan `CRON_SECRET`, atau sesi login ADMIN untuk pemanggilan
 * manual/monitoring.
 */
async function authorizeCron(request: Request): Promise<{ mode: 'CRON' | 'ADMIN'; userId?: string }> {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  const providedSecret = readProvidedSecret(request);

  if (expectedSecret && providedSecret && safeCompare(providedSecret, expectedSecret)) {
    return { mode: 'CRON' };
  }

  const user = await getCurrentUser();

  if (user && user.role === 'ADMIN') {
    return { mode: 'ADMIN', userId: user.id };
  }

  throw new UnauthorizedError(
    'Endpoint cron membutuhkan header x-cron-secret yang valid atau sesi ADMIN.',
  );
}

async function runReminderCron(
  request: Request,
  method: 'GET' | 'POST',
): Promise<Response> {
  let userId: string | undefined;
  try {
    const auth = await authorizeCron(request);
    userId = auth.userId;

    const payment = await dispatchOverduePaymentReminders();
    const billing = await dispatchBillingDueReminders();

    return Response.json({
      ok: true,
      mode: auth.mode,
      checkedAt: payment.checkedAt,
      schedulesScanned: payment.schedulesScanned,
      overdueSchedules: payment.overdueSchedules,
      remindersCreated: payment.remindersCreated + billing.remindersCreated,
      remindersSkipped: payment.remindersSkipped + billing.remindersSkipped,
      projectIds: Array.from(new Set([...payment.projectIds, ...billing.projectIds])),
      paymentReminders: {
        remindersCreated: payment.remindersCreated,
        remindersSkipped: payment.remindersSkipped,
      },
      billingReminders: {
        billingsScanned: billing.billingsScanned,
        dueBillings: billing.dueBillings,
        remindersCreated: billing.remindersCreated,
        remindersSkipped: billing.remindersSkipped,
      },
    });
  } catch (error) {
    return toErrorResponse(error, {
      route: '/api/cron/overdue-reminders',
      method,
      userId,
    });
  }
}

/** GET /api/cron/overdue-reminders — dipanggil cron server/Docker tiap pagi 08:00 WIB. */
export async function GET(request: Request): Promise<Response> {
  return runReminderCron(request, 'GET');
}

/** POST /api/cron/overdue-reminders — alternatif untuk scheduler yang hanya mendukung POST. */
export async function POST(request: Request): Promise<Response> {
  return runReminderCron(request, 'POST');
}
