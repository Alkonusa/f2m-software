'use client';

import { Database, FolderKanban, Package, Truck, Wrench } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { KpiCard } from '@/components/ui/kpi-card';
import type {
  MasterDataCountsDTO,
  MasterPageDTO,
  MasterProjectDTO,
  MaterialDTO,
  SubcontractorDTO,
  SupplierDTO,
} from '@/lib/dto';
import { buildMasterUrl, type MasterFilters, type MasterTabKey } from '@/lib/master';
import { MaterialTab } from './material-tab';
import { ProjectTab } from './project-tab';
import { SubcontractorTab } from './subcontractor-tab';
import { SupplierTab } from './supplier-tab';

/** Hanya satu tab yang dimuat per request (server-side pagination). */
export type MasterActivePage =
  | { tab: 'proyek'; page: MasterPageDTO<MasterProjectDTO> }
  | { tab: 'supplier'; page: MasterPageDTO<SupplierDTO> }
  | { tab: 'material'; page: MasterPageDTO<MaterialDTO> }
  | { tab: 'subkon'; page: MasterPageDTO<SubcontractorDTO> };

const TABS: Array<{ key: MasterTabKey; label: string; caption: string }> = [
  { key: 'proyek', label: 'Master Proyek', caption: 'Identitas, lead-time, kontrak' },
  { key: 'supplier', label: 'Master Supplier', caption: 'Kontak, bank, termin default' },
  { key: 'material', label: 'Master Material', caption: 'Kategori utama/bantu, satuan' },
  { key: 'subkon', label: 'Master Subkon', caption: 'Lingkup pekerjaan, kontak, bank' },
];

export function MasterDataPage({
  counts,
  filters,
  activePage,
}: {
  counts: MasterDataCountsDTO;
  filters: MasterFilters;
  activePage: MasterActivePage;
}) {
  const router = useRouter();

  const openTab = (tab: MasterTabKey) => {
    if (tab === activePage.tab) {
      return;
    }

    // Ganti tab mereset filter; URL tetap menjadi sumber kebenaran.
    router.push(buildMasterUrl(tab));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">Referensi Global</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Master Data</h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600">
            Sumber data proyek, supplier, material, dan subkon untuk seluruh proyek. Tabel dimuat 10
            baris per halaman dengan pencarian dan filter di server; setiap perubahan dicatat pada
            audit trail.
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Proyek"
          value={counts.projectTotal}
          hint={`${counts.projectActive} proyek aktif`}
          tone="info"
          icon={<FolderKanban className="size-4" />}
        />
        <KpiCard
          label="Supplier Aktif"
          value={counts.supplierActive}
          hint={`${counts.supplierTotal} supplier terdaftar`}
          tone="info"
          icon={<Truck className="size-4" />}
        />
        <KpiCard
          label="Material"
          value={counts.materialTotal}
          hint={`${counts.materialUtama} utama • ${counts.materialBantu} bantu`}
          tone="positive"
          icon={<Package className="size-4" />}
        />
        <KpiCard
          label="Subkon Aktif"
          value={counts.subcontractorActive}
          hint={`${counts.subcontractorTotal} subkon terdaftar`}
          tone="warning"
          icon={<Wrench className="size-4" />}
        />
        <KpiCard
          label="Total Master"
          value={
            counts.projectTotal +
            counts.supplierTotal +
            counts.materialTotal +
            counts.subcontractorTotal
          }
          hint="Proyek + supplier + material + subkon"
          icon={<Database className="size-4" />}
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div
          role="tablist"
          aria-label="Sub-tab master data"
          className="flex gap-1.5 overflow-x-auto border-b border-slate-200 bg-slate-50/70 px-2 pt-2"
        >
          {TABS.map((item) => {
            const active = activePage.tab === item.key;

            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => openTab(item.key)}
                className={`flex shrink-0 cursor-pointer items-start gap-2 rounded-t-lg border-b-2 px-3 py-2 text-left transition ${
                  active
                    ? 'border-indigo-600 bg-white text-indigo-900 shadow-[0_-1px_0_0_#e2e8f0,1px_0_0_0_#e2e8f0,-1px_0_0_0_#e2e8f0]'
                    : 'border-transparent text-slate-700 hover:bg-white/80 hover:text-slate-900'
                }`}
              >
                <span>
                  <span className="block text-sm font-semibold">{item.label}</span>
                  <span className="block text-xs text-slate-600">{item.caption}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="space-y-4 p-4">
          {activePage.tab === 'proyek' ? (
            <ProjectTab page={activePage.page} filters={filters} />
          ) : null}
          {activePage.tab === 'supplier' ? (
            <SupplierTab page={activePage.page} filters={filters} />
          ) : null}
          {activePage.tab === 'material' ? (
            <MaterialTab page={activePage.page} filters={filters} />
          ) : null}
          {activePage.tab === 'subkon' ? (
            <SubcontractorTab page={activePage.page} filters={filters} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
