'use client';

import { Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { EmptyState } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage } from '@/lib/api';
import type { MasterPageDTO, MaterialDTO } from '@/lib/dto';
import type { MasterFilters } from '@/lib/master';
import { MasterPagination } from './master-pagination';
import { MasterImportDialog } from './master-import-dialog';
import { useMasterQuery } from './master-query';
import { MaterialDialog } from './material-dialog';

const IMPORT_COLUMNS = [
  { header: 'nama', required: true },
  { header: 'kategori', required: true, note: 'UTAMA/BANTU' },
  { header: 'satuan', required: true },
];

const CATEGORY_LABELS: Record<MaterialDTO['category'], string> = {
  UTAMA: 'Material Utama',
  BANTU: 'Material Bantu',
};

export function MaterialTab({
  page,
  filters,
}: {
  page: MasterPageDTO<MaterialDTO>;
  filters: MasterFilters;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const query = useMasterQuery('material', filters);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [dialog, setDialog] = useState<{ open: boolean; record: MaterialDTO | null }>({
    open: false,
    record: null,
  });

  const remove = async (row: MaterialDTO) => {
    if (pendingId) return;
    if (!window.confirm(`Hapus material "${row.name}" (${row.unit})? Tindakan ini permanen.`)) {
      return;
    }

    setPendingId(row.id);

    try {
      await apiRequest(`/api/master/materials/${row.id}`, { method: 'DELETE' });
      toast('success', `Material "${row.name}" berhasil dihapus.`);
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
        title="Master Material"
        description="Versi umum: kode, nama, kategori (utama/bantu), dan satuan. Harga tetap berada di item anggaran/PO."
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
              Tambah Material
            </Button>
          </div>
        }
      />
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Cari material"
            placeholder="Cari kode, nama, satuan..."
            value={query.search}
            onChange={(event) => query.setSearch(event.target.value)}
            className="max-w-xs"
          />
          <Select
            aria-label="Filter kategori material"
            value={filters.category}
            onChange={(event) => query.setCategory(event.target.value)}
            className="max-w-[12rem]"
          >
            <option value="all">Semua Kategori</option>
            <option value="UTAMA">Material Utama</option>
            <option value="BANTU">Material Bantu</option>
          </Select>
          <span className="text-xs text-slate-600">{page.total} material</span>
          {query.isPending ? (
            <span role="status" className="text-xs font-semibold text-indigo-700">
              Memuat...
            </span>
          ) : null}
        </div>

        {page.total === 0 ? (
          <EmptyState
            title="Belum ada material"
            description="Tambahkan material utama atau bantu terlebih dahulu."
            action={
              <Button size="sm" onClick={() => setDialog({ open: true, record: null })}>
                Tambah Material
              </Button>
            }
          />
        ) : page.items.length === 0 ? (
          <EmptyState title="Tidak ada material yang cocok" description="Ubah kata kunci atau filter." />
        ) : (
          <>
            <div className="overflow-x-auto" aria-busy={query.isPending}>
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                    <th className="px-2 py-2.5 font-semibold">Kode</th>
                    <th className="px-2 py-2.5 font-semibold">Nama Material</th>
                    <th className="px-2 py-2.5 font-semibold">Kategori</th>
                    <th className="px-2 py-2.5 font-semibold">Satuan</th>
                    <th className="px-2 py-2.5 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-slate-100 last:border-0 odd:bg-white even:bg-slate-50/60"
                    >
                      <td className="px-2 py-2.5 font-mono text-xs font-semibold text-slate-800">
                        {row.code}
                      </td>
                      <td className="px-2 py-2.5 font-medium text-slate-900">{row.name}</td>
                      <td className="px-2 py-2.5">
                        <Badge tone={row.category === 'UTAMA' ? 'success' : 'info'}>
                          {CATEGORY_LABELS[row.category]}
                        </Badge>
                      </td>
                      <td className="px-2 py-2.5 text-slate-700">{row.unit}</td>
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
                            className="text-rose-700 hover:bg-rose-50"
                            loading={pendingId === row.id}
                            disabled={pendingId !== null && pendingId !== row.id}
                            onClick={() => void remove(row)}
                            leadingIcon={<Trash2 aria-hidden className="size-4" />}
                          >
                            Hapus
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
        title="Impor Master Material"
        description="Unggah file CSV atau Excel (.xlsx) berisi data material. Data yang valid akan langsung ditambahkan."
        templateUrl="/api/master/materials/template"
        importUrl="/api/master/materials/import"
        columns={IMPORT_COLUMNS}
      />

      {dialog.open ? (
        <MaterialDialog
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
