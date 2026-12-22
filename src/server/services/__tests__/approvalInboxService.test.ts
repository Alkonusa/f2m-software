import { describe, expect, it, vi } from 'vitest';

import type { DbClient } from '../../db';
import {
  countPendingBudgetFpbApprovals,
  createBudgetFpbApprovalNotifications,
} from '../approvalInboxService';

function fakeClient(overrides: Record<string, unknown> = {}): DbClient {
  return {
    user: { findMany: vi.fn().mockResolvedValue([{ id: 'direksi-1' }]) },
    projectMember: { findMany: vi.fn().mockResolvedValue([{ projectId: 'project-1' }]) },
    budgetFpbApproval: {
      findMany: vi.fn().mockResolvedValue([
        { budgetFpb: { kind: 'ADDENDUM' } },
        { budgetFpb: { kind: 'ADDENDUM' } },
      ]),
    },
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
          approverRole: 'QS',
          budgetFpb: expect.objectContaining({ projectId: { in: ['project-1'] } }),
        }),
      }),
    );
  });

  it('tidak menghitung approval untuk role yang bukan approver', async () => {
    const counts = await countPendingBudgetFpbApprovals('estimator-1', 'ESTIMATOR', {
      client: fakeClient(),
    });

    expect(counts).toEqual({ total: 0, addendum: 0, overbudget: 0 });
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
