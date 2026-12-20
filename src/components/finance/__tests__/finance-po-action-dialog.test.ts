import { describe, expect, it } from 'vitest';

import {
  availableTermActions,
  toTermActionTarget,
} from '../finance-po-action-dialog';

const BASE = {
  termId: 'term-1',
  label: 'DP',
  amount: '1000000.00',
  paymentMethod: 'TRANSFER',
};

describe('availableTermActions', () => {
  it('BELUM_BAYAR ber-metode TRANSFER hanya menawarkan bayar', () => {
    expect(availableTermActions({ ...BASE, status: 'BELUM_BAYAR' })).toEqual(['bayar']);
  });

  it('BELUM_BAYAR ber-metode CASH hanya menawarkan bayar', () => {
    expect(
      availableTermActions({ ...BASE, paymentMethod: 'CASH', status: 'BELUM_BAYAR' }),
    ).toEqual(['bayar']);
  });

  it('BELUM_BAYAR ber-metode GIRO hanya menawarkan serah giro', () => {
    expect(
      availableTermActions({ ...BASE, paymentMethod: 'GIRO', status: 'BELUM_BAYAR' }),
    ).toEqual(['serahkan-giro']);
  });

  it('GIRO_BEREDAR menawarkan cairkan giro dan batalkan', () => {
    expect(
      availableTermActions({
        ...BASE,
        paymentMethod: 'GIRO',
        status: 'GIRO_BEREDAR',
      }),
    ).toEqual(['cairkan-giro', 'batalkan']);
  });

  it('LUNAS hanya menawarkan batalkan', () => {
    expect(availableTermActions({ ...BASE, status: 'LUNAS' })).toEqual(['batalkan']);
  });

  it('kandidat tanpa termId tidak memiliki aksi', () => {
    expect(
      availableTermActions({
        ...BASE,
        termId: null,
        status: 'BELUM_BAYAR',
      }),
    ).toEqual([]);
  });
});

describe('toTermActionTarget', () => {
  it('menormalkan kandidat termin dan menolak baris tanpa termId', () => {
    expect(toTermActionTarget({ ...BASE, status: 'BELUM_BAYAR' })).toMatchObject({
      termId: 'term-1',
      label: 'DP',
      status: 'BELUM_BAYAR',
    });

    expect(toTermActionTarget({ ...BASE, status: 'LUNAS' })).toMatchObject({
      termId: 'term-1',
      status: 'LUNAS',
    });
    expect(toTermActionTarget({ ...BASE, termId: null, status: 'LUNAS' })).toBeNull();
    expect(toTermActionTarget(null)).toBeNull();
  });
});
