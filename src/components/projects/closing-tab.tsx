"use client";

import { useRouter } from "next/navigation";
import { Eye, Save, Unlock } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";

import { Alert, EmptyState } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { apiRequest, errorMessage } from "@/lib/api";
import type {
  ActivityLogDTO,
  PeriodSnapshotDTO,
  PeriodSnapshotSummaryDTO,
  ProjectDetailDTO,
} from "@/lib/dto";
import {
  formatCurrency,
  formatDateTime,
  monthName,
  periodLabel,
} from "@/lib/format";
import {
  ACTION_CLASS,
  ACTION_LABELS,
  ENTITY_LABELS,
  type Role,
} from "@/lib/roles";
import {
  ProjectCashFlowChartCard,
  ProjectProgressChartCard,
  buildSnapshotCashFlowChartData,
  buildSnapshotProgressChartData,
} from "./project-cash-flow-chart";
import type { NotifyFn } from "./project-workspace";

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

interface SnapshotValidationShape {
  isBalancedCq?: boolean;
  unbalancedItemIds?: string[];
  progressComplete?: boolean;
  incompleteContracts?: string[];
  hasDeficitAlert?: boolean;
}

interface SnapshotPayloadShape {
  snapshotName?: string;
  periodYear?: number;
  periodMonth?: number;
  frozenAt?: string;
  project?: { name?: string; code?: string };
  totals?: {
    totalCashIn?: string;
    totalCashOut?: string;
    totalCashInRealized?: string;
    totalCashOutPlanned?: string;
    totalCashOutRealized?: string;
    closingCashBalance?: string;
  };
  reconciliation?: { isBalanced?: boolean; unbalancedCount?: number };
  validation?: SnapshotValidationShape;
  warnings?: string[];
}

function readValidation(value: unknown): SnapshotValidationShape | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  return value as SnapshotValidationShape;
}

function readPayload(value: unknown): SnapshotPayloadShape | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  return value as SnapshotPayloadShape;
}

