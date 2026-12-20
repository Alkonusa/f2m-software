import { ArrowRight } from 'lucide-react';
import { Fragment } from 'react';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/cn';

import {
  MOCK_POOL_META,
  MOCK_ROLE_META,
  type MockApprovalRole,
  type MockApprovalStatus,
  type MockFpbStatus,
  type MockPool,
} from './fpb-budget-mockup-store';

type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'violet' | 'indigo';

const FPB_STATUS_LABEL: Record<MockFpbStatus, string> = {
  DIAJUKAN: 'Diajukan',
  PERLU_KLARIFIKASI: 'Perlu Klarifikasi',
  DISETUJUI: 'Disetujui',
  DITOLAK: 'Ditolak',
};

const FPB_STATUS_TONE: Record<MockFpbStatus, BadgeTone> = {
  DIAJUKAN: 'info',
  PERLU_KLARIFIKASI: 'warning',
  DISETUJUI: 'success',
  DITOLAK: 'danger',
};

const STEP_STATUS_LABEL: Record<MockApprovalStatus, string> = {
  MENUNGGU: 'Menunggu',
  DISETUJUI: 'Disetujui',
  DITOLAK: 'Ditolak',
  KLARIFIKASI: 'Klarifikasi',
  DIBATALKAN: 'Dibatalkan',
};

const STEP_STATUS_TONE: Record<MockApprovalStatus, BadgeTone> = {
  MENUNGGU: 'neutral',
  DISETUJUI: 'success',
  DITOLAK: 'danger',
  KLARIFIKASI: 'warning',
  DIBATALKAN: 'neutral',
};

const ROLE_TONE: Record<MockApprovalRole, BadgeTone> = {
  PIC_PROYEK: 'success',
  QS: 'info',
  DIREKSI: 'warning',
};

export function MockPoolBadge({ pool }: { pool: MockPool }) {
  return (
    <Badge tone={pool === 'ADDENDUM' ? 'violet' : 'warning'} dot>
      {MOCK_POOL_META[pool].label}
    </Badge>
  );
}

export function MockFpbStatusBadge({ status }: { status: MockFpbStatus }) {
  return (
    <Badge tone={FPB_STATUS_TONE[status]} dot>
      {FPB_STATUS_LABEL[status]}
    </Badge>
  );
}

export function MockStepStatusBadge({ status }: { status: MockApprovalStatus }) {
  return <Badge tone={STEP_STATUS_TONE[status]}>{STEP_STATUS_LABEL[status]}</Badge>;
}

export function MockRoleBadge({ role }: { role: MockApprovalRole }) {
  return <Badge tone={ROLE_TONE[role]}>{MOCK_ROLE_META[role].label}</Badge>;
}

/** Rantai approval ringkas, mis. QS → Direksi. */
export function MockApprovalChainBadges({
  roles,
  className,
}: {
  roles: readonly MockApprovalRole[];
  className?: string;
}) {
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-1', className)}>
      {roles.map((role, index) => (
        <Fragment key={role}>
          {index > 0 ? <ArrowRight aria-hidden className="size-3.5 text-slate-500" /> : null}
          <MockRoleBadge role={role} />
        </Fragment>
      ))}
    </span>
  );
}
