import { describe, expect, it } from 'vitest';

import { buildPrintFooterInfo, printDate, printMoney, printPercent, printQty } from '../format';
import { buildBudgetFpbPrintModel, buildFpbPrintModel } from '../fpb-print';
import { paginate } from '../pagination';
import { buildPoPrintModel } from '../po-print';
import { buildTtmPrintModel } from '../ttm-print';

describe('format dokumen cetak', () => {
  it('memformat nominal dan qty gaya dokumen legacy (en-US, dua desimal)', () => {
    expect(printMoney('1937000')).toBe('1,937,000.00');
    expect(printMoney(null)).toBe('');
    expect(printQty('500')).toBe('500.00');
    expect(printPercent('11')).toBe('11.00%');
  });

  it('memakai gaya tanggal berbeda per dokumen', () => {
    expect(printDate('2026-11-05', 'fpb')).toBe('05 November 2026');
    expect(printDate('2026-02-19', 'po')).toBe('19 February 2026');
    expect(printDate('2026-12-23', 'ttm')).toBe('23-December-2026');
    expect(printDate(null)).toBe('');
  });

  it('menghitung footer cetak pada zona WIB dengan gaya per dokumen', () => {
    const now = new Date('2026-12-23T13:12:33Z');
    expect(buildPrintFooterInfo(now, 'po')).toEqual({ date: '23-Dec-2026', time: '20:12:33' });
    expect(buildPrintFooterInfo(now, 'ttm')).toEqual({
      date: '12/23/2026',
      time: '8:12:33 PM',
    });
    expect(buildPrintFooterInfo(now, 'fpb')).toEqual({
      date: '23-Dec-2026',
      time: '8:12:33PM',
    });
  });
});

