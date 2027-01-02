import { describe, expect, it } from 'vitest';

import { buildKbsCard, computeProjectCashSummary } from '../projectAdmin';

describe('projectAdmin engine', () => {
  it('saldo = saldo awal + transfer DITRANSFER - realisasi DISETUJUI', () => {
    const summary = computeProjectCashSummary({
      openingBalance: '1000.00',
      transfers: [
        { id: 't1', senderName: 'A', transferDate: '2026-01-02', netAmount: '500.00', transferred: true },
        { id: 't2', senderName: 'B', transferDate: '2026-01-03', netAmount: '400.00', transferred: false },
      ],
      realizations: [
        { id: 'r1', effectiveDate: '2026-01-04', description: 'Beli', approvedAmount: '300.00', approved: true },
        { id: 'r2', effectiveDate: '2026-01-05', description: 'Diajukan', approvedAmount: '200.00', approved: false },
      ],
    });

    expect(summary.totalTransfer).toBe('500.00');
    expect(summary.totalApprovedRealization).toBe('300.00');
    expect(summary.remaining).toBe('1200.00');
  });

  it('kartu KBS: saldo awal, transfer debet, realisasi kredit, saldo berjalan', () => {
    const card = buildKbsCard({
      openingBalance: '100.00',
      transfers: [
        { id: 't1', senderName: 'A', transferDate: '2026-01-02', netAmount: '50.00', transferred: true },
      ],
      realizations: [
        { id: 'r1', effectiveDate: '2026-01-01', description: 'Material', approvedAmount: '30.00', approved: true },
      ],
    });

    expect(card.rows.map((row) => row.source)).toEqual(['OPENING', 'REALIZATION', 'TRANSFER']);
    expect(card.rows[0].balance).toBe('100.00');
    expect(card.rows[1].balance).toBe('70.00');
    expect(card.rows[2].balance).toBe('120.00');
  });

  it('filter periode: saldo awal periode memuat mutasi sebelum from', () => {
    const summary = computeProjectCashSummary({
      openingBalance: '100.00',
      transfers: [
        { id: 't1', senderName: 'A', transferDate: '2026-01-02', netAmount: '50.00', transferred: true },
        { id: 't2', senderName: 'A', transferDate: '2026-02-02', netAmount: '20.00', transferred: true },
      ],
      realizations: [],
      from: '2026-02-01',
      to: '2026-02-28',
    });

    expect(summary.opening).toBe('150.00');
    expect(summary.totalTransfer).toBe('20.00');
    expect(summary.remaining).toBe('170.00');
  });
});
