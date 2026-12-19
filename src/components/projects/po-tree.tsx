'use client';

import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

import type { PaymentTermDTO, PurchaseOrderDTO } from '@/lib/dto';

/**
 * Baris tabel PO dengan termin sebagai anak (menggantikan pohon Split PO).
 * Termin hanya ditampilkan bila PO memiliki `paymentTerms` dan sedang dibuka.
 */
export interface PoRow {
  kind: 'po';
  order: PurchaseOrderDTO;
  hasTerms: boolean;
  expanded: boolean;
  termCount: number;
}

export interface PoTermRow {
  kind: 'term';
  order: PurchaseOrderDTO;
  term: PaymentTermDTO;
  index: number;
  count: number;
}

export type FlatPoTermRow = PoRow | PoTermRow;

/** Ratakan PO + termin menjadi baris tabel sesuai status buka/tutup tiap PO. */
export function flattenPoTermRows(
  orders: readonly PurchaseOrderDTO[],
  expandedIds: ReadonlySet<string>,
): FlatPoTermRow[] {
  const rows: FlatPoTermRow[] = [];

  for (const order of orders) {
    const terms = order.paymentTerms;
    const hasTerms = terms.length > 0;
    const expanded = hasTerms && expandedIds.has(order.id);

    rows.push({
      kind: 'po',
      order,
      hasTerms,
      expanded,
      termCount: terms.length,
    });

    if (expanded) {
      terms.forEach((term, index) => {
        rows.push({ kind: 'term', order, term, index, count: terms.length });
      });
    }
  }

  return rows;
}

/** Sel pertama tabel PO dengan chevron buka/tutup daftar termin. */
export function PoTermToggleCell({
  row,
  onToggle,
  children,
}: {
  row: PoRow;
  onToggle: (poId: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-1">
      {row.hasTerms ? (
        <button
          type="button"
          onClick={() => onToggle(row.order.id)}
          aria-expanded={row.expanded}
          aria-label={`${row.expanded ? 'Tutup' : 'Buka'} termin PO ${row.order.poNumber ?? ''}`.trim()}
          className="mt-0.5 grid size-4 shrink-0 cursor-pointer place-items-center rounded text-slate-500 hover:bg-slate-200"
        >
          {row.expanded ? (
            <ChevronDown aria-hidden className="size-3.5" />
          ) : (
            <ChevronRight aria-hidden className="size-3.5" />
          )}
        </button>
      ) : (
        <span aria-hidden className="mt-0.5 size-4 shrink-0" />
      )}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
