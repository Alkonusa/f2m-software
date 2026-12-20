// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  ProjectCashFlowChart,
  ProjectCashFlowChartCard,
  ProjectProgressChart,
  buildProjectCashFlowChartData,
  buildProjectProgressChartData,
  buildSnapshotCashFlowChartData,
  buildSnapshotProgressChartData,
} from '../project-cash-flow-chart';
import { makeCashFlow } from '@/test/fixtures';

function makeDeficitCashFlow() {
  const flow = makeCashFlow();

  return {
    ...flow,
    months: [
      flow.months[0],
      {
        ...flow.months[1],
        totalCashOut: '250000000.00',
        nettCashFlow: '-250000000.00',
        cumulativeCashBalance: '-52000000.00',
        hasNegativeNett: true,
        isCumulativeDeficit: true,
      },
      {
        ...flow.months[2],
        cumulativeCashBalance: '-60000000.00',
        isCumulativeDeficit: true,
      },
    ],
    hasDeficitAlert: true,
    firstDeficitPeriod: { periodYear: 2026, periodMonth: 2 },
  };
}

describe('buildProjectCashFlowChartData', () => {
  it('memetakan 4 seri cash flow per bulan dari matriks', () => {
    const flow = makeCashFlow();
    flow.items[0].periods[0].isPaid = true;
    flow.items[0].periods[0].termStatus = 'LUNAS';

    const data = buildProjectCashFlowChartData(flow);

    expect(data).toHaveLength(3);
    expect(data[0]).toMatchObject({
      periodYear: 2026,
      periodMonth: 1,
      cashInRencana: 200_000_000,
      cashInRealisasi: 0,
      cashOutRencana: 0,
      cashOutRealisasi: 2_000_000,
      isDeficit: false,
    });
    expect(data[0]).not.toHaveProperty('cumulativeBalance');
    expect(data[2]).toMatchObject({
      cashOutRencana: 8_000_000,
      cashOutRealisasi: 0,
    });
  });

  it('memisahkan termin LUNAS dan BELUM_BAYAR pada PO yang sama', () => {
    const flow = makeCashFlow();
    flow.items[0].periods = [
      {
        termId: 'term-dp',
        label: 'DP',
        paymentMethod: 'TRANSFER',
        termStatus: 'LUNAS',
        giroNumber: null,
        giroDueDate: null,
        dueDate: '2026-01-15',
        periodYear: 2026,
        periodMonth: 1,
        amount: '2000000.00',
        isPaid: true,
        paidAt: '2026-01-15T00:00:00.000Z',
        isLocked: false,
        isClosedPeriod: false,
      },
      {
        termId: 'term-pelunasan',
        label: 'Pelunasan',
        paymentMethod: 'TRANSFER',
        termStatus: 'BELUM_BAYAR',
        giroNumber: null,
        giroDueDate: null,
        dueDate: '2026-03-10',
        periodYear: 2026,
        periodMonth: 3,
        amount: '8000000.00',
        isPaid: false,
        paidAt: null,
        isLocked: false,
        isClosedPeriod: false,
      },
    ];

    const data = buildProjectCashFlowChartData(flow);

    expect(data[0]).toMatchObject({ cashOutRencana: 0, cashOutRealisasi: 2_000_000 });
    expect(data[2]).toMatchObject({ cashOutRencana: 8_000_000, cashOutRealisasi: 0 });
  });

  it('mengembalikan array kosong saat belum ada bulan cash flow', () => {
    const flow = makeCashFlow({ months: [], closedPeriods: [] });

    expect(buildProjectCashFlowChartData(flow)).toEqual([]);
  });

  it('menandai bulan defisit tanpa menyertakan saldo kas akhir', () => {
    const data = buildProjectCashFlowChartData(makeDeficitCashFlow());

    expect(data.some((point) => point.isDeficit)).toBe(true);
    expect(data[1].isDeficit).toBe(true);
    expect(data[1]).not.toHaveProperty('cumulativeBalance');
  });
});

