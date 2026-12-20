'use client';

import { Pencil, Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { ContractDialog } from '@/components/projects/contract-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage } from '@/lib/api';
import type { ProjectDetailDTO } from '@/lib/dto';
import { formatCurrency, formatDate, periodLabel } from '@/lib/format';

/**
 * Ringkasan Kontrak pada Master Proyek: total nilai, daftar kontrak/addendum,
 * serta aksi tambah, ubah, dan hapus. Rumus Cash In tetap dijelaskan lewat
 * deskripsi kartu; perhitungan bulanannya berada di workspace proyek.
 */
export function ProjectContractSummary({ project }: { project: ProjectDetailDTO }) {
  const router = useRouter();
  const { toast } = useToast();
  const [deletingContractId, setDeletingContractId] = useState<string | null>(null);
  const [contractDialog, setContractDialog] = useState<{ open: boolean; id?: string }>({
    open: false,
  });

  const deleteContract = async (contractId: string, name: string) => {
    if (deletingContractId) {
      return;
    }

    if (!window.confirm(`Hapus kontrak "${name}" beserta rencana progresnya?`)) {
      return;
    }

    setDeletingContractId(contractId);

    try {
      await apiRequest(`/api/projects/${project.id}/contracts/${contractId}`, {
        method: 'DELETE',
      });
      toast('success', `Kontrak "${name}" berhasil dihapus.`);
      router.refresh();
    } catch (error) {
      toast('danger', errorMessage(error));
    } finally {
      setDeletingContractId(null);
    }
  };

  return (
    <>
      <Card>
        <CardHeader
          title="Ringkasan Kontrak"
          description="Cash In dihitung dari selisih progres kumulatif, dipotong DP & retensi proporsional."
        />
        <CardBody className="space-y-3">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-600">Nilai Kontrak</p>
              <p className="mt-1 font-semibold tabular-nums text-slate-900">
                {formatCurrency(project.contractValue)}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-600">Periode Cash Flow</p>
              <p className="mt-1 font-semibold text-slate-900">
                {periodLabel(project.cashFlow.startYear, project.cashFlow.startMonth, 'long')} –{' '}
                {periodLabel(project.cashFlow.endYear, project.cashFlow.endMonth, 'long')}
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {project.contracts.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-slate-600">
                Belum ada kontrak. Tambahkan kontrak utama terlebih dahulu.
              </p>
            ) : null}
            {project.contracts.map((contract) => (
              <div key={contract.id} className="p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{contract.name}</p>
                    <p className="text-xs text-slate-600">
                      {contract.type} • {formatCurrency(contract.contractValue)}
                    </p>
                  </div>
                  <Badge tone={contract.type === 'UTAMA' ? 'indigo' : 'info'}>
                    {contract.type}
                  </Badge>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1 text-xs text-slate-700">
                  <span>DP {Number(contract.dpPercentage)}%</span>
                  <span>Retensi {Number(contract.retentionPercentage)}%</span>
                  <span>
                    DP dibayar:{' '}
                    {contract.dpPaymentYear && contract.dpPaymentMonth
                      ? periodLabel(contract.dpPaymentYear, contract.dpPaymentMonth, 'long')
                      : '—'}
                  </span>
                  <span>Progres: {contract.progressPlanCount} bulan</span>
                  <span>Tanggal: {formatDate(contract.signedDate)}</span>
                  <span>Penagihan: {contract.billingMethod}</span>
                  <span>TOP: {contract.billingTopDays} hari</span>
                  <span>Retensi: {contract.retentionPeriodMonths ?? '—'} bulan</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setContractDialog({ open: true, id: contract.id })}
                    leadingIcon={<Pencil aria-hidden className="size-4" />}
                  >
                    Ubah
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-rose-700 hover:bg-rose-50"
                    loading={deletingContractId === contract.id}
                    disabled={deletingContractId !== null && deletingContractId !== contract.id}
                    onClick={() => void deleteContract(contract.id, contract.name)}
                    leadingIcon={<X aria-hidden className="size-4" />}
                  >
                    Hapus
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => setContractDialog({ open: true })}
            leadingIcon={<Plus aria-hidden className="size-4" />}
          >
            Tambah Kontrak / Addendum
          </Button>
        </CardBody>
      </Card>

      <ContractDialog
        key={contractDialog.id ?? 'new'}
        open={contractDialog.open}
        onClose={() => setContractDialog({ open: false })}
        projectId={project.id}
        contract={project.contracts.find((contract) => contract.id === contractDialog.id)}
        defaultYear={project.cashFlow.startYear}
        onSaved={(message) => toast('success', message)}
      />
    </>
  );
}
