import { Badge, RoleBadge } from '@/components/ui/badge';

import type { BudgetFpbKind } from '@prisma/client';
import type { MaterialRequestApprovalStatus, MaterialRequestStatus } from '@prisma/client';

export const BUDGET_FPB_KIND_META: Record<
  BudgetFpbKind,
  { label: string; shortLabel: string; segment: string; description: string }
> = {
  ADDENDUM: {
    label: 'FPB Addendum (Kerja Tambah)',
    shortLabel: 'Addendum',
    segment: 'KT',
    description:
      'Permintaan material untuk pekerjaan tambah (addendum). Approval QS lalu Direksi.',
  },
  OVERBUDGET: {
    label: 'FPB Overbudget',
    shortLabel: 'Overbudget',
    segment: 'OVER',
    description:
      'Permintaan material di luar kontrak. Approval PIC Proyek lalu Direksi.',
  },
};

const STATUS_META: Record<
  MaterialRequestStatus,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }
> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  DIAJUKAN: { label: 'Diajukan', tone: 'info' },
  PERLU_KLARIFIKASI: { label: 'Perlu Klarifikasi', tone: 'warning' },
  DISETUJUI: { label: 'Disetujui', tone: 'success' },
  DITOLAK: { label: 'Ditolak', tone: 'danger' },
  DIBATALKAN: { label: 'Dibatalkan', tone: 'neutral' },
};

const STEP_STATUS_META: Record<
  MaterialRequestApprovalStatus,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }
> = {
  MENUNGGU: { label: 'Menunggu', tone: 'info' },
  DISETUJUI: { label: 'Disetujui', tone: 'success' },
  DITOLAK: { label: 'Ditolak', tone: 'danger' },
  KLARIFIKASI: { label: 'Klarifikasi', tone: 'warning' },
  DIBATALKAN: { label: 'Dibatalkan', tone: 'neutral' },
};

export function BudgetFpbKindBadge({ kind }: { kind: BudgetFpbKind }) {
  const meta = BUDGET_FPB_KIND_META[kind];

  return (
    <Badge tone={kind === 'ADDENDUM' ? 'indigo' : 'violet'} dot>
      {meta.shortLabel} ({meta.segment})
    </Badge>
  );
}

export function BudgetFpbStatusBadge({ status }: { status: MaterialRequestStatus }) {
  const meta = STATUS_META[status];

  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function BudgetFpbStepStatusBadge({
  status,
}: {
  status: MaterialRequestApprovalStatus;
}) {
  const meta = STEP_STATUS_META[status];

  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function BudgetFpbRoleBadge({ role }: { role: string }) {
  return <RoleBadge role={role} />;
}