describe('buildSnapshotCashFlowChartData', () => {
  it('memakai data beku snapshot termasuk kontrak dan termin PO', () => {
    const snapshot = {
      periodYear: 2026,
      periodMonth: 2,
      months: [
        {
          periodYear: 2026,
          periodMonth: 1,
          totalCashIn: '1000000.00',
          totalCashOut: '400000.00',
          isCumulativeDeficit: false,
        },
        {
          periodYear: 2026,
          periodMonth: 2,
          totalCashIn: '500000.00',
          totalCashOut: '900000.00',
          isCumulativeDeficit: false,
        },
      ],
      contracts: [
        {
          months: [
            { periodYear: 2026, periodMonth: 1, totalCashIn: '1000000.00' },
            { periodYear: 2026, periodMonth: 2, totalCashIn: '500000.00' },
          ],
        },
      ],
      items: [
        {
          periods: [
            {
              periodYear: 2026,
              periodMonth: 1,
              amount: '400000.00',
              termId: 'term-1',
              termStatus: 'LUNAS',
              isPaid: true,
            },
          ],
        },
      ],
    };

    const data = buildSnapshotCashFlowChartData(snapshot);

    expect(data).toHaveLength(2);
    expect(data[0]).toMatchObject({
      cashInRencana: 1_000_000,
      cashInRealisasi: 0,
      cashOutRencana: 0,
      cashOutRealisasi: 400_000,
    });
    expect(data[1]).toMatchObject({
      cashInRencana: 500_000,
      cashInRealisasi: 0,
      cashOutRencana: 0,
      cashOutRealisasi: 0,
    });
  });

  it('tetap menggambar snapshot lama tanpa kontrak/item memakai nilai rencana beku', () => {
    const data = buildSnapshotCashFlowChartData({
      months: [
        {
          periodYear: 2026,
          periodMonth: 1,
          totalCashIn: '300000.00',
          totalCashOut: '100000.00',
          isCumulativeDeficit: true,
        },
      ],
    });

    expect(data).toEqual([
      expect.objectContaining({
        cashInRencana: 300_000,
        cashInRealisasi: 0,
        cashOutRencana: 100_000,
        cashOutRealisasi: 0,
        isDeficit: true,
      }),
    ]);
    expect(data[0]).not.toHaveProperty('cumulativeBalance');
  });

  it('mengembalikan array kosong untuk payload tidak valid', () => {
    expect(buildSnapshotCashFlowChartData(null)).toEqual([]);
    expect(buildSnapshotCashFlowChartData('bukan payload')).toEqual([]);
  });
});

describe('buildProjectProgressChartData', () => {
  it('memakai sumber progres kumulatif tunggal tertimbang nilai kontrak', () => {
    const flow = makeCashFlow();
    flow.contracts[0].months[0].cumulativeProgress = '40.00';

    const data = buildProjectProgressChartData(flow);
    const snapshotData = buildSnapshotProgressChartData(flow);

    expect(data[0]).toMatchObject({ periodYear: 2026, periodMonth: 1, planProgress: 40 });
    expect(data[0]).not.toHaveProperty('realizedProgress');
    expect(snapshotData[0]).toMatchObject({ planProgress: 40 });
  });

  it('menampilkan grafik progres tunggal tanpa seri realisasi approved', () => {
    const flow = makeCashFlow();
    flow.contracts[0].months[0].cumulativeProgress = '40.00';

    render(<ProjectProgressChart data={buildProjectProgressChartData(flow)} />);

    expect(screen.getByTestId('project-progress-chart')).toBeInTheDocument();
    expect(screen.getByTestId('project-progress-chart')).not.toHaveAttribute(
      'data-approved-months',
    );
  });
});

describe('ProjectCashFlowChartCard', () => {
  it('menampilkan grafik lengkap dan dapat disembunyikan/ditampilkan kembali', async () => {
    const user = userEvent.setup();
    const data = buildProjectCashFlowChartData(makeCashFlow());

    render(<ProjectCashFlowChartCard data={data} modeLabel="Live Workspace" />);

    expect(screen.getByText('Grafik Cash Flow Proyek')).toBeInTheDocument();
    expect(screen.getByText('Live Workspace')).toBeInTheDocument();
    expect(screen.getByTestId('project-cash-flow-chart')).toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: /Sembunyikan Grafik/i });
    expect(toggle).toHaveAttribute('type', 'button');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await user.click(toggle);

    expect(screen.queryByTestId('project-cash-flow-chart')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tampilkan Grafik/i })).toHaveAttribute(
      'aria-expanded',
      'false',
    );

    await user.click(screen.getByRole('button', { name: /Tampilkan Grafik/i }));

    expect(screen.getByTestId('project-cash-flow-chart')).toBeInTheDocument();
  });

  it('menampilkan peringatan defisit pada kartu grafik', () => {
    render(
      <ProjectCashFlowChartCard
        data={buildProjectCashFlowChartData(makeDeficitCashFlow())}
        modeLabel="Live Workspace"
        hasDeficitAlert
      />,
    );

    expect(screen.getByText('Defisit kas')).toBeInTheDocument();
    expect(screen.getByText('Proyeksi defisit kas')).toBeInTheDocument();
    expect(screen.getByTestId('project-cash-flow-chart')).toHaveAttribute(
      'data-deficit',
      'true',
    );
  });

  it('menampilkan pesan kosong saat data grafik belum tersedia', () => {
    render(<ProjectCashFlowChart data={[]} />);

    expect(screen.getByRole('status')).toHaveTextContent(
      'Belum ada data arus kas proyek untuk digambarkan.',
    );
    expect(screen.queryByTestId('project-cash-flow-chart')).not.toBeInTheDocument();
  });
});