describe('paginate', () => {
  it('memecah item sesuai batas halaman dan menjaga halaman kosong', () => {
    expect(paginate([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(paginate([], 10)).toEqual([[]]);
    expect(paginate([1, 2], 0)).toEqual([[1], [2]]);
  });
});

describe('buildFpbPrintModel', () => {
  const base = {
    requestNumber: '0178/FPB-P/KT/SPF/ATI-SBY/11-26',
    formNumber: '0178',
    status: 'DISETUJUI',
    project: { code: 'SPF', name: 'Pabrik Particle Board', location: 'Inderalaya' },
    requestedBy: { name: 'Farhan' },
    notes: 'Kerja tambah',
    submittedAt: '2026-11-05T00:00:00.000Z',
    createdAt: '2026-11-01T00:00:00.000Z',
    approvedAt: '2026-11-25T00:00:00.000Z',
    items: [
      {
        materialName: 'POWER AMPLIFIER 480 W',
        specification: null,
        qtyRequested: '1',
        uom: 'UNIT',
        estimatedUnitPrice: '2500000',
        lineEstimate: null,
      },
      {
        materialName: 'KABEL',
        specification: '2 x 2 mm',
        qtyRequested: '10',
        uom: 'MTR',
        estimatedUnitPrice: null,
        lineEstimate: null,
      },
    ],
    approvals: [
      { step: 1, approverRole: 'QS', status: 'DISETUJUI', decidedBy: { name: 'Didit' } },
      { step: 2, approverRole: 'DIREKSI', status: 'DISETUJUI', decidedBy: { name: 'Danny' } },
    ],
  };

  it('memetakan header, item, dan tanda tangan formulir FPB', () => {
    const model = buildFpbPrintModel(base);

    expect(model.statusLabel).toBe('POSTX');
    expect(model.revision).toBe('0');
    expect(model.date).toBe('05 November 2026');
    expect(model.approvedDate).toBe('25 November 2026');
    expect(model.items[0]).toMatchObject({
      no: 1,
      unitPrice: '2,500,000.00',
      amount: '2,500,000.00',
    });
    expect(model.items[1]).toMatchObject({
      no: 2,
      description: 'KABEL - 2 x 2 mm',
      unitPrice: '',
      amount: '',
    });
    expect(model.signatures).toEqual([
      { label: 'Diterima Purchasing', name: null },
      { label: 'Menyetujui SM', name: 'Didit' },
      { label: 'Menyetujui PM', name: 'Danny' },
      { label: 'Hormat Kami / Logistik Proyek', name: 'Farhan' },
    ]);
  });

  it('memakai nomor internal bila nomor formulir belum ada', () => {
    const model = buildFpbPrintModel({ ...base, formNumber: null });

    expect(model.formNumber).toBe('');
    expect(model.requestNumber).toBe(base.requestNumber);
  });

  it('membangun FPB Addendum tanpa harga', () => {
    const model = buildBudgetFpbPrintModel({
      requestNumber: '0001/FPB-P/KT/SPF/ATI-SBY/12-26',
      formNumber: '0001',
      kind: 'ADDENDUM',
      status: 'DIAJUKAN',
      project: { code: 'SPF', name: 'Pabrik Particle Board', location: null },
      requestedBy: { name: 'Admin' },
      notes: null,
      submittedAt: null,
      createdAt: '2026-12-20T00:00:00.000Z',
      approvedAt: null,
      items: [
        { materialName: 'SAKELAR', specification: null, qtyRequested: '2', uom: 'PCS' },
      ],
      approvals: [],
    });

    expect(model.statusLabel).toBe('DIAJUKAN');
    expect(model.items[0]).toMatchObject({ unitPrice: '', amount: '' });
    expect(model.signatures[1].name).toBeNull();
  });
});

describe('buildPoPrintModel', () => {
  it('menghitung diskon header berurutan dan total cetak', () => {
    const model = buildPoPrintModel({
      poNumber: '0187/SPF/ATI-SBY/02-26',
      poDate: '2026-02-19',
      supplierName: 'SIBALEC',
      note: null,
      projectCode: 'SPF',
      projectName: 'Pabrik Particle Board',
      projectLocation: 'Inderalaya',
      subtotalAmount: '1937000',
      disc1Type: 'PERCENTAGE',
      disc1Value: '10',
      disc2Type: 'AMOUNT',
      disc2Value: '37000',
      disc3Type: 'PERCENTAGE',
      disc3Value: '0',
      taxPercent: '11',
      taxAmount: '213070',
      totalAmount: '2150070',
      approvedAt: '2026-02-20T00:00:00.000Z',
      createdAt: '2026-02-19T00:00:00.000Z',
      createdByName: 'Cindy',
      approvedByName: 'Danny',
      lines: [
        {
          materialName: 'KABEL ITC 2 X 2 X 0.6 MM2',
          specification: null,
          qty: '500',
          uom: 'MTR',
          unitPrice: '3874',
          discountAmount: '0',
          lineTotal: '1937000',
        },
      ],
    });

    expect(model.disc1Amount).toBe('193,700.00');
    expect(model.disc2Amount).toBe('37,000.00');
    expect(model.disc3Amount).toBe('0.00');
    expect(model.taxPercent).toBe('11.00%');
    expect(model.total).toBe('2,150,070.00');
    expect(model.poDate).toBe('19 February 2026');
    expect(model.items[0].qty).toBe('500.00');
    expect(model.signatures.map((signature) => signature.name)).toEqual([
      'Cindy',
      'Danny',
      'SIBALEC',
    ]);
  });
});

describe('buildTtmPrintModel', () => {
  it('memetakan nomor formulir, nomor sistem, dan item TTM', () => {
    const model = buildTtmPrintModel({
      receiptNumber: '0003/TTM/SPF/ATI-SBY/12-26',
      formNumber: '3145220',
      receivedDate: '2026-12-23',
      notes: null,
      project: { code: 'SPF', name: 'Pabrik Particle Board' },
      poNumber: '0187/SPF/ATI-SBY/02-26',
      supplierName: 'SIBALEC',
      receivedBy: { name: 'Farhan' },
      items: [
        {
          materialName: 'KABEL ITC 2 X 2 X 0.6 MM2',
          specification: null,
          qtyReceived: '500',
          uom: 'MTR',
        },
      ],
    });

    expect(model.formNumber).toBe('3145220');
    expect(model.systemNumber).toBe('0003');
    expect(model.date).toBe('23-December-2026');
    expect(model.items[0]).toMatchObject({ qty: '500.00', uom: 'MTR' });
    expect(model.signatures[0]).toEqual({ label: 'Logistik', name: 'Farhan' });
  });
});
