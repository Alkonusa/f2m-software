'use client';

import { UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { apiRequest, errorMessage } from '@/lib/api';
import type { AssignableUserDTO, ProjectDetailDTO } from '@/lib/dto';
import { roleLabel, type Role } from '@/lib/roles';
import type { NotifyFn } from './project-workspace';
import { MemberDialog } from './member-dialog';

/**
 * Tab Master di workspace proyek: khusus pengelolaan Anggota Proyek.
 *
 * Identitas proyek, lead-time, dan ringkasan kontrak sudah dipindah ke
 * Master Data → Proyek (`/master?tab=proyek`).
 */
export function MasterTab({
  project,
  users,
  globalRole,
  effectiveRole,
  notify,
}: {
  project: ProjectDetailDTO;
  users: AssignableUserDTO[] | null;
  globalRole: Role;
  effectiveRole: Role;
  notify: NotifyFn;
}) {
  const router = useRouter();
  const isAdmin = globalRole === 'ADMIN';
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null);
  const [memberDialogOpen, setMemberDialogOpen] = useState(false);

  const removeMember = async (memberId: string, name: string) => {
    if (removingMemberId) {
      return;
    }

    if (!window.confirm(`Keluarkan ${name} dari proyek ini?`)) {
      return;
    }

    setRemovingMemberId(memberId);

    try {
      await apiRequest(`/api/projects/${project.id}/members/${memberId}`, {
        method: 'DELETE',
      });
      notify('success', `Anggota "${name}" berhasil dikeluarkan dari proyek.`);
      router.refresh();
    } catch (error) {
      notify('danger', errorMessage(error));
    } finally {
      setRemovingMemberId(null);
    }
  };

  const existingUserIds = project.members.map((member) => member.userId);

  return (
    <div className="space-y-4">
      {isAdmin ? (
        <Alert tone="info">
          Identitas proyek, lead-time, dan ringkasan kontrak kini dikelola di Master Data → Proyek.{' '}
          <Link
            href={`/master/proyek/${project.id}`}
            className="font-semibold underline underline-offset-2 hover:text-sky-700"
          >
            Buka Master Proyek
          </Link>
        </Alert>
      ) : null}

      <Card>
        <CardHeader
          title="Anggota Proyek"
          description="Role efektif anggota menentukan kolom yang boleh diubah pada proyek ini."
          action={
            isAdmin && users ? (
              <Button
                type="button"
                size="sm"
                onClick={() => setMemberDialogOpen(true)}
                leadingIcon={<UserPlus aria-hidden className="size-4" />}
              >
                Tambah Anggota
              </Button>
            ) : null
          }
        />
        <CardBody>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-700">
                  <th className="px-2 py-2.5 font-semibold">Nama</th>
                  <th className="px-2 py-2.5 font-semibold">Username</th>
                  <th className="px-2 py-2.5 font-semibold">Role Global</th>
                  <th className="px-2 py-2.5 font-semibold">Role Proyek</th>
                  <th className="px-2 py-2.5 font-semibold">Efektif</th>
                  {isAdmin ? <th className="px-2 py-2.5 text-right font-semibold">Aksi</th> : null}
                </tr>
              </thead>
              <tbody>
                {project.members.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isAdmin ? 6 : 5}
                      className="px-2 py-6 text-center text-sm text-slate-600"
                    >
                      Belum ada anggota khusus. ADMIN dan DIREKSI tetap dapat mengakses proyek.
                    </td>
                  </tr>
                ) : (
                  project.members.map((member) => {
                    const effective = member.projectRole ?? member.role;

                    return (
                      <tr
                        key={member.id}
                        className="border-b border-slate-100 last:border-0 odd:bg-white even:bg-slate-50/60"
                      >
                        <td className="px-2 py-2.5 font-medium text-slate-900">{member.name}</td>
                        <td className="px-2 py-2.5 font-mono text-slate-700">{member.username}</td>
                        <td className="px-2 py-2.5">
                          <Badge tone="neutral">{member.role}</Badge>
                        </td>
                        <td className="px-2 py-2.5 text-slate-700">
                          {member.projectRole ? roleLabel(member.projectRole) : '—'}
                        </td>
                        <td className="px-2 py-2.5">
                          <Badge tone={effective === 'DIREKSI' ? 'warning' : 'success'}>
                            {roleLabel(effective)}
                          </Badge>
                        </td>
                        {isAdmin ? (
                          <td className="px-2 py-2.5 text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="text-rose-700 hover:bg-rose-50"
                              loading={removingMemberId === member.id}
                              disabled={removingMemberId !== null && removingMemberId !== member.id}
                              onClick={() => void removeMember(member.id, member.name)}
                            >
                              Keluarkan
                            </Button>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {!isAdmin ? (
            <Alert tone="info" className="mt-3">
              Peran efektif Anda pada proyek ini: <strong>{roleLabel(effectiveRole)}</strong>.
            </Alert>
          ) : null}
        </CardBody>
      </Card>

      {isAdmin && users ? (
        <MemberDialog
          open={memberDialogOpen}
          onClose={() => setMemberDialogOpen(false)}
          projectId={project.id}
          users={users}
          existingUserIds={existingUserIds}
          onSaved={(message) => notify('success', message)}
        />
      ) : null}
    </div>
  );
}
