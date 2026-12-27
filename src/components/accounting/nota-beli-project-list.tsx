'use client';

import { ChevronRight, Search } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/field';
import { PROJECT_STATUS_LABELS } from '@/lib/roles';
import type { NotaBeliProjectDTO } from '@/server/services/accountingNotaBeliService';

export function NotaBeliProjectList({ projects }: { projects: NotaBeliProjectDTO[] }) {
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const keyword = q.trim().toLowerCase();
    if (!keyword) return projects;
    return projects.filter(
      (project) =>
        project.name.toLowerCase().includes(keyword) ||
        project.code.toLowerCase().includes(keyword),
    );
  }, [projects, q]);

  return (
    <Card>
      <CardHeader
        title="Nota Beli — Pilih Proyek"
        description="Klik proyek untuk melihat TTM yang akan dijadikan Nota Beli."
        action={
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Cari proyek…"
              className="pl-9"
              aria-label="Cari proyek"
            />
          </div>
        }
      />
      <CardBody className="p-0 sm:p-0">
        {filtered.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-slate-500">
            Belum ada proyek yang cocok.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((project) => (
              <li key={project.id}>
                <Link
                  href={`/accounting/nota-beli/${project.id}`}
                  className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-slate-50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {project.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {project.code} · {project.receiptCount} TTM ·{' '}
                      {project.purchaseOrderCount} PO
                    </p>
                  </div>
                  <Badge tone="neutral">
                    {PROJECT_STATUS_LABELS[project.status] ?? project.status}
                  </Badge>
                  {project.receiptCount === 0 ? (
                    <Badge tone="warning">Belum ada TTM</Badge>
                  ) : (
                    <Badge tone="info">Siap ditagihkan</Badge>
                  )}
                  <ChevronRight className="size-4 shrink-0 text-slate-400" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
