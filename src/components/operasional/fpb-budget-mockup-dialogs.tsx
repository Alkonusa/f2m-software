'use client';

import { FilePlus2, Send, ShieldCheck, XCircle } from 'lucide-react';
import { useState } from 'react';

import { Alert, EmptyState } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { summarizeQtyByUom } from '@/core/engine/fpbBudget';
import { cn } from '@/lib/cn';
import { formatDateTimeWib, formatDecimal } from '@/lib/format';

import {
  MockApprovalChainBadges,
  MockFpbStatusBadge,
  MockPoolBadge,
  MockRoleBadge,
  MockStepStatusBadge,
} from './fpb-budget-mockup-badges';
import {
  currentApprovalStep,
  fpbOverLineCount,
  fpbQtyByUom,
  itemRemainingQtyRaw,
  MOCK_POOL_META,
  MOCK_ROLE_META,
  nonNegativeDecimal,
  type MockApprovalDecision,
  type MockBudgetItem,
  type MockFpb,
  type MockFpbSelection,
  type MockPool,
  type MockState,
} from './fpb-budget-mockup-store';

function volumeLabel(rows: ReadonlyArray<{ uom: string; qty: { toString(): string } }>): string {
  return rows.length === 0
    ? '—'
    : rows.map((row) => `${row.qty.toString()} ${row.uom}`).join(' · ');
}

