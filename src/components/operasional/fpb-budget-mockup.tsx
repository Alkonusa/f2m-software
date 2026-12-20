'use client';

import {
  ClipboardList,
  FilePlus2,
  Plus,
  RotateCcw,
  Trash2,
  TriangleAlert,
  Wallet,
} from 'lucide-react';
import { useSyncExternalStore, useState, type FormEvent } from 'react';

import { Alert, EmptyState } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { KpiCard } from '@/components/ui/kpi-card';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { summarizeQtyByUom } from '@/core/engine/fpbBudget';
import { cn } from '@/lib/cn';
import { formatDateTimeWib, formatDecimal } from '@/lib/format';

import {
  MockApprovalChainBadges,
  MockFpbStatusBadge,
  MockPoolBadge,
  MockRoleBadge,
} from './fpb-budget-mockup-badges';
import { CreateFpbDialog, FpbDetailDialog } from './fpb-budget-mockup-dialogs';
import {
  answerMockClarification,
  createEmptyMockState,
  createMockFpb,
  createMockId,
  currentApprovalStep,
  decideMockStep,
  fpbOverLineCount,
  fpbQtyByUomLabel,
  getMockServerSnapshot,
  getMockStateSnapshot,
  itemRemainingQtyRaw,
  MOCK_POOL_META,
  MOCK_POOLS,
  nonNegativeDecimal,
  poolPosition,
  setMockState,
  subscribeMockState,
  type MockApprovalDecision,
  type MockBudgetItem,
  type MockBudgetPool,
  type MockFpbSelection,
  type MockPool,
} from './fpb-budget-mockup-store';

type MockDialog =
  | { kind: 'create'; pool: MockPool }
  | { kind: 'detail'; fpbId: string }
  | { kind: 'reset' }
  | null;

