import { describe, expect, it } from 'vitest';

import {
  buildMockFpbNumber,
  createEmptyMockState,
  createMockFpb,
  currentApprovalStep,
  decideMockStep,
  fpbOverLineCount,
  fpbQtyByUom,
  itemRemainingQtyRaw,
  poolPosition,
  type MockState,
} from '../fpb-budget-mockup-store';

function makeState(): MockState {
  const state = createEmptyMockState();

  return {
    ...state,
    materials: [
      { id: 'mat-semen', name: 'Semen', uom: 'sak' },
      { id: 'mat-cctv', name: 'CCTV', uom: 'unit' },
    ],
    budgets: {
      ADDENDUM: {
        ...state.budgets.ADDENDUM,
        items: [
          {
            id: 'kt-item',
            materialId: 'mat-semen',
            materialName: 'Semen',
            specification: '50 kg',
            uom: 'sak',
            qty: '10',
          },
        ],
      },
      OVERBUDGET: {
        ...state.budgets.OVERBUDGET,
        items: [
          {
            id: 'ob-item',
            materialId: 'mat-cctv',
            materialName: 'CCTV',
            specification: 'Dome 2MP',
            uom: 'unit',
            qty: '5',
          },
        ],
      },
    },
  };
}

const MID_DECEMBER_2026 = new Date(2026, 11, 15, 12, 0, 0);

describe('buildMockFpbNumber', () => {
  it('menambahkan segmen KT hanya untuk addendum', () => {
    expect(
      buildMockFpbNumber({
        sequence: 2,
        pool: 'ADDENDUM',
        projectCode: 'MTM',
        date: MID_DECEMBER_2026,
      }),
    ).toBe('0002/FPB-P/KT/MTM/ATI-SBY/12-26');

    expect(
      buildMockFpbNumber({
        sequence: 2,
        pool: 'OVERBUDGET',
        projectCode: 'MTM',
        date: MID_DECEMBER_2026,
      }),
    ).toBe('0002/FPB-P/MTM/ATI-SBY/12-26');
  });

  it('menormalisasi kode proyek dan mem-padding urutan', () => {
    expect(
      buildMockFpbNumber({
        sequence: 7,
        pool: 'OVERBUDGET',
        projectCode: 'gedung timur',
        date: MID_DECEMBER_2026,
      }),
    ).toBe('0007/FPB-P/GEDUNG-TIMUR/ATI-SBY/12-26');
  });
});

describe('createMockFpb', () => {
  it('menyimpan snapshot sisa dan kelebihan qty tanpa harga', () => {
    const fpb = createMockFpb(
      makeState(),
      'OVERBUDGET',
      [{ budgetItemId: 'ob-item', qty: '7' }],
      'Uji over',
      MID_DECEMBER_2026,
    );

    expect(fpb).not.toBeNull();
    expect(fpb?.items[0].remainingQtyAtCreate).toBe('5');
    expect(fpb?.items[0].overQty).toBe('2');
    expect(fpb ? fpbOverLineCount(fpb) : -1).toBe(1);
    expect(
      fpb ? fpbQtyByUom(fpb).map((row) => `${row.uom}:${row.qty.toString()}`) : [],
    ).toEqual(['UNIT:7']);
  });

  it('menolak FPB tanpa baris qty positif', () => {
    expect(
      createMockFpb(makeState(), 'ADDENDUM', [{ budgetItemId: 'kt-item', qty: '0' }], ''),
    ).toBeNull();
  });

  it('memakai rantai approval sesuai pool', () => {
    const addendum = createMockFpb(
      makeState(),
      'ADDENDUM',
      [{ budgetItemId: 'kt-item', qty: '1' }],
      '',
    );
    const over = createMockFpb(
      makeState(),
      'OVERBUDGET',
      [{ budgetItemId: 'ob-item', qty: '1' }],
      '',
    );

    expect(addendum?.steps.map((step) => step.role)).toEqual(['QS', 'DIREKSI']);
    expect(over?.steps.map((step) => step.role)).toEqual(['PIC_PROYEK', 'DIREKSI']);
  });
});

describe('posisi pool berbasis volume', () => {
  it('menghitung baris over dan tidak mencampur KT dengan overbudget', () => {
    const state = makeState();
    const ktFpb = createMockFpb(
      state,
      'ADDENDUM',
      [{ budgetItemId: 'kt-item', qty: '12' }],
      '',
    );
    const nextState: MockState = {
      ...state,
      fpbs: ktFpb ? [ktFpb] : [],
      counter: ktFpb?.sequence ?? 0,
    };

    const addendum = poolPosition(nextState, 'ADDENDUM');
    expect(addendum.materialCount).toBe(1);
    expect(addendum.pendingCount).toBe(1);
    expect(addendum.overLineCount).toBe(1);
    expect(addendum.negativeItemCount).toBe(1);
    expect(itemRemainingQtyRaw(nextState, 'ADDENDUM', 'kt-item').toString()).toBe('-2');

    const over = poolPosition(nextState, 'OVERBUDGET');
    expect(over.materialCount).toBe(1);
    expect(over.pendingCount).toBe(0);
    expect(over.negativeItemCount).toBe(0);
  });
});

describe('approval berjenjang', () => {
  function makeSubmitted() {
    const state = makeState();
    const fpb = createMockFpb(
      state,
      'ADDENDUM',
      [{ budgetItemId: 'kt-item', qty: '1' }],
      '',
    );

    if (!fpb) throw new Error('FPB uji gagal dibuat');

    return { fpb, state: { ...state, fpbs: [fpb], counter: fpb.sequence } };
  }

  it('maju ke Direksi lalu disetujui penuh', () => {
    const { fpb, state } = makeSubmitted();
    const [first, second] = fpb.steps;

    const afterQs = decideMockStep(state, fpb.id, first.id, 'APPROVE', 'OK dari QS');
    expect(afterQs.fpbs[0].status).toBe('DIAJUKAN');
    expect(currentApprovalStep(afterQs.fpbs[0])?.role).toBe('DIREKSI');

    const afterDireksi = decideMockStep(afterQs, fpb.id, second.id, 'APPROVE', 'OK');
    expect(afterDireksi.fpbs[0].status).toBe('DISETUJUI');
    expect(currentApprovalStep(afterDireksi.fpbs[0])).toBeNull();
  });

  it('penolakan membatalkan tahap berikutnya', () => {
    const { fpb, state } = makeSubmitted();
    const rejected = decideMockStep(state, fpb.id, fpb.steps[0].id, 'REJECT', 'Tidak sesuai');

    expect(rejected.fpbs[0].status).toBe('DITOLAK');
    expect(rejected.fpbs[0].steps[1].status).toBe('DIBATALKAN');
  });

  it('klarifikasi menahan FPB sampai dijawab pengaju', () => {
    const { fpb, state } = makeSubmitted();
    const clarified = decideMockStep(
      state,
      fpb.id,
      fpb.steps[0].id,
      'CLARIFY',
      'Mohon penawaran supplier',
    );

    expect(clarified.fpbs[0].status).toBe('PERLU_KLARIFIKASI');
    expect(currentApprovalStep(clarified.fpbs[0])?.status).toBe('KLARIFIKASI');
  });
});
