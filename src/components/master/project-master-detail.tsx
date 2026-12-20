import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { ProjectStatusBadge } from '@/components/ui/badge';
import type { ProjectDetailDTO } from '@/lib/dto';
import { ProjectIdentityForm } from './project-identity-form';
import { ProjectContractSummary } from './project-contract-summary';

/**
 * Isi halaman edit Master Proyek: identitas + lead-time berdampingan dengan
 * ringkasan kontrak. Anggota proyek tetap dikelola di workspace proyek.
 */
export function ProjectMasterDetail({ project }: { project: ProjectDetailDTO }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            href="/master?tab=proyek"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-900"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            Kembali ke Master Proyek
          </Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            {project.name}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-mono font-medium text-slate-700">{project.code}</span>
            <ProjectStatusBadge status={project.status} />
            <span>
              {project.members.length} anggota • {project.contractCount} kontrak
            </span>
          </div>
        </div>
        <Link
          href={`/projects/${project.id}?tab=master`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
        >
          Kelola Anggota di Workspace
          <ArrowUpRight aria-hidden className="size-3.5" />
        </Link>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <ProjectIdentityForm project={project} />
        <ProjectContractSummary project={project} />
      </div>
    </div>
  );
}