export function CreateFpbDialog({
  open,
  pool,
  state,
  onClose,
  onSubmit,
}: {
  open: boolean;
  pool: MockPool;
  state: MockState;
  onClose: () => void;
  onSubmit: (selections: MockFpbSelection[], note: string) => void;
}) {
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const meta = MOCK_POOL_META[pool];
  const budget = state.budgets[pool];

  const rows = budget.items.map((item) => {
    const checked = Object.prototype.hasOwnProperty.call(selected, item.id);
    const qty = selected[item.id] ?? '';
    const qtyValue = nonNegativeDecimal(qty);
    const remaining = itemRemainingQtyRaw(state, pool, item.id);
    const over = qtyValue.minus(remaining);

    return { item, checked, qty, qtyValue, remaining, over };
  });

  const picked = rows.filter((row) => row.checked && row.qtyValue.gt(0));
  const overLines = picked.filter((row) => row.over.gt(0));
  const volume = summarizeQtyByUom(
    picked.map((row) => ({ uom: row.item.uom, qty: row.qty })),
  );

  function toggle(item: MockBudgetItem) {
    setSelected((prev) => {
      if (Object.prototype.hasOwnProperty.call(prev, item.id)) {
        const next = { ...prev };
        delete next[item.id];
        return next;
      }

      return { ...prev, [item.id]: '1' };
    });
  }

  function handleSubmit() {
    if (picked.length === 0) return;

    onSubmit(
      picked.map((row) => ({ budgetItemId: row.item.id, qty: row.qtyValue.toString() })),
      note,
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Buat FPB ${meta.label}`}
      description={
        <>
          Nomor memakai {pool === 'ADDENDUM' ? 'segmen KT' : 'format standar'} dan rantai approval{' '}
          {meta.approvalRoles.map((role) => MOCK_ROLE_META[role].label).join(' → ')}. Qty boleh
          melebihi sisa; kelebihan ditandai kuning.
        </>
      }
      size="xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={picked.length === 0}
            leadingIcon={<FilePlus2 aria-hidden className="size-4" />}
          >
            Ajukan FPB
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {budget.items.length === 0 ? (
          <EmptyState
            title="Belum ada material di pool ini"
            description="Tutup dialog, tambahkan material budget terlebih dahulu, lalu buat FPB."
          />
        ) : (
          <>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <caption className="sr-only">
                  Pilih material budget dan isi qty untuk FPB {meta.label}
                </caption>
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                    <th scope="col" className="px-2 py-2.5 font-semibold">Pilih</th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">Material</th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">UOM</th>
                    <th scope="col" className="px-2 py-2.5 text-right font-semibold">Sisa Qty</th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">Qty Diminta</th>
                    <th scope="col" className="px-2 py-2.5 text-right font-semibold">Kelebihan</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.item.id}
                      className={cn(
                        'border-b border-slate-100 align-top last:border-0',
                        !row.checked && 'bg-white',
                        row.checked && row.over.gt(0) && 'bg-amber-50',
                        row.checked && !row.over.gt(0) && 'bg-indigo-50/40',
                      )}
                    >
                      <td className="px-2 py-2.5">
                        <input
                          type="checkbox"
                          checked={row.checked}
                          onChange={() => toggle(row.item)}
                          aria-label={`Pilih ${row.item.materialName || 'material'}`}
                          className="size-4 accent-indigo-600"
                        />
                      </td>
                      <td className="px-2 py-2.5">
                        <p className="font-medium text-slate-900">
                          {row.item.materialName || '(tanpa nama)'}
                        </p>
                        {row.item.specification ? (
                          <p className="text-xs text-slate-600">{row.item.specification}</p>
                        ) : null}
                      </td>
                      <td className="px-2 py-2.5 text-slate-700">{row.item.uom || '—'}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        <span
                          className={cn(
                            'font-medium',
                            row.remaining.isNegative() ? 'text-rose-700' : 'text-slate-700',
                          )}
                        >
                          {formatDecimal(row.remaining.toString())}
                        </span>
                      </td>
                      <td className="px-2 py-2.5">
                        <Input
                          type="number"
                          min="0"
                          step="any"
                          value={row.qty}
                          disabled={!row.checked}
                          onChange={(event) =>
                            setSelected((prev) => ({
                              ...prev,
                              [row.item.id]: event.target.value,
                            }))
                          }
                          aria-label={`Qty ${row.item.materialName || 'material'}`}
                          className="h-9 w-28"
                        />
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        {row.checked && row.over.gt(0) ? (
                          <span className="font-semibold text-amber-700">
                            −{formatDecimal(row.over.toString())}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {overLines.length > 0 ? (
              <Alert tone="warning" title={`${overLines.length} baris melebihi sisa budget`}>
                FPB tetap bisa diajukan. Kelebihan qty akan terlihat oleh{' '}
                {MOCK_POOL_META[pool].approvalRoles
                  .map((role) => MOCK_ROLE_META[role].label)
                  .join(' dan ')}
                .
              </Alert>
            ) : null}

            <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Volume FPB
                </p>
                <p className="mt-1 font-semibold text-slate-900">{volumeLabel(volume)}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Baris dipilih
                </p>
                <p className="mt-1 text-lg font-semibold text-slate-900">{picked.length}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Baris melebihi
                </p>
                <p
                  className={cn(
                    'mt-1 text-lg font-semibold',
                    overLines.length > 0 ? 'text-amber-700' : 'text-slate-900',
                  )}
                >
                  {overLines.length}
                </p>
              </div>
            </div>

            <Field
              label="Catatan pengaju"
              hint="Konteks kebutuhan, nomor penawaran, atau alasan material berbeda dari estimasi."
            >
              <Textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Contoh: CCTV merek A penawaran supplier, spesifikasi setara budget."
              />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}

export function FpbDetailDialog({
  open,
  fpb,
  onClose,
  onDecide,
  onAnswerClarification,
}: {
  open: boolean;
  fpb: MockFpb;
  onClose: () => void;
  onDecide: (stepId: string, decision: MockApprovalDecision, note: string) => void;
  onAnswerClarification: (answer: string) => void;
}) {
  const [note, setNote] = useState('');
  const [answer, setAnswer] = useState('');
  const current = currentApprovalStep(fpb);
  const volume = fpbQtyByUom(fpb);
  const overLines = fpbOverLineCount(fpb);
  const isFinal = fpb.status === 'DISETUJUI' || fpb.status === 'DITOLAK';
  const currentIndex = current
    ? fpb.steps.findIndex((step) => step.id === current.id)
    : -1;

  function decide(decision: MockApprovalDecision) {
    if (!current) return;

    onDecide(current.id, decision, note);
    setNote('');
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`FPB ${fpb.number}`}
      description={`Dibuat ${formatDateTimeWib(fpb.createdAt)} • ${MOCK_POOL_META[fpb.pool].label}`}
      size="xl"
      footer={
        <Button variant="outline" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <MockPoolBadge pool={fpb.pool} />
          <MockFpbStatusBadge status={fpb.status} />
          <MockApprovalChainBadges roles={fpb.steps.map((step) => step.role)} />
        </div>

        <div className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Volume FPB
            </p>
            <p className="mt-1 font-semibold text-slate-900">{volumeLabel(volume)}</p>
          </div>
          <div
            className={cn(
              'rounded-lg border p-3',
              overLines > 0 ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white',
            )}
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Baris Kelebihan
            </p>
            <p
              className={cn(
                'mt-1 text-lg font-semibold',
                overLines > 0 ? 'text-amber-700' : 'text-slate-900',
              )}
            >
              {overLines}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Baris Material
            </p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{fpb.items.length}</p>
          </div>
        </div>

        {fpb.note ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Catatan pengaju
            </p>
            <p className="mt-1 whitespace-pre-line text-slate-800">{fpb.note}</p>
          </div>
        ) : null}

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[680px] border-collapse text-sm">
            <caption className="sr-only">Rincian material FPB {fpb.number}</caption>
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                <th scope="col" className="px-2 py-2.5 font-semibold">Material</th>
                <th scope="col" className="px-2 py-2.5 font-semibold">UOM</th>
                <th scope="col" className="px-2 py-2.5 text-right font-semibold">Qty</th>
                <th scope="col" className="px-2 py-2.5 text-right font-semibold">
                  Sisa Saat Dibuat
                </th>
                <th scope="col" className="px-2 py-2.5 text-right font-semibold">Kelebihan</th>
              </tr>
            </thead>
            <tbody>
              {fpb.items.map((item) => {
                const overQty = nonNegativeDecimal(item.overQty);

                return (
                  <tr
                    key={item.id}
                    className={cn(
                      'border-b border-slate-100 align-top last:border-0',
                      overQty.gt(0) ? 'bg-amber-50' : 'bg-white',
                    )}
                  >
                    <td className="px-2 py-2.5">
                      <p className="font-medium text-slate-900">
                        {item.materialName || '(tanpa nama)'}
                      </p>
                      {item.specification ? (
                        <p className="text-xs text-slate-600">{item.specification}</p>
                      ) : null}
                    </td>
                    <td className="px-2 py-2.5 text-slate-700">{item.uom || '—'}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      {formatDecimal(item.qty)}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-slate-700">
                      {formatDecimal(item.remainingQtyAtCreate)}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      {overQty.gt(0) ? (
                        <span className="font-semibold text-amber-700">
                          −{formatDecimal(overQty.toString())}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-slate-900">Riwayat Approval</h4>
          <p className="mt-0.5 text-xs text-slate-600">
            Simulasi: setiap tahap dapat diputuskan langsung dari dialog ini.
          </p>
          <ol className="mt-2 space-y-2">
            {fpb.steps.map((step, index) => {
              const isCurrent = current?.id === step.id;
              const isFuture =
                currentIndex >= 0 && index > currentIndex && step.status === 'MENUNGGU';

              return (
                <li
                  key={step.id}
                  className={cn(
                    'rounded-lg border px-3 py-2',
                    isCurrent ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 bg-white',
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="grid size-6 place-items-center rounded-full bg-slate-900 text-xs font-bold text-white">
                      {index + 1}
                    </span>
                    <MockRoleBadge role={step.role} />
                    <MockStepStatusBadge status={step.status} />
                    {isCurrent ? <Badge tone="indigo">Tahap saat ini</Badge> : null}
                    {isFuture ? (
                      <span className="text-xs text-slate-500">Menunggu giliran</span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {MOCK_ROLE_META[step.role].description}
                  </p>
                  {step.note ? (
                    <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-700">
                      {step.note}
                    </p>
                  ) : null}
                  {step.decidedAt ? (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Diputuskan {formatDateTimeWib(step.decidedAt)}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>

        {!isFinal && current ? (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <MockRoleBadge role={current.role} />
              <p className="text-sm font-semibold text-slate-900">
                Simulasi keputusan {MOCK_ROLE_META[current.role].label}
              </p>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {MOCK_ROLE_META[current.role].description}
            </p>

            {fpb.status === 'PERLU_KLARIFIKASI' ? (
              <div className="mt-3 space-y-2">
                <Alert tone="warning" title="Menunggu jawaban pengaju">
                  FPB kembali ke tahap ini setelah pengaju menjawab klarifikasi.
                </Alert>
                <Field label="Jawaban pengaju">
                  <Textarea
                    value={answer}
                    onChange={(event) => setAnswer(event.target.value)}
                    placeholder="Penjelasan material, referensi penawaran, atau koreksi qty."
                  />
                </Field>
                <Button
                  size="sm"
                  onClick={() => {
                    onAnswerClarification(answer);
                    setAnswer('');
                  }}
                  disabled={!answer.trim()}
                  leadingIcon={<Send aria-hidden className="size-4" />}
                >
                  Kirim Jawaban
                </Button>
              </div>
            ) : (
              <>
                <Field
                  label="Catatan keputusan"
                  hint="Wajib untuk Tolak atau Minta Klarifikasi."
                  className="mt-3"
                >
                  <Textarea
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Alasan persetujuan, temuan qty, atau pertanyaan klarifikasi."
                  />
                </Field>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    variant="success"
                    size="sm"
                    onClick={() => decide('APPROVE')}
                    leadingIcon={<ShieldCheck aria-hidden className="size-4" />}
                  >
                    Setujui
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => decide('CLARIFY')}
                    disabled={!note.trim()}
                    leadingIcon={<Send aria-hidden className="size-4" />}
                  >
                    Minta Klarifikasi
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => decide('REJECT')}
                    disabled={!note.trim()}
                    leadingIcon={<XCircle aria-hidden className="size-4" />}
                  >
                    Tolak
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : (
          <Alert
            tone={fpb.status === 'DISETUJUI' ? 'success' : 'danger'}
            title={fpb.status === 'DISETUJUI' ? 'FPB disetujui penuh' : 'FPB ditolak'}
          >
            {fpb.status === 'DISETUJUI'
              ? 'Seluruh tahap approval selesai. Nilai ini masuk komitmen pool.'
              : 'Dokumen berhenti di tahap yang menolak; tahap berikutnya dibatalkan.'}
          </Alert>
        )}
      </div>
    </Modal>
  );
}