export function FpbBudgetMockup() {
  const { toast } = useToast();
  const state = useSyncExternalStore(
    subscribeMockState,
    getMockStateSnapshot,
    getMockServerSnapshot,
  );
  const setState = setMockState;
  const [activePool, setActivePool] = useState<MockPool>('ADDENDUM');
  const [dialog, setDialog] = useState<MockDialog>(null);
  const [newMaterialName, setNewMaterialName] = useState('');
  const [newMaterialUom, setNewMaterialUom] = useState('');

  const activeMeta = MOCK_POOL_META[activePool];
  const activeBudget = state.budgets[activePool];
  const position = poolPosition(state, activePool);
  const budgetVolume = summarizeQtyByUom(
    activeBudget.items.map((item) => ({ uom: item.uom, qty: item.qty })),
  );
  const poolFpbs = state.fpbs
    .filter((fpb) => fpb.pool === activePool)
    .sort((a, b) => b.sequence - a.sequence);

  const createPool = dialog?.kind === 'create' ? dialog.pool : null;
  const detailFpb =
    dialog?.kind === 'detail'
      ? (state.fpbs.find((fpb) => fpb.id === dialog.fpbId) ?? null)
      : null;

  function updatePoolHeader(pool: MockPool, patch: Partial<MockBudgetPool>) {
    setState((prev) => ({
      ...prev,
      budgets: { ...prev.budgets, [pool]: { ...prev.budgets[pool], ...patch } },
    }));
  }

  function addMaterial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const name = newMaterialName.trim();
    const uom = newMaterialUom.trim();

    if (!name || !uom) return;

    setState((prev) => ({
      ...prev,
      materials: [...prev.materials, { id: createMockId('material'), name, uom }],
    }));
    setNewMaterialName('');
    setNewMaterialUom('');
    toast('success', `Material "${name}" ditambahkan ke katalog mock.`);
  }

  function removeMaterial(materialId: string) {
    setState((prev) => ({
      ...prev,
      materials: prev.materials.filter((material) => material.id !== materialId),
    }));
    toast('info', 'Material dihapus dari katalog. Baris budget lama tetap menyimpan snapshot.');
  }

  function addBudgetItem(pool: MockPool) {
    setState((prev) => ({
      ...prev,
      budgets: {
        ...prev.budgets,
        [pool]: {
          ...prev.budgets[pool],
          items: [
            ...prev.budgets[pool].items,
            {
              id: createMockId('budget-item'),
              materialId: null,
              materialName: '',
              specification: '',
              uom: '',
              qty: '',
            },
          ],
        },
      },
    }));
  }

  function updateBudgetItem(pool: MockPool, itemId: string, patch: Partial<MockBudgetItem>) {
    setState((prev) => ({
      ...prev,
      budgets: {
        ...prev.budgets,
        [pool]: {
          ...prev.budgets[pool],
          items: prev.budgets[pool].items.map((item) =>
            item.id === itemId ? { ...item, ...patch } : item,
          ),
        },
      },
    }));
  }

  function removeBudgetItem(pool: MockPool, itemId: string) {
    const referenced = state.fpbs.some((fpb) =>
      fpb.items.some((item) => item.budgetItemId === itemId),
    );

    setState((prev) => ({
      ...prev,
      budgets: {
        ...prev.budgets,
        [pool]: {
          ...prev.budgets[pool],
          items: prev.budgets[pool].items.filter((item) => item.id !== itemId),
        },
      },
    }));

    toast(
      'info',
      referenced
        ? 'Material dihapus dari budget. FPB lama tetap menyimpan snapshot material dan qty.'
        : 'Material dihapus dari budget.',
    );
  }

  function handleCreate(pool: MockPool, selections: MockFpbSelection[], note: string) {
    const fpb = createMockFpb(state, pool, selections, note);

    if (!fpb) {
      toast('danger', 'Pilih minimal satu material dengan qty lebih dari 0.');
      return;
    }

    setState((prev) => ({
      ...prev,
      fpbs: [fpb, ...prev.fpbs],
      counter: Math.max(prev.counter, fpb.sequence),
    }));
    setDialog(null);
    toast('success', `FPB ${fpb.number} dibuat dan masuk antrean approval.`);
  }

  function handleDecide(
    fpbId: string,
    stepId: string,
    decision: MockApprovalDecision,
    note: string,
  ) {
    setState((prev) => decideMockStep(prev, fpbId, stepId, decision, note));

    if (decision === 'APPROVE') {
      toast('success', 'Tahap approval disetujui.');
    } else if (decision === 'REJECT') {
      toast('danger', 'FPB ditolak pada tahap ini.');
    } else {
      toast('warning', 'Klarifikasi dikirim ke pengaju.');
    }
  }

  function handleAnswer(fpbId: string, answer: string) {
    setState((prev) => answerMockClarification(prev, fpbId, answer));
    toast('info', 'Jawaban disimpan; FPB kembali berstatus Diajukan.');
  }

  function handleReset() {
    setState(createEmptyMockState());
    setDialog(null);
    toast('info', 'Mockup direset. Data localStorage ditimpa dengan state kosong.');
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">
            Prototipe UI • Operasional
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Mockup FPB, Budget Pool &amp; Approval
          </h1>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">
            Validasi alur sebelum schema database: budget Addendum (KT) dan Overbudget dipisah,
            FPB mengikuti pool-nya, dan approval berakhir di Direksi. Data tersimpan di
            localStorage browser ini.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone="warning" dot>
              Prototipe
            </Badge>
            <Badge tone="neutral">localStorage</Badge>
            <Badge tone="info">Tanpa API / database</Badge>
          </div>
        </div>
        <Button
          variant="outline"
          onClick={() => setDialog({ kind: 'reset' })}
          leadingIcon={<RotateCcw aria-hidden className="size-4" />}
        >
          Reset Mockup
        </Button>
      </header>

      <Alert tone="info" title="Aturan approval yang disimulasikan">
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          <li>Addendum (KT): QS → Direksi.</li>
          <li>Overbudget: PIC Proyek → Direksi.</li>
          <li>PIC/QS hanya memverifikasi; Direksi tetap keputusan akhir.</li>
        </ul>
      </Alert>

      <Card>
        <CardBody className="flex flex-wrap items-end gap-4">
          <Field
            label="Kode proyek (mock)"
            hint="Dipakai pada segmen nomor FPB. Nomor yang sudah dibuat tidak berubah."
            className="w-full sm:w-64"
          >
            <Input
              value={state.projectCode}
              onChange={(event) =>
                setState((prev) => ({ ...prev, projectCode: event.target.value }))
              }
              placeholder="MTM"
            />
          </Field>
          <div className="flex-1 text-xs leading-relaxed text-slate-600">
            <p className="font-semibold text-slate-800">Auto-save localStorage</p>
            <p>
              Setiap perubahan langsung disimpan di browser ini. Gunakan Reset Mockup untuk
              menguji skenario dari nol.
            </p>
          </div>
        </CardBody>
      </Card>

      <div role="tablist" aria-label="Budget pool" className="grid gap-2 sm:grid-cols-2">
        {MOCK_POOLS.map((pool) => {
          const meta = MOCK_POOL_META[pool];
          const isActive = activePool === pool;
          const poolPositionValue = poolPosition(state, pool);

          return (
            <button
              key={pool}
              type="button"
              role="tab"
              id={`pool-tab-${pool}`}
              aria-selected={isActive}
              aria-controls={`pool-panel-${pool}`}
              onClick={() => setActivePool(pool)}
              className={cn(
                'rounded-xl border px-4 py-3 text-left transition',
                isActive
                  ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50',
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <MockPoolBadge pool={pool} />
                <span className="text-xs font-semibold text-slate-600">
                  {state.budgets[pool].code}
                </span>
              </div>
              <p className="mt-1 text-lg font-semibold text-slate-900">
                {poolPositionValue.materialCount} material
              </p>
              <p
                className={cn(
                  'text-xs font-medium',
                  poolPositionValue.negativeItemCount > 0
                    ? 'text-rose-700'
                    : 'text-slate-600',
                )}
              >
                {poolPositionValue.approvedCount + poolPositionValue.pendingCount} FPB aktif •{' '}
                {poolPositionValue.overLineCount} baris over
                {poolPositionValue.negativeItemCount > 0
                  ? ` • ${poolPositionValue.negativeItemCount} item minus`
                  : ''}
              </p>
              <p className="mt-1 text-xs text-slate-500">{meta.description}</p>
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`pool-panel-${activePool}`}
        aria-labelledby={`pool-tab-${activePool}`}
        className="space-y-4"
      >
        <Alert tone="info" title={`Approval ${activeMeta.label}`}>
          <div className="flex flex-wrap items-center gap-2">
            <MockApprovalChainBadges roles={activeMeta.approvalRoles} />
            <span>Semua keputusan berakhir di Direksi.</span>
          </div>
        </Alert>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Baris Material"
            value={position.materialCount}
            hint={`${activeBudget.code} • volume per UOM`}
            tone="info"
            icon={<Wallet className="size-4" />}
          />
          <KpiCard
            label="FPB Disetujui"
            value={position.approvedCount}
            hint="Komitmen final"
            tone="positive"
            icon={<ClipboardList className="size-4" />}
          />
          <KpiCard
            label="FPB Menunggu"
            value={position.pendingCount}
            hint="Diajukan + klarifikasi"
            tone="warning"
            icon={<TriangleAlert className="size-4" />}
          />
          <KpiCard
            label="Baris Over"
            value={position.overLineCount}
            hint={`${position.negativeItemCount} item minus`}
            tone={position.negativeItemCount > 0 ? 'negative' : 'warning'}
            icon={<TriangleAlert className="size-4" />}
          />
        </div>

        <Card>
          <CardHeader
            title="Master Material (mock)"
            description="Katalog lokal untuk memilih material di budget. Tambah nama + UOM, lalu pilih dari dropdown tabel budget."
          />
          <CardBody className="space-y-3">
            <form onSubmit={addMaterial} className="flex flex-wrap items-end gap-2">
              <Field label="Nama material" className="min-w-[220px] flex-1">
                <Input
                  value={newMaterialName}
                  onChange={(event) => setNewMaterialName(event.target.value)}
                  placeholder="Contoh: Semen Portland 50 kg"
                  maxLength={160}
                />
              </Field>
              <Field label="UOM" className="w-28">
                <Input
                  value={newMaterialUom}
                  onChange={(event) => setNewMaterialUom(event.target.value)}
                  placeholder="sak"
                  maxLength={16}
                />
              </Field>
              <Button
                type="submit"
                disabled={!newMaterialName.trim() || !newMaterialUom.trim()}
                leadingIcon={<Plus aria-hidden className="size-4" />}
              >
                Tambah
              </Button>
            </form>

            {state.materials.length === 0 ? (
              <p className="text-sm text-slate-600">
                Belum ada material. Tambahkan minimal satu sebelum mengisi budget.
              </p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {state.materials.map((material) => (
                  <li
                    key={material.id}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm"
                  >
                    <span className="font-medium text-slate-800">{material.name}</span>
                    <span className="text-xs text-slate-500">{material.uom}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="px-1 text-rose-700"
                      onClick={() => removeMaterial(material.id)}
                      aria-label={`Hapus material ${material.name}`}
                    >
                      <Trash2 aria-hidden className="size-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={`Budget ${activeMeta.label}`}
            description="Edit langsung di tabel. Material dipilih dari katalog mock; UOM mengikuti katalog."
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={() => addBudgetItem(activePool)}
                leadingIcon={<Plus aria-hidden className="size-4" />}
              >
                Tambah Material
              </Button>
            }
          />
          <CardBody className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Kode budget">
                <Input
                  value={activeBudget.code}
                  onChange={(event) =>
                    updatePoolHeader(activePool, { code: event.target.value })
                  }
                  placeholder="KT-01"
                />
              </Field>
              <Field label="Referensi addendum / VO / memo">
                <Input
                  value={activeBudget.sourceReference}
                  onChange={(event) =>
                    updatePoolHeader(activePool, { sourceReference: event.target.value })
                  }
                  placeholder="Nomor dokumen sumber"
                />
              </Field>
            </div>

            {activeBudget.items.length === 0 ? (
              <EmptyState
                title="Budget masih kosong"
                description="Tambahkan material, qty, dan spesifikasi. Material diambil dari katalog Master Material (mock)."
                action={
                  <Button
                    size="sm"
                    onClick={() => addBudgetItem(activePool)}
                    leadingIcon={<Plus aria-hidden className="size-4" />}
                  >
                    Tambah Material
                  </Button>
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse text-sm">
                  <caption className="sr-only">
                    Budget {activeMeta.label} beserta material, spesifikasi, UOM, qty, dan sisa qty
                  </caption>
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                      <th scope="col" className="px-2 py-2.5 font-semibold">Material</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Spesifikasi</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">UOM</th>
                      <th scope="col" className="px-2 py-2.5 text-right font-semibold">Qty</th>
                      <th scope="col" className="px-2 py-2.5 text-right font-semibold">
                        Sisa Qty
                      </th>
                      <th scope="col" className="px-2 py-2.5 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeBudget.items.map((item) => {
                      const rawRemaining = itemRemainingQtyRaw(state, activePool, item.id);
                      const hasQty = nonNegativeDecimal(item.qty).gt(0);

                      return (
                        <tr
                          key={item.id}
                          className="border-b border-slate-100 align-top last:border-0"
                        >
                          <td className="px-2 py-2.5">
                            <Select
                              value={item.materialId ?? ''}
                              onChange={(event) => {
                                const material = state.materials.find(
                                  (row) => row.id === event.target.value,
                                );

                                updateBudgetItem(activePool, item.id, {
                                  materialId: material?.id ?? null,
                                  materialName: material?.name ?? '',
                                  uom: material?.uom ?? '',
                                });
                              }}
                              aria-label="Material"
                              className="h-9 min-w-[200px]"
                            >
                              <option value="">— pilih material —</option>
                              {state.materials.map((material) => (
                                <option key={material.id} value={material.id}>
                                  {material.name} ({material.uom})
                                </option>
                              ))}
                              {item.materialId &&
                              !state.materials.some(
                                (material) => material.id === item.materialId,
                              ) ? (
                                <option value={item.materialId}>
                                  {item.materialName} (tidak ada di katalog)
                                </option>
                              ) : null}
                            </Select>
                          </td>
                          <td className="px-2 py-2.5">
                            <Input
                              value={item.specification}
                              onChange={(event) =>
                                updateBudgetItem(activePool, item.id, {
                                  specification: event.target.value,
                                })
                              }
                              aria-label="Spesifikasi material"
                              placeholder="Spesifikasi"
                              className="h-9 min-w-[160px]"
                            />
                          </td>
                          <td className="px-2 py-2.5 text-slate-700">{item.uom || '—'}</td>
                          <td className="px-2 py-2.5">
                            <Input
                              type="number"
                              min="0"
                              step="any"
                              value={item.qty}
                              onChange={(event) =>
                                updateBudgetItem(activePool, item.id, {
                                  qty: event.target.value,
                                })
                              }
                              aria-label="Qty budget"
                              placeholder="0"
                              className="h-9 w-28 text-right"
                            />
                          </td>
                          <td
                            className={cn(
                              'px-2 py-2.5 text-right tabular-nums',
                              rawRemaining.isNegative()
                                ? 'font-semibold text-rose-700'
                                : 'text-slate-700',
                            )}
                          >
                            {hasQty
                              ? [formatDecimal(rawRemaining.toString()), item.uom]
                                  .filter(Boolean)
                                  .join(' ')
                              : '—'}
                          </td>
                          <td className="px-2 py-2.5 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="px-2"
                              onClick={() => removeBudgetItem(activePool, item.id)}
                              aria-label={`Hapus ${item.materialName || 'material'}`}
                            >
                              <Trash2 aria-hidden className="size-4" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span className="font-medium text-slate-700">
                Volume Budget {activeMeta.shortLabel}
              </span>
              <span className="font-semibold tabular-nums text-slate-900">
                {budgetVolume.length === 0
                  ? '—'
                  : budgetVolume
                      .map((row) => `${row.qty.toString()} ${row.uom}`)
                      .join(' · ')}
              </span>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={`FPB ${activeMeta.label}`}
            description="Kelebihan qty ditandai kuning dan tetap ditampilkan minus. Nomor FPB terkunci saat dibuat."
            action={
              <Button
                size="sm"
                onClick={() => setDialog({ kind: 'create', pool: activePool })}
                disabled={activeBudget.items.length === 0}
                leadingIcon={<FilePlus2 aria-hidden className="size-4" />}
              >
                Buat FPB
              </Button>
            }
          />
          <CardBody>
            {poolFpbs.length === 0 ? (
              <EmptyState
                title="Belum ada FPB"
                description={
                  activeBudget.items.length === 0
                    ? 'Tambahkan material budget terlebih dahulu.'
                    : 'Buat FPB pertama dari tombol Buat FPB.'
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] border-collapse text-sm">
                  <caption className="sr-only">
                    Daftar FPB {activeMeta.label} beserta volume, kelebihan, status, dan tahap
                    approval
                  </caption>
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                      <th scope="col" className="px-2 py-2.5 font-semibold">Nomor FPB</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Tanggal</th>
                      <th scope="col" className="px-2 py-2.5 text-right font-semibold">Item</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Volume</th>
                      <th scope="col" className="px-2 py-2.5 text-right font-semibold">
                        Kelebihan
                      </th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Status</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Tahap Approval</th>
                      <th scope="col" className="px-2 py-2.5 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {poolFpbs.map((fpb) => {
                      const current = currentApprovalStep(fpb);
                      const overLines = fpbOverLineCount(fpb);

                      return (
                        <tr
                          key={fpb.id}
                          className="border-b border-slate-100 odd:bg-white even:bg-slate-50/60 last:border-0"
                        >
                          <td className="px-2 py-2.5">
                            <p className="font-mono text-xs font-semibold text-slate-900">
                              {fpb.number}
                            </p>
                            <p
                              className="line-clamp-1 text-xs text-slate-600"
                              title={fpb.note || undefined}
                            >
                              {fpb.note || 'Tanpa catatan'}
                            </p>
                          </td>
                          <td className="px-2 py-2.5 text-xs text-slate-600">
                            {formatDateTimeWib(fpb.createdAt)}
                          </td>
                          <td className="px-2 py-2.5 text-right tabular-nums text-slate-700">
                            {fpb.items.length}
                          </td>
                          <td className="px-2 py-2.5 text-slate-700">
                            {fpbQtyByUomLabel(fpb)}
                          </td>
                          <td className="px-2 py-2.5 text-right tabular-nums">
                            {overLines > 0 ? (
                              <Badge tone="warning">{overLines} baris</Badge>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-2 py-2.5">
                            <MockFpbStatusBadge status={fpb.status} />
                          </td>
                          <td className="px-2 py-2.5">
                            {current ? (
                              <div className="flex flex-wrap items-center gap-1">
                                <MockRoleBadge role={current.role} />
                                <span className="text-xs text-slate-600">menunggu</span>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-600">
                                {fpb.status === 'DITOLAK' ? 'Ditolak' : 'Selesai'}
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-2.5 text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setDialog({ kind: 'detail', fpbId: fpb.id })}
                            >
                              Lihat
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Catatan prototipe"
            description="Aturan yang sedang diuji di layar ini."
          />
          <CardBody>
            <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-700">
              <li>
                Budget Addendum (KT) dan Overbudget dipisah; KT tidak disubsidi silang dengan
                pool lain.
              </li>
              <li>
                Kuning berarti qty melebihi sisa; nilai minus tetap ditampilkan minus.
              </li>
              <li>
                Material dipilih dari katalog Master Material (mock); UOM mengikuti katalog.
              </li>
              <li>Approval: KT → QS → Direksi; Overbudget → PIC Proyek → Direksi.</li>
              <li>Nomor FPB dibuat sekali dan tidak berubah saat kode proyek diedit.</li>
            </ul>
          </CardBody>
        </Card>
      </div>

      {createPool ? (
        <CreateFpbDialog
          open
          pool={createPool}
          state={state}
          onClose={() => setDialog(null)}
          onSubmit={(selections, note) => handleCreate(createPool, selections, note)}
        />
      ) : null}

      {detailFpb ? (
        <FpbDetailDialog
          key={detailFpb.id}
          open
          fpb={detailFpb}
          onClose={() => setDialog(null)}
          onDecide={(stepId, decision, note) =>
            handleDecide(detailFpb.id, stepId, decision, note)
          }
          onAnswerClarification={(answer) => handleAnswer(detailFpb.id, answer)}
        />
      ) : null}

      <Modal
        open={dialog?.kind === 'reset'}
        onClose={() => setDialog(null)}
        title="Reset mockup?"
        description="Seluruh budget dan FPB di localStorage browser ini akan dihapus."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Batal
            </Button>
            <Button variant="danger" onClick={handleReset}>
              Reset Data
            </Button>
          </>
        }
      >
        <Alert tone="warning" title="Tindakan ini tidak bisa dibatalkan">
          Data hanya ada di browser ini, jadi reset juga menghapus skenario yang sudah disusun
          untuk presentasi.
        </Alert>
      </Modal>
    </div>
  );
}
