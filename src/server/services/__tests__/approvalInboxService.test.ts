import { describe, expect, it, vi } from 'vitest';

import type { DbClient } from '../../db';
import {
  countPendingApprovals,
  countPendingBudgetFpbApprovals,
  createBudgetFpbApprovalNotifications,
} from '../approvalInboxService';

type StepRow = {
  budgetFpbId?: string;
  materialRequestId?: string;
  approverRole: string;
  status: string;
  budgetFpb?: { kind: string };
};

function fakeClient(overrides: Record<string, unknown> = {}): DbClient {
  return {
    user: { findMany: vi.fn().mockResolvedValue([{ id: 'direksi-1' }]) },
    projectMember: { findMany: vi.fn().mockResolvedValue([{ projectId: 'project-1' }]) },
    budgetFpbApproval: {
      findMany: vi.fn().mockResolvedValue([
        { budgetFpbId: 'fpb-1', approverRole: 'QS', status: 'MENUNGGU', budgetFpb: { kind: 'ADDENDUM' } },
        { budgetFpbId: 'fpb-1', approverRole: 'DIREKSI', status: 'MENUNGGU', budgetFpb: { kind: 'ADDENDUM' } },
        { budgetFpbId: 'fpb-2', approverRole: 'QS', status: 'MENUNGGU', budgetFpb: { kind: 'ADDENDUM' } },
      ] satisfies StepRow[]),
    },
    materialRequestApproval: {
      findMany: vi.fn().mockResolvedValue([
        { materialRequestId: 'mr-1', approverRole: 'DIREKSI', status: 'MENUNGGU' },
      ] satisfies StepRow[]),
    },
    purchaseOrder: { count: vi.fn().mockResolvedValue(3) },
    estimationBudgetApproval: { count: vi.fn().mockResolvedValue(2) },
    budgetFpb: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'fpb-1',
        requestNumber: '0001/FPB-P/KT/F2M-001/ATI-SBY/12-26',
        kind: 'ADDENDUM',
        projectId: 'project-1',
        project: { code: 'F2M-001', name: 'Proyek Uji' },
      }),
    },
    notification: {
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    ...overrides,
  } as unknown as DbClient;
}

describe('approvalInboxService', () => {
  it('menghitung approval Addendum yang menunggu untuk QS pada proyek keanggotaannya', async () => {
    const client = fakeClient();
    const counts = await countPendingBudgetFpbApprovals('qs-1', 'QS', { client });

    expect(counts).toEqual({ total: 2, addendum: 2, overbudget: 0 });
    expect(client.budgetFpbApproval.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          budgetFpb: expect.objectContaining({
            status: 'DIAJUKAN',
            projectId: { in: ['project-1'] },
          }),
        }),
      }),
    );
  });

  it('tidak menghitung tahap Direksi sebelum QS memutuskan tahap aktifnya', async () => {
    const counts = await countPendingBudgetFpbApprovals('direksi-1', 'DIREKSI', {
      client: fakeClient(),
    });

    expect(counts).toEqual({ total: 0, addendum: 0, overbudget: 0 });
  });

  it('menghitung tahap Direksi hanya setelah QS menyetujui tahap sebelumnya', async () => {
    const client = fakeClient({
      budgetFpbApproval: {
        findMany: vi.fn().mockResolvedValue([
          { budgetFpbId: 'fpb-1', approverRole: 'QS', status: 'DISETUJUI', budgetFpb: { kind: 'ADDENDUM' } },
          { budgetFpbId: 'fpb-1', approverRole: 'DIREKSI', status: 'MENUNGGU', budgetFpb: { kind: 'ADDENDUM' } },
        ] satisfies StepRow[]),
      },
    });
    const counts = await countPendingBudgetFpbApprovals('direksi-1', 'DIREKSI', { client });

    expect(counts).toEqual({ total: 1, addendum: 1, overbudget: 0 });
  });

  it('tidak menghitung approval untuk role yang bukan approver', async () => {
    const counts = await countPendingBudgetFpbApprovals('estimator-1', 'ESTIMATOR', {
      client: fakeClient(),
    });

    expect(counts).toEqual({ total: 0, addendum: 0, overbudget: 0 });
  });

  it('countPendingApprovals menggabungkan FPB reguler, Addendum/Overbudget, dan PO untuk Direksi', async () => {
    const client = fakeClient({
      budgetFpbApproval: {
        findMany: vi.fn().mockResolvedValue([
          { budgetFpbId: 'fpb-1', approverRole: 'QS', status: 'DISETUJUI', budgetFpb: { kind: 'ADDENDUM' } },
          { budgetFpbId: 'fpb-1', approverRole: 'DIREKSI', status: 'MENUNGGU', budgetFpb: { kind: 'ADDENDUM' } },
        ] satisfies StepRow[]),
      },
    });
    const counts = await countPendingApprovals('direksi-1', 'DIREKSI', { client });

    expect(counts).toEqual({ total: 7, fpb: 1, addendum: 1, overbudget: 0, purchaseOrder: 3, estimationBudget: 2 });
    expect(client.purchaseOrder.count).toHaveBeenCalledWith({
      where: { status: 'DIAJUKAN' },
    });
    expect(client.estimationBudgetApproval.count).toHaveBeenCalledWith({
      where: { status: 'DIAJUKAN' },
    });
  });

  it('countPendingApprovals tidak menghitung PO untuk QS/PIC dan FPB reguler dibatasi proyek', async () => {
    const client = fakeClient({
      materialRequestApproval: {
        findMany: vi.fn().mockResolvedValue([
          { materialRequestId: 'mr-1', approverRole: 'QS', status: 'MENUNGGU' },
          { materialRequestId: 'mr-1', approverRole: 'DIREKSI', status: 'MENUNGGU' },
          { materialRequestId: 'mr-2', approverRole: 'PIC_PROYEK', status: 'KLARIFIKASI' },
          { materialRequestId: 'mr-2', approverRole: 'DIREKSI', status: 'MENUNGGU' },
        ] satisfies StepRow[]),
      },
    });
    const counts = await countPendingApprovals('qs-1', 'QS', { client });

    expect(counts).toEqual({ total: 3, fpb: 1, addendum: 2, overbudget: 0, purchaseOrder: 0, estimationBudget: 0 });
    expect(client.purchaseOrder.count).not.toHaveBeenCalled();
    expect(client.estimationBudgetApproval.count).not.toHaveBeenCalled();
  });

  it('membuat notifikasi untuk seluruh Direksi aktif saat tahap Direksi aktif', async () => {
    const client = fakeClient();
    const created = await createBudgetFpbApprovalNotifications(client, 'fpb-1', {
      step: 2,
      approverRole: 'DIREKSI',
    });

    expect(created).toBe(1);
    expect(client.notification.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            userId: 'direksi-1',
            budgetFpbId: 'fpb-1',
            approvalStep: 2,
          }),
        ],
        skipDuplicates: true,
      }),
    );
  });
});
