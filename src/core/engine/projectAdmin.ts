// Logika murni modul Admin Proyek: saldo dan kartu KBS. Tanpa impor React/Next/Prisma.
import Decimal from 'decimal.js';

export interface KbsTransferSource {
  id: string;
  senderName: string;
  transferDate: string; // yyyy-mm-dd
  netAmount: string;
  /** Hanya transfer berstatus DITRANSFER yang dihitung. */
  transferred: boolean;
}

export interface KbsRealizationSource {
  id: string;
  /** Tanggal efektif (tanggal input atau fallback tanggal pencatatan). */
  effectiveDate: string;
  description: string;
  approvedAmount: string | null;
  approved: boolean;
}

export interface KbsCardRow {
  key: string;
  date: string | null;
  description: string;
  debit: string;
  credit: string;
  balance: string;
  source: 'OPENING' | 'TRANSFER' | 'REALIZATION';
}

export interface KbsCard {
  rows: KbsCardRow[];
  opening: string;
  totalTransfer: string;
  totalApprovedRealization: string;
  remaining: string;
}

export interface KbsCardInput {
  openingBalance: string | null;
  transfers: readonly KbsTransferSource[];
  realizations: readonly KbsRealizationSource[];
  /** Filter periode (yyyy-mm-dd), opsional. */
  from?: string | null;
  to?: string | null;
}

function dec(value: string | null | undefined): Decimal {
  return new Decimal(value ?? 0);
}

function within(date: string, from?: string | null, to?: string | null): boolean {
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

/**
 * Saldo sisa = saldo awal + Σ transfer DITRANSFER − Σ realisasi DISETUJUI.
 * Bila periode difilter, saldo awal kartu adalah saldo berjalan sebelum `from`.
 */
export function computeProjectCashSummary(input: KbsCardInput): {
  opening: string;
  totalTransfer: string;
  totalApprovedRealization: string;
  remaining: string;
} {
  const opening = dec(input.openingBalance);
  let transferredBefore = new Decimal(0);
  let approvedBefore = new Decimal(0);

  for (const transfer of input.transfers) {
    if (!transfer.transferred) continue;
    if (input.from && transfer.transferDate < input.from) {
      transferredBefore = transferredBefore.plus(dec(transfer.netAmount));
    }
  }

  for (const realization of input.realizations) {
    if (!realization.approved) continue;
    if (input.from && realization.effectiveDate < input.from) {
      approvedBefore = approvedBefore.plus(dec(realization.approvedAmount));
    }
  }

  let totalTransfer = new Decimal(0);
  let totalApproved = new Decimal(0);

  for (const transfer of input.transfers) {
    if (!transfer.transferred) continue;
    if (within(transfer.transferDate, input.from, input.to)) {
      totalTransfer = totalTransfer.plus(dec(transfer.netAmount));
    }
  }

  for (const realization of input.realizations) {
    if (!realization.approved) continue;
    if (within(realization.effectiveDate, input.from, input.to)) {
      totalApproved = totalApproved.plus(dec(realization.approvedAmount));
    }
  }

  const openingInPeriod = opening.plus(transferredBefore).minus(approvedBefore);
  const remaining = openingInPeriod.plus(totalTransfer).minus(totalApproved);

  return {
    opening: openingInPeriod.toFixed(2),
    totalTransfer: totalTransfer.toFixed(2),
    totalApprovedRealization: totalApproved.toFixed(2),
    remaining: remaining.toFixed(2),
  };
}

interface Movement {
  key: string;
  date: string;
  description: string;
  debit: Decimal;
  credit: Decimal;
  source: KbsCardRow['source'];
}

/** Membangun kartu KBS: saldo awal, transfer (debet), realisasi disetujui (kredit), saldo berjalan. */
export function buildKbsCard(input: KbsCardInput): KbsCard {
  const summary = computeProjectCashSummary(input);
  const movements: Movement[] = [];

  for (const transfer of input.transfers) {
    if (!transfer.transferred) continue;
    if (!within(transfer.transferDate, input.from, input.to)) continue;
    movements.push({
      key: `transfer-${transfer.id}`,
      date: transfer.transferDate,
      description: `Transfer dari ${transfer.senderName}`,
      debit: dec(transfer.netAmount),
      credit: new Decimal(0),
      source: 'TRANSFER',
    });
  }

  for (const realization of input.realizations) {
    if (!realization.approved) continue;
    if (!within(realization.effectiveDate, input.from, input.to)) continue;
    movements.push({
      key: `realization-${realization.id}`,
      date: realization.effectiveDate,
      description: realization.description,
      debit: new Decimal(0),
      credit: dec(realization.approvedAmount),
      source: 'REALIZATION',
    });
  }

  movements.sort((left, right) => {
    if (left.date !== right.date) return left.date < right.date ? -1 : 1;
    return left.key < right.key ? -1 : left.key > right.key ? 1 : 0;
  });

  let running = dec(summary.opening);
  const rows: KbsCardRow[] = [
    {
      key: 'opening',
      date: input.from ?? null,
      description: input.from ? 'Saldo Awal Periode' : 'Saldo Awal',
      debit: running.toFixed(2),
      credit: '0.00',
      balance: running.toFixed(2),
      source: 'OPENING',
    },
  ];

  for (const movement of movements) {
    running = running.plus(movement.debit).minus(movement.credit);
    rows.push({
      key: movement.key,
      date: movement.date,
      description: movement.description,
      debit: movement.debit.toFixed(2),
      credit: movement.credit.toFixed(2),
      balance: running.toFixed(2),
      source: movement.source,
    });
  }

  return { rows, ...summary };
}