export function ClosingTab({
  project,
  snapshots,
  activity,
  closedPeriods,
  globalRole,
  effectiveRole,
  isAdmin,
  notify,
}: {
  project: ProjectDetailDTO;
  snapshots: PeriodSnapshotSummaryDTO[];
  activity: ActivityLogDTO[];
  closedPeriods: Array<{ periodYear: number; periodMonth: number }>;
  globalRole: Role;
  effectiveRole: Role;
  isAdmin: boolean;
  notify: NotifyFn;
}) {
  const router = useRouter();
  const canSnapshot = effectiveRole === "ADMIN" || effectiveRole === "KEUANGAN";
  const canReopen = globalRole === "ADMIN" || globalRole === "DIREKSI";
  const defaultPeriod = snapshots[0] ?? {
    periodYear: project.cashFlow.endYear,
    periodMonth: project.cashFlow.endMonth,
  };
  const latestClosedPeriod = closedPeriods[closedPeriods.length - 1] ?? defaultPeriod;
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenTarget, setReopenTarget] = useState(
    `${latestClosedPeriod.periodYear}-${latestClosedPeriod.periodMonth}`,
  );
  const [reopenReason, setReopenReason] = useState("");
  const [reopening, setReopening] = useState(false);
  const [reopenError, setReopenError] = useState<unknown>(null);

  const [snapshotName, setSnapshotName] = useState("");
  const [periodYear, setPeriodYear] = useState(
    String(defaultPeriod.periodYear),
  );
  const [periodMonth, setPeriodMonth] = useState(
    String(defaultPeriod.periodMonth),
  );
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<PeriodSnapshotDTO | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState<string | null>(null);
  const snapshotChartData = useMemo(
    () => buildSnapshotCashFlowChartData(viewing?.payload),
    [viewing],
  );
  const snapshotProgressData = useMemo(
    () => buildSnapshotProgressChartData(viewing?.payload),
    [viewing],
  );

  const yearOptions = Array.from(
    new Set([
      project.cashFlow.startYear,
      project.cashFlow.endYear,
      ...Array.from(
        { length: 6 },
        (_, index) => Number(periodYear) - 2 + index,
      ),
    ]),
  ).sort((left, right) => left - right);

  const createSnapshot = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creating) return;
    setCreating(true);

    try {
      await apiRequest(`/api/projects/${project.id}/cashflow`, {
        method: "POST",
        body: JSON.stringify({
          action: "create-snapshot",
          payload: {
            snapshotName: snapshotName.trim(),
            periodYear: Number(periodYear),
            periodMonth: Number(periodMonth),
          },
        }),
      });

      notify("success", "Snapshot periode berhasil dibekukan.");
      setSnapshotName("");
      router.refresh();
    } catch (error) {
      notify("danger", errorMessage(error));
    } finally {
      setCreating(false);
    }
  };

  const openReopenModal = () => {
    const fallback =
      closedPeriods[closedPeriods.length - 1] ?? defaultPeriod;
    setReopenTarget(`${fallback.periodYear}-${fallback.periodMonth}`);
    setReopenReason("");
    setReopenError(null);
    setReopenOpen(true);
  };

  const submitReopen = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (reopening) return;
    const [year, month] = reopenTarget.split("-").map(Number);

    if (!Number.isFinite(year) || !Number.isFinite(month)) {
      const message = "Periode tertutup wajib dipilih.";
      setReopenError(new Error(message));
      notify("danger", message);
      return;
    }

    setReopenError(null);
    setReopening(true);

    try {
      await apiRequest(`/api/projects/${project.id}/cashflow`, {
        method: "POST",
        body: JSON.stringify({
          action: "reopen-period",
          payload: {
            periodYear: year,
            periodMonth: month,
            reason: reopenReason.trim(),
          },
        }),
      });

      notify(
        "success",
        `Periode ${periodLabel(year, month, "long")} berhasil dibuka kembali. Snapshot lama tetap tersimpan.`,
      );
      setReopenOpen(false);
      setReopenReason("");
      router.refresh();
    } catch (error) {
      setReopenError(error);
      notify("danger", errorMessage(error));
    } finally {
      setReopening(false);
    }
  };

  const viewSnapshot = async (snapshotId: string) => {
    if (loadingSnapshot) return;
    setLoadingSnapshot(snapshotId);

    try {
      const result = await apiRequest<{ snapshot: PeriodSnapshotDTO }>(
        `/api/projects/${project.id}/cashflow/snapshots/${snapshotId}`,
      );

      setViewing(result.snapshot);
    } catch (error) {
      notify("danger", errorMessage(error));
    } finally {
      setLoadingSnapshot(null);
    }
  };

  const payload = viewing ? readPayload(viewing.payload) : null;
  const validation = payload?.validation ?? null;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader
            title="Tutup Periode"
            description={
              canSnapshot
                ? "Membekukan matriks cash flow, pengadaan, dan status rekonsiliasi ke arsip periode."
                : "Hanya ADMIN/KEUANGAN yang dapat membuat snapshot periode."
            }
            action={
              <div className="flex flex-wrap items-center gap-2">
                {canReopen ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={openReopenModal}
                    leadingIcon={<Unlock aria-hidden className="size-4" />}
                  >
                    Buka Kembali Periode
                  </Button>
                ) : null}
                <Badge tone={canSnapshot ? "violet" : "neutral"}>
                  {snapshots.length} arsip
                </Badge>
              </div>
            }
          />
          <CardBody className="space-y-3">
            {closedPeriods.length > 0 ? (
              <Alert tone="info" title="Periode terkunci (Snapshot)">
                Periode berikut berstatus tertutup sehingga status lunas dan
                nominal transaksi terkunci:{" "}
                <strong>
                  {closedPeriods
                    .map((period) =>
                      periodLabel(period.periodYear, period.periodMonth, "long"),
                    )
                    .join(", ")}
                </strong>
                .
              </Alert>
            ) : null}
            {canSnapshot ? (
              <form onSubmit={createSnapshot} className="space-y-3">
                <Field
                  label="Nama Snapshot"
                  required
                  hint="Contoh: Tutup Buku Desember 2026."
                >
                  <Input
                    value={snapshotName}
                    onChange={(event) => setSnapshotName(event.target.value)}
                    placeholder="Tutup Buku Desember 2026"
                    required
                  />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Bulan Periode">
                    <Select
                      value={periodMonth}
                      onChange={(event) => setPeriodMonth(event.target.value)}
                    >
                      {MONTHS.map((month) => (
                        <option key={month} value={month}>
                          {monthName(month)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Tahun Periode">
                    <Select
                      value={periodYear}
                      onChange={(event) => setPeriodYear(event.target.value)}
                    >
                      {yearOptions.map((year) => (
                        <option key={year} value={year}>
                          {year}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <Alert tone="info">
                  Snapshot bersifat beku (immutable) dan menyimpan hasil
                  validasi CQ = 0 pada saat pembuatan.
                </Alert>
                <Button
                  type="submit"
                  loading={creating}
                  className="w-full"
                  leadingIcon={<Save aria-hidden className="size-4" />}
                >
                  Bekukan Periode
                </Button>
              </form>
            ) : (
              <EmptyState
                title="Akses baca"
                description="Anda dapat melihat snapshot dan riwayat audit, tetapi tidak membuat arsip baru."
              />
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Arsip Snapshot Periode"
            description="Klik Lihat untuk membuka payload beku lengkap dengan status validasi."
          />
          <CardBody className="p-0">
            {snapshots.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="Belum ada snapshot"
                  description="Snapshot dibuat saat tutup periode untuk mengunci laporan bulan berjalan."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                      <th className="px-3 py-2.5 font-semibold">
                        Nama Snapshot
                      </th>
                      <th className="px-2 py-2.5 font-semibold">Periode</th>
                      <th className="px-2 py-2.5 font-semibold">Dibuat</th>
                      <th className="px-2 py-2.5 font-semibold">Validasi</th>
                      <th className="px-3 py-2.5 text-right font-semibold">
                        Aksi
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshots.map((snapshot) => {
                      const check = readValidation(snapshot.validation);

                      return (
                        <tr
                          key={snapshot.id}
                          className="border-b border-slate-100 last:border-0 odd:bg-white even:bg-slate-50/60 hover:bg-indigo-50/40"
                        >
                          <td className="px-3 py-2.5 font-medium text-slate-900">
                            {snapshot.snapshotName}
                          </td>
                          <td className="px-2 py-2.5 text-slate-700">
                            {periodLabel(
                              snapshot.periodYear,
                              snapshot.periodMonth,
                              "long",
                            )}
                          </td>
                          <td className="px-2 py-2.5 text-slate-600">
                            {formatDateTime(snapshot.createdAt)}
                          </td>
                          <td className="px-2 py-2.5">
                            <div className="flex flex-wrap gap-1">
                              <Badge
                                tone={
                                  check?.isBalancedCq ? "success" : "danger"
                                }
                                dot
                              >
                                {check?.isBalancedCq ? "CQ = 0" : "CQ ≠ 0"}
                              </Badge>
                              {check?.hasDeficitAlert ? (
                                <Badge tone="warning">Defisit</Badge>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              loading={loadingSnapshot === snapshot.id}
                              onClick={() => viewSnapshot(snapshot.id)}
                              leadingIcon={
                                <Eye aria-hidden className="size-4" />
                              }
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
      </div>

      {isAdmin ? (
      <Card>
        <CardHeader
          title="Riwayat Aktivitas (Audit Trail)"
          description={`${activity.length} perubahan terakhir pada proyek ini beserta nilai sebelum & sesudah.`}
          action={<Badge tone="neutral">ActivityLog</Badge>}
        />
        <CardBody className="p-0">
          {activity.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="Belum ada aktivitas"
                description="Setiap mutasi data akan tercatat di sini."
              />
            </div>
          ) : (
            <div className="matrix-scroll max-h-[520px]">
              <table className="w-full min-w-[900px] border-collapse text-sm">
                <thead>
                  <tr className="sticky top-0 border-b border-slate-200 bg-slate-100 text-left text-xs uppercase tracking-wide text-slate-700">
                    <th className="px-3 py-2.5 font-semibold">Waktu</th>
                    <th className="px-2 py-2.5 font-semibold">Aksi</th>
                    <th className="px-2 py-2.5 font-semibold">Entitas</th>
                    <th className="px-2 py-2.5 font-semibold">Pengguna</th>
                    <th className="px-3 py-2.5 font-semibold">Perubahan</th>
                  </tr>
                </thead>
                <tbody>
                  {activity.map((log) => (
                    <tr
                      key={log.id}
                      className="border-b border-slate-100 align-top last:border-0 odd:bg-white even:bg-slate-50/60"
                    >
                      <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="px-2 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${
                            ACTION_CLASS[log.action] ?? ACTION_CLASS.UPDATE
                          }`}
                        >
                          {ACTION_LABELS[log.action] ?? log.action}
                        </span>
                      </td>
                      <td className="px-2 py-2.5">
                        <span className="block font-medium text-slate-800">
                          {ENTITY_LABELS[log.entityName] ?? log.entityName}
                        </span>
                        <span className="block font-mono text-xs text-slate-500">
                          {log.entityId.slice(0, 12)}…
                        </span>
                      </td>
                      <td className="px-2 py-2.5">
                        <span className="block font-medium text-slate-800">
                          {log.userName}
                        </span>
                        <span className="block text-xs text-slate-600">
                          {log.userRole}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <details>
                          <summary className="cursor-pointer text-xs font-semibold text-indigo-700 hover:underline">
                            Lihat nilai
                          </summary>
                          <pre className="mt-1 max-h-48 max-w-md overflow-auto rounded bg-slate-50 p-2 text-xs leading-relaxed text-slate-700">
                            {JSON.stringify(
                              { sebelum: log.oldValue, sesudah: log.newValue },
                              null,
                              2,
                            )}
                          </pre>
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
      ) : null}

      <Modal
        open={reopenOpen}
        onClose={() => {
          if (!reopening) {
            setReopenOpen(false);
          }
        }}
        size="md"
        title="Buka Kembali Periode Tertutup"
        description="Tindakan darurat khusus ADMIN/DIREKSI. Payload snapshot lama tetap beku dan tidak diubah; periode akan kembali aktif untuk transaksi."
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setReopenOpen(false)}
              disabled={reopening}
            >
              Batal
            </Button>
            <Button
              type="submit"
              form="reopen-period-form"
              variant="danger"
              loading={reopening}
              disabled={closedPeriods.length === 0}
              leadingIcon={<Unlock aria-hidden className="size-4" />}
            >
              Buka Kembali Periode
            </Button>
          </>
        }
      >
        {closedPeriods.length === 0 ? (
          <Alert tone="info">
            Tidak ada periode yang sedang ditutup (Snapshot aktif) pada proyek
            ini.
          </Alert>
        ) : (
          <form
            id="reopen-period-form"
            onSubmit={submitReopen}
            className="space-y-3"
          >
            {reopenError ? (
              <Alert tone="danger" title="Gagal membuka kembali periode">
                {errorMessage(reopenError)}
              </Alert>
            ) : null}
            <Field label="Periode Tertutup" required>
              <Select
                value={reopenTarget}
                onChange={(event) => setReopenTarget(event.target.value)}
                required
              >
                {closedPeriods.map((period) => (
                  <option
                    key={`${period.periodYear}-${period.periodMonth}`}
                    value={`${period.periodYear}-${period.periodMonth}`}
                  >
                    {periodLabel(
                      period.periodYear,
                      period.periodMonth,
                      "long",
                    )}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Alasan Pembukaan Kembali"
              required
              hint="Wajib diisi minimal 5 karakter. Alasan akan dicatat ke Activity Log."
            >
              <Textarea
                value={reopenReason}
                onChange={(event) => setReopenReason(event.target.value)}
                minLength={5}
                maxLength={500}
                required
                placeholder="Contoh: Koreksi nominal PO yang salah input setelah tutup buku."
              />
            </Field>
            <Alert tone="warning">
              Membuka kembali periode akan mengizinkan perubahan status lunas
              dan nominal transaksi pada bulan tersebut. Snapshot historis tidak
              dihapus.
            </Alert>
          </form>
        )}
      </Modal>

      <Modal
        open={viewing !== null}
        onClose={() => setViewing(null)}
        size="xl"
        title={viewing ? `Snapshot: ${viewing.snapshotName}` : "Snapshot"}
        description={
          viewing
            ? `Periode ${periodLabel(viewing.periodYear, viewing.periodMonth, "long")} • dibuat ${formatDateTime(viewing.createdAt)}`
            : undefined
        }
        footer={
          <Button type="button" variant="outline" onClick={() => setViewing(null)}>
            Tutup
          </Button>
        }
      >
        {payload ? (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 p-2.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Total Cash In
                </p>
                <p className="text-sm font-semibold tabular-nums text-emerald-700">
                  {formatCurrency(payload.totals?.totalCashIn)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Total Cash Out
                </p>
                <p className="text-sm font-semibold tabular-nums text-rose-700">
                  {formatCurrency(payload.totals?.totalCashOut)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Cash In Realisasi
                </p>
                <p className="text-sm font-semibold tabular-nums text-emerald-700">
                  {formatCurrency(payload.totals?.totalCashInRealized ?? "0")}
                </p>
              </div>
            </div>

            <ProjectCashFlowChartCard
              data={snapshotChartData}
              modeLabel="Snapshot"
              hasDeficitAlert={
                validation?.hasDeficitAlert ??
                payload.validation?.hasDeficitAlert ??
                false
              }
              title="Grafik Cash Flow Snapshot"
              description="Kondisi arus kas yang dibekukan saat tutup periode; tidak berubah walau data live diperbarui."
            />

            <ProjectProgressChartCard
              data={snapshotProgressData}
              modeLabel="Snapshot"
              title="Grafik Progres Snapshot"
              description="Kurva-S progres kumulatif yang dibekukan saat tutup periode."
            />

            <div className="flex flex-wrap gap-1.5">
              <Badge tone={validation?.isBalancedCq ? "success" : "danger"}>
                {validation?.isBalancedCq
                  ? "Rekonsiliasi CQ = 0"
                  : "Rekonsiliasi CQ ≠ 0"}
              </Badge>
              <Badge
                tone={validation?.progressComplete ? "success" : "warning"}
              >
                {validation?.progressComplete
                  ? "Progres lengkap"
                  : "Progres belum lengkap"}
              </Badge>
              <Badge tone={validation?.hasDeficitAlert ? "warning" : "success"}>
                {validation?.hasDeficitAlert
                  ? "Ada defisit"
                  : "Tidak ada defisit"}
              </Badge>
              <Badge
                tone={payload.reconciliation?.isBalanced ? "success" : "danger"}
              >
                {payload.reconciliation?.unbalancedCount ?? 0} item tidak
                seimbang
              </Badge>
            </div>

            {payload.warnings && payload.warnings.length > 0 ? (
              <Alert tone="warning" title="Peringatan saat snapshot">
                <ul className="list-inside list-disc space-y-0.5">
                  {payload.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </Alert>
            ) : null}

            <details className="rounded-lg border border-slate-200 p-2">
              <summary className="cursor-pointer text-xs font-semibold text-indigo-700 hover:underline">
                Payload beku lengkap (JSON)
              </summary>
              <pre className="mt-2 max-h-[360px] overflow-auto rounded bg-slate-950 p-3 text-xs leading-relaxed text-slate-100">
                {JSON.stringify(viewing?.payload, null, 2)}
              </pre>
            </details>
          </div>
        ) : (
          <p className="text-xs text-slate-500">Memuat payload snapshot…</p>
        )}
      </Modal>
    </div>
  );
}
