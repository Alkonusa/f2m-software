'use client';

import { Pencil, Plus, Power, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { EmptyState } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage } from '@/lib/api';
import type { MasterPageDTO, SubcontractorDTO } from '@/lib/dto';
import type { MasterFilters } from '@/lib/master';
import { MasterPagination } from './master-pagination';
import { MasterImportDialog } from './master-import-dialog';
import { useMasterQuery } from './master-query';
import { SubcontractorDialog } from './subcontractor-dialog';

const IMPORT_COLUMNS = [
  { header: 'nama', required: true },
  { header: 'lingkup_pekerjaan', required: true },
  { header: 'kontak_pic', required: true },
  { header: 'telepon', required: true },
  { header: 'email', required: false },
  { header: 'alamat', required: true },
  { header: 'kota', required: true },
  { header: 'npwp', required: false },
  { header: 'nib', required: false },
  { header: 'nama_bank', required: true },
  { header: 'nomor_rekening', required: true },
  { header: 'nama_pemilik_rekening', required: true },
  { header: 'termin_pembayaran_hari', required: true, note: 'default 30' },
  { header: 'aktif', required: false, note: 'TRUE/FALSE' },
  { header: 'catatan', required: false },
];

export function SubcontractorTab({
  page,
  filters,
}: {
  page: MasterPageDTO<SubcontractorDTO>;
  filters: MasterFilters;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const query = useMasterQuery('subkon', filters);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [dialog, setDialog] = useState<{ open: boolean; record: SubcontractorDTO | null }>({
    open: false,
    record: null,
  });

  const toggleActive = async (row: SubcontractorDTO) => {
    if (pendingId) return;
    setPendingId(row.id);

    try {
      await apiRequest(`/api/master/subcontractors/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !row.isActive }),
      });
      toast('success', `Subkon "${row.name}" ${row.isActive ? 'dinonaktifkan' : 'diaktifkan'}.`);
      router.refresh();
    } catch (error) {
      toast('danger', errorMessage(error));
    } finally {
      setPendingId(null);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Master Subkon"
        description="Data induk subkontraktor: lingkup pekerjaan, kontak, rekening bank, dan termin default."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setImportOpen(true)}
              leadingIcon={<Upload aria-hidden className="size-4" />}
            >
              Impor CSV/Excel
            </Button>
            <Button
              size="sm"
              onClick={() => setDialog({ open: true, record: null })}
              leadingIcon={<Plus aria-hidden className="size-4" />}
            >
              Tambah Subkon
            </Button>
          </div>
        }
      />
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Cari subkon"
            placeholder="Cari kode, nama, lingkup, kontak..."
            value={query.search}
            onChange={(event) => query.setSearch(event.target.value)}
            className="max-w-xs"
          />
          <Select
            aria-label="Filter status subkon"
            value={filters.status}
            onChange={(event) => query.setStatus(event.target.value)}
            className="max-w-[10rem]"
          >
            <option value="all">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </Select>
          <span className="text-xs text-slate-600">{page.total} subkon</span>
          {query.isPending ? (
            <span role="status" className="text-xs font-semibold text-indigo-700">
              Memuat...
            </span>
          ) : null}
        </div>

        {page.total === 0 ? (
          <EmptyState
            title="Belum ada subkon"
            description="Tambahkan subkontraktor pertama agar data mitra dapat dipakai ulang lintas proyek."
            action={
              <Button size="sm" onClick={() => setDialog({ open: true, record: null })}>
                Tambah Subkon
              </Button>
            }
          />
        ) : page.items.length === 0 ? (
          <EmptyState title="Tidak ada subkon yang cocok" description="Ubah kata kunci atau filter." />
        ) : (
          <>
            <div className="overflow-x-auto" aria-busy={query.isPending}>
              <table className="w-full min-w-[860px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                    <th className="px-2 py-2.5 font-semibold">Kode</th>
                    <th className="px-2 py-2.5 font-semibold">Nama & Lingkup</th>
                    <th className="px-2 py-2.5 font-semibold">Kontak</th>
                    <th className="px-2 py-2.5 font-semibold">Bank / Termin</th>
                    <th className="px-2 py-2.5 font-semibold">Status</th>
                    <th className="px-2 py-2.5 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-slate-100 align-top last:border-0 odd:bg-white even:bg-slate-50/60"
                    >
                      <td className="px-2 py-2.5 font-mono text-xs font-semibold text-slate-800">
                        {row.code}
                      </td>
                      <td className="px-2 py-2.5">
                        <p className="font-medium text-slate-900">{row.name}</p>
                        <p className="text-xs text-slate-600">{row.workScope}</p>
                      </td>
                      <td className="px-2 py-2.5 text-xs text-slate-700">
                        <p>{row.contactPerson ?? '—'}</p>
                        <p>{[row.phone, row.email].filter(Boolean).join(' • ')}</p>
                        <p className="text-slate-500">{row.city ?? ''}</p>
                      </td>
                      <td className="px-2 py-2.5 text-xs text-slate-700">
                        <p>{row.bankName ?? '—'}</p>
                        <p className="font-mono">{row.bankAccountNumber ?? ''}</p>
                        <p className="text-slate-500">Termin {row.defaultPaymentTermDays} hari</p>
                      </td>
                      <td className="px-2 py-2.5">
                        <Badge tone={row.isActive ? 'success' : 'neutral'} dot>
                          {row.isActive ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setDialog({ open: true, record: row })}
                            leadingIcon={<Pencil aria-hidden className="size-4" />}
                          >
                            Ubah
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            loading={pendingId === row.id}
                            disabled={pendingId !== null && pendingId !== row.id}
                            onClick={() => void toggleActive(row)}
                            leadingIcon={<Power aria-hidden className="size-4" />}
                          >
                            {row.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <MasterPagination
              page={page.page}
              pageSize={page.pageSize}
              total={page.total}
              totalPages={page.totalPages}
              onPageChange={query.goToPage}
              disabled={query.isPending}
            />
          </>
        )}
      </CardBody>

      <MasterImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(message) => {
          toast('success', message);
          router.refresh();
        }}
        title="Impor Master Subkon"
        description="Unggah file CSV atau Excel (.xlsx) berisi data subkontraktor. Data yang valid akan langsung ditambahkan."
        templateUrl="/api/master/subcontractors/template"
        importUrl="/api/master/subcontractors/import"
        columns={IMPORT_COLUMNS}
      />

      {dialog.open ? (
        <SubcontractorDialog
          key={dialog.record?.id ?? 'new'}
          open
          record={dialog.record}
          onClose={() => setDialog({ open: false, record: null })}
          onSaved={(message) => toast('success', message)}
        />
      ) : null}
    </Card>
  );
}
