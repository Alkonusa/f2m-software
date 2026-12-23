'use client';

import { Boxes } from 'lucide-react';
import { useState } from 'react';

import { LogisticsTab } from '@/components/projects/logistics-tab';
import { EmptyState } from '@/components/ui/alert';
import { Field, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import type { ProjectSummaryDTO } from '@/lib/dto';
import type { Role } from '@/lib/roles';

/**
 * Halaman mandiri Logistik Lapangan (`/lapangan`).
 * Memilih satu proyek lalu menampilkan sub-tab TTM, Gudang Proyek, dan FPMP.
 */
export function LogisticsWorkspace({
  projects,
  role,
}: {
  projects: ProjectSummaryDTO[];
  role: Role;
}) {
  const { notify } = useToast();
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const project = projects.find((entry) => entry.id === projectId) ?? projects[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900">
            <Boxes aria-hidden className="size-6 text-indigo-600" />
            Logistik Lapangan
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tanda Terima Material (TTM), saldo gudang proyek, dan Form Pengeluaran Material Proyek
            (FPMP).
          </p>
        </div>
      </div>

      {!project ? (
        <EmptyState
          title="Belum ada proyek"
          description="Logistik lapangan membutuhkan minimal satu proyek yang dapat Anda akses."
        />
      ) : (
        <>
          <div className="max-w-md rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <Field label="Proyek" hint="Data TTM, gudang, dan FPMP ditampilkan per proyek.">
              <Select
                value={project.id}
                onChange={(event) => setProjectId(event.target.value)}
              >
                {projects.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.code} • {entry.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <LogisticsTab project={{ id: project.id }} effectiveRole={role} notify={notify} />
          </div>
        </>
      )}
    </div>
  );
}
