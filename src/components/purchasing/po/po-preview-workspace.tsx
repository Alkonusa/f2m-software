'use client';

import { ClipboardList, Clock, FileWarning, Layers } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { KpiCard } from '@/components/ui/kpi-card';
import { useToast } from '@/components/ui/toast';
import { calculatePoSummary } from '@/core/engine/poTotals';
import { DUMMY_POS } from './dummy-data';
import { PODetailGrid } from './po-detail-grid';
import { POHeaderForm } from './po-header-form';
import { POListPanel } from './po-list-panel';
import { PoConfirmDialog, type PoConfirmRequest } from './po-confirm-dialog';
import {
  createEmptyLine,
  createEmptyPo,
  type PoPreviewHeader,
  type PoPreviewMode,
} from './po-types';

interface PendingConfirm extends PoConfirmRequest {
  action: () => void;
}

function clonePo(po: PoPreviewHeader): PoPreviewHeader {
  return { ...po, lines: po.lines.map((line) => ({ ...line })) };
}

export function PoPreviewWorkspace({ role }: { role: string }) {
  const { toast } = useToast();
  const readOnly = role === 'DIREKSI';

  const [pos, setPos] = useState<PoPreviewHeader[]>(DUMMY_POS);
  const [selectedId, setSelectedId] = useState<string | null>(DUMMY_POS[0]?.id ?? null);
  const [draft, setDraft] = useState<PoPreviewHeader | null>(DUMMY_POS[0] ?? null);
  const [mode, setMode] = useState<PoPreviewMode>('UPDATE');
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  const selectedPo = pos.find((po) => po.id === selectedId) ?? null;
  const isDirty =
    draft !== null &&
    (mode === 'CREATE' ||
      selectedPo === null ||
      JSON.stringify(draft) !== JSON.stringify(selectedPo));

  const summary = useMemo(
    () =>
      draft
        ? calculatePoSummary({
            lines: draft.lines,
            headerDiscounts: [
              { type: draft.disc1Type, value: draft.disc1 },
              { type: draft.disc2Type, value: draft.disc2 },
              { type: draft.disc3Type, value: draft.disc3 },
            ],
            taxMode: draft.taxMode,
            taxPercent: draft.taxPercent,
            budgetPool: draft.budgetPool,
          })
        : null,
    [draft],
  );

  const requestConfirm = (request: PoConfirmRequest, action: () => void) =>
    setPendingConfirm({ ...request, action });

  const runGuarded = (action: () => void) => {
    if (!isDirty) {
      action();
      return;
    }

    requestConfirm(
      {
        title: 'Perubahan belum disimpan',
        message:
          'Draft PO saat ini memiliki perubahan yang belum disimpan. Lanjutkan dan tinggalkan perubahan tersebut?',
        confirmLabel: 'Tinggalkan Perubahan',
        tone: 'danger',
      },
      action,
    );
  };

  const selectPo = (id: string) => {
    const po = pos.find((item) => item.id === id);
    if (!po) return;

    runGuarded(() => {
      setSelectedId(po.id);
      setDraft(clonePo(po));
      setMode('UPDATE');
    });
  };

  const createPo = () => {
    runGuarded(() => {
      setSelectedId(null);
      setDraft(createEmptyPo());
      setMode('CREATE');
    });
  };

  const updateHeader = (patch: Partial<PoPreviewHeader>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));

  const updateLine = (id: string, patch: Partial<PoPreviewHeader['lines'][number]>) =>
    setDraft((current) =>
      current
        ? {
            ...current,
            lines: current.lines.map((line) => (line.id === id ? { ...line, ...patch } : line)),
          }
        : current,
    );

  const deleteLine = (id: string) => {
    setDraft((current) =>
      current ? { ...current, lines: current.lines.filter((line) => line.id !== id) } : current,
    );
    toast('info', 'Baris detail dihapus dari draft.');
  };

  const addLine = () => {
    if (!draft) return;
    setDraft({ ...draft, lines: [...draft.lines, createEmptyLine(draft.lines.length)] });
  };

  const addFromFpb = () => {
    if (!draft) return;
    const line = {
      ...createEmptyLine(draft.lines.length),
      fpbNo: 'FPB-P/0001/CTR',
      budgetNo: 'I.A.1',
      description: 'Baris contoh dari FPB terpilih',
      material: 'Material FPB',
      qty: '1',
      unit: 'pcs',
      price: '50000',
      budgetPrice: '55000',
    };
    setDraft({ ...draft, lines: [...draft.lines, line] });
    toast('success', 'Baris contoh dari FPB ditambahkan ke detail PO.');
  };

  const save = () => {
    if (!draft) return;

    if (!draft.poNumber.trim()) {
      toast('warning', 'Nomor PO wajib diisi sebelum menyimpan.');
      return;
    }

    if (draft.lines.length === 0) {
      toast('warning', 'Minimal satu baris detail diperlukan sebelum menyimpan PO.');
      return;
    }

    const saved: PoPreviewHeader = {
      ...draft,
      lastUpdatedAt: new Date().toISOString(),
      lastUpdatedBy: 'Anda',
    };

    setPos((current) =>
      mode === 'CREATE'
        ? [saved, ...current]
        : current.map((po) => (po.id === saved.id ? saved : po)),
    );
    setDraft(saved);
    setSelectedId(saved.id);
    setMode('UPDATE');
    toast('success', `PO ${saved.poNumber} tersimpan pada prototipe (belum ke database).`);
  };

  const approve = () => {
    if (!draft) return;
    setDraft({ ...draft, status: 'DISETUJUI', revision: false });
    toast('success', 'PO disetujui pada prototipe.');
  };

  const submitRevision = () => {
    if (!draft) return;

    if (!draft.revisionReason.trim()) {
      toast('warning', 'Alasan revisi wajib diisi sebelum mengajukan revisi.');
      return;
    }

    setDraft({ ...draft, status: 'REVISI', revision: true });
    toast('info', 'PO diajukan untuk revisi pada prototipe.');
  };

  const cancel = () => {
    requestConfirm(
      {
        title: 'Batalkan perubahan',
        message:
          'Seluruh perubahan pada draft PO ini akan dibuang dan form dimuat ulang dari data terakhir.',
        confirmLabel: 'Batalkan Perubahan',
        tone: 'danger',
      },
      () => {
        if (selectedPo) {
          setDraft(clonePo(selectedPo));
          setMode('UPDATE');
        } else {
          const first = pos[0] ?? null;
          setSelectedId(first?.id ?? null);
          setDraft(first ? clonePo(first) : createEmptyPo());
          setMode(first ? 'UPDATE' : 'CREATE');
        }
        toast('info', 'Perubahan draft dibatalkan.');
      },
    );
  };

  const remove = () => {
    if (!draft) return;

    requestConfirm(
      {
        title: 'Hapus Purchase Order',
        message: `Hapus ${draft.poNumber || 'PO tanpa nomor'} beserta detailnya dari daftar prototipe? Tindakan ini tidak dapat dibatalkan.`,
        confirmLabel: 'Hapus PO',
        tone: 'danger',
      },
      () => {
        const remaining = pos.filter((po) => po.id !== draft.id);
        const next = remaining[0] ?? null;
        setPos(remaining);
        setSelectedId(next?.id ?? null);
        setDraft(next ? clonePo(next) : createEmptyPo());
        setMode(next ? 'UPDATE' : 'CREATE');
        toast('success', 'PO dihapus dari daftar prototipe.');
      },
    );
  };

  const unlock = () => {
    requestConfirm(
      {
        title: 'Buka kunci revisi PO',
        message:
          'Kunci revisi akan dibuka agar PO dapat diubah kembali. Aksi unlock semacam ini di sistem nyata wajib tercatat di Activity Log.',
        confirmLabel: 'Unlock PO',
        tone: 'primary',
      },
      () => {
        setDraft((current) =>
          current ? { ...current, revision: false, status: 'DIAJUKAN' } : current,
        );
        toast('success', 'Kunci revisi dibuka pada draft. Klik Save untuk menyimpan.');
      },
    );
  };

  const print = (po: PoPreviewHeader) => {
    toast('info', `Cetak ${po.poNumber || 'PO'} belum diimplementasikan pada prototipe ini.`);
  };

  const pendingApproval = pos.filter((po) => po.status === 'DIAJUKAN').length;
  const revisionCount = pos.filter((po) => po.revision).length;
  const totalLines = pos.reduce((total, po) => total + po.lines.length, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Purchasing • Purchase Order
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Prototipe workspace master-detail PO dengan data dummy. Belum terhubung ke database.
          </p>
        </div>
        <Badge tone="info">Data dummy • {role}</Badge>
      </div>

      <Alert tone="info" title="Prototipe UI (Opsi A)">
        Halaman ini memakai data dummy untuk memvalidasi tampilan, kalkulasi budget, dan alur aksi
        sebelum model data PO header diputuskan. Tidak ada data yang tersimpan ke database.
      </Alert>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Jumlah PO" value={pos.length} icon={<ClipboardList className="size-4" />} />
        <KpiCard
          label="Menunggu Persetujuan"
          value={pendingApproval}
          tone="warning"
          icon={<Clock className="size-4" />}
        />
        <KpiCard
          label="PO Revisi"
          value={revisionCount}
          tone="negative"
          icon={<FileWarning className="size-4" />}
        />
        <KpiCard
          label="Total Baris Detail"
          value={totalLines}
          tone="info"
          icon={<Layers className="size-4" />}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-4">
          <POListPanel
            pos={pos}
            selectedId={selectedId}
            onSelect={selectPo}
            onCreate={createPo}
            onPrint={print}
          />
        </div>

        <div className="min-w-0 space-y-4 xl:col-span-8">
          {draft && summary ? (
            <>
              <POHeaderForm
                draft={draft}
                mode={mode}
                readOnly={readOnly}
                summary={summary}
                onChange={updateHeader}
                onSave={save}
                onSubmitRevision={submitRevision}
                onApprove={approve}
                onCancel={cancel}
                onDelete={remove}
                onAddFromFpb={addFromFpb}
              />
              <PODetailGrid
                lines={draft.lines}
                summary={summary}
                readOnly={readOnly}
                onLineChange={updateLine}
                onDeleteLine={deleteLine}
                onAddLine={addLine}
                onUpdateDetail={() =>
                  toast('success', 'Detail PO diperbarui pada prototipe (belum ke database).')
                }
                onUnlock={unlock}
              />
            </>
          ) : null}
        </div>
      </div>

      <PoConfirmDialog
        request={pendingConfirm}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => {
          const action = pendingConfirm?.action;
          setPendingConfirm(null);
          action?.();
        }}
      />
    </div>
  );
}
