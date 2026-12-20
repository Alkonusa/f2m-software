import { Badge } from '@/components/ui/badge';
import {
  MATERIAL_REQUEST_POOL_LABELS,
  MATERIAL_REQUEST_POOL_TONES,
  MATERIAL_REQUEST_STATUS_LABELS,
  MATERIAL_REQUEST_STATUS_TONES,
  MATERIAL_REQUEST_TYPE_CODES,
  MATERIAL_REQUEST_TYPE_LABELS,
  MATERIAL_REQUEST_TYPE_TONES,
} from '@/lib/operasional';

export function MaterialRequestStatusBadge({ status }: { status: string }) {
  return (
    <Badge tone={MATERIAL_REQUEST_STATUS_TONES[status] ?? 'neutral'} dot>
      {MATERIAL_REQUEST_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

export function MaterialRequestPoolBadge({ pool }: { pool: string | null }) {
  if (!pool) return null;

  return (
    <Badge tone={MATERIAL_REQUEST_POOL_TONES[pool] ?? 'neutral'}>
      {MATERIAL_REQUEST_POOL_LABELS[pool] ?? pool}
    </Badge>
  );
}

export function MaterialRequestTypeBadge({ type }: { type: string }) {
  const code = MATERIAL_REQUEST_TYPE_CODES[type];

  return (
    <Badge tone={MATERIAL_REQUEST_TYPE_TONES[type] ?? 'neutral'}>
      {code ? `${code} · ` : ''}
      {MATERIAL_REQUEST_TYPE_LABELS[type] ?? type}
    </Badge>
  );
}
