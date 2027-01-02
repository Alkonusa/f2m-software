// Komponen UI bersama halaman KBS (Kas Proyek Mingguan).
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale/id';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { STATUS_LABELS } from '@/core/engine/kbs/alur-kas';

export function Messages({ msg, error }: { msg?: string; error?: string }) {
  if (!error && !msg) return null;

  return (
    <div className="space-y-2">
      {error ? (
        <Alert tone="danger" title="Gagal">
          {error}
        </Alert>
      ) : null}
      {msg ? (
        <Alert tone="success" title="Berhasil">
          {msg}
        </Alert>
      ) : null}
    </div>
  );
}

const STATUS_TONE: Record<
  string,
  'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'violet' | 'indigo'
> = {
  DRAFT: 'neutral',
  MENUNGGU_KEUANGAN: 'warning',
  DITOLAK_KEUANGAN: 'danger',
  DIAJUKAN_QS: 'info',
  TIDAK_DISETUJUI_QS: 'danger',
  DISETUJUI_QS: 'violet',
  DISETUJUI_DIREKSI: 'success',
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge tone={STATUS_TONE[status] ?? 'neutral'} dot>
      {STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

export function DecisionBadge({ keputusan }: { keputusan: string | null }) {
  if (keputusan === 'DISETUJUI') {
    return (
      <Badge tone="success" dot>
        Disetujui
      </Badge>
    );
  }
  if (keputusan === 'DITOLAK') {
    return (
      <Badge tone="danger" dot>
        Ditolak
      </Badge>
    );
  }
  return (
    <Badge tone="neutral" dot>
      Belum Dicek
    </Badge>
  );
}

export function HistoryList({ items }: { items: { id: string; text: string; at: Date }[] }) {
  return (
    <Card>
      <CardHeader title="Riwayat" description="Jejak perubahan status pengajuan." />
      <CardBody>
        {items.length === 0 ? (
          <p className="text-sm text-slate-600">Belum ada riwayat.</p>
        ) : (
          <ol className="relative space-y-3 border-l border-slate-200 pl-4">
            {items.map((h) => (
              <li key={h.id} className="relative text-sm text-slate-700">
                <span
                  aria-hidden
                  className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-indigo-500 ring-2 ring-white"
                />
                <span className="block text-xs font-medium text-slate-500">
                  {formatTanggalKbs(h.at)}
                </span>
                <span>{h.text}</span>
              </li>
            ))}
          </ol>
        )}
      </CardBody>
    </Card>
  );
}

export function formatTanggalKbs(d: Date | string): string {
  return format(new Date(d), 'd MMM yyyy', { locale: localeId });
}
