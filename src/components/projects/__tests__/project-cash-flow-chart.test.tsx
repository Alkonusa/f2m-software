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
  it('memetakan bulan, rencana, realisasi, dan saldo kumulatif dari matriks cash flow', () => {
    const flow = makeCashFlow();
    flow.closedPeriods = [{ periodYear: 2026, periodMonth: 1 }];
    flow.items[0].periods[0].isPaid = true;

    const data = buildProjectCashFlowChartData(flow);

    expect(data).toHaveLength(3);
    expect(data[0]).toMatchObject({
      periodYear: 2026,
      periodMonth: 1,
      cashInPlan: 200_000_000,
      cashInRealized: 200_000_000,
      cashOutPlan: 2_000_000,
      cashOutRealized: 2_000_000,
      cumulativeBalance: 198_000_000,
      isDeficit: false,
    });
    // Bulan setelah periode tutup belum tercatat sebagai realisasi Cash In.
    expect(data[1].cashInRealized).toBe(0);
    expect(data[1].cashOutRealized).toBe(0);
  });

  it('mengembalikan array kosong saat belum ada bulan cash flow', () => {
    const flow = makeCashFlow({ months: [], closedPeriods: [] });

    expect(buildProjectCashFlowChartData(flow)).toEqual([]);
  });

  it('menandai bulan defisit agar grafik dan indikator peringatan konsisten', () => {
    const data = buildProjectCashFlowChartData(makeDeficitCashFlow());

    expect(data.some((point) => point.isDeficit)).toBe(true);
    expect(data[1].cumulativeBalance).toBe(-52_000_000);
  });
});

describe('buildSnapshotCashFlowChartData', () => {
  it('memakai data beku snapshot termasuk realisasi PO dan periode tutup', () => {
    const snapshot = {
      periodYear: 2026,
      periodMonth: 2,
      months: [
        {
          periodYear: 2026,
          periodMonth: 1,
          totalCashIn: '1000000.00',
          totalCashOut: '400000.00',
          cumulativeCashBalance: '600000.00',
          isCumulativeDeficit: false,
        },
        {
          periodYear: 2026,
          periodMonth: 2,
          totalCashIn: '500000.00',
          totalCashOut: '900000.00',
          cumulativeCashBalance: '200000.00',
          isCumulativeDeficit: false,
        },
      ],
      closedPeriods: [{ periodYear: 2026, periodMonth: 1 }],
      items: [
        {
          periods: [
            { periodYear: 2026, periodMonth: 1, amount: '400000.00', isPaid: true },
          ],
        },
      ],
    };

    const data = buildSnapshotCashFlowChartData(snapshot);

    expect(data).toHaveLength(2);
    expect(data[0]).toMatchObject({
      cashInPlan: 1_000_000,
      cashInRealized: 1_000_000,
      cashOutRealized: 400_000,
    });
    expect(data[1]).toMatchObject({
      cashInPlan: 500_000,
      cashInRealized: 0,
      cashOutRealized: 0,
      cumulativeBalance: 200_000,
    });
  });

  it('tetap menggambar snapshot lama tanpa field realisasi memakai nilai rencana', () => {
    const data = buildSnapshotCashFlowChartData({
      months: [
        {
          periodYear: 2026,
          periodMonth: 1,
          totalCashIn: '300000.00',
          totalCashOut: '100000.00',
          cumulativeCashBalance: '200000.00',
          isCumulativeDeficit: true,
        },
      ],
    });

    expect(data).toEqual([
      expect.objectContaining({
        cashInPlan: 300_000,
        cashInRealized: 0,
        cashOutPlan: 100_000,
        cumulativeBalance: 200_000,
        isDeficit: true,
      }),
    ]);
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
