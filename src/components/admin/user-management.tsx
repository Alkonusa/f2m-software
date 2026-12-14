'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { Alert } from '@/components/ui/alert';
import { Badge, RoleBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { apiRequest, errorMessage } from '@/lib/api';
import type { AdminUserDTO, ResetUserPasswordResult } from '@/lib/dto';
import { ROLE_DESCRIPTIONS, roleLabel } from '@/lib/roles';
import { TemporaryPasswordDialog } from './temporary-password-dialog';
import { UserDialog } from './user-dialog';

type NoticeTone = 'success' | 'danger' | 'info';

interface Notice {
  tone: NoticeTone;
  message: string;
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

export function UserManagement({
  currentUserId,
  users,
}: {
  currentUserId: string;
  users: AdminUserDTO[];
}) {
  const router = useRouter();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AdminUserDTO | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [pendingResetId, setPendingResetId] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<{
    username: string;
    temporaryPassword: string;
  } | null>(null);

  useEffect(() => {
    if (!notice) {
      return;
    }

    const timer = setTimeout(() => setNotice(null), 6000);

    return () => clearTimeout(timer);
  }, [notice]);

  const total = users.length;
  const active = users.filter((user) => user.isActive).length;
  const activeAdmins = users.filter((user) => user.role === 'ADMIN' && user.isActive).length;

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (user: AdminUserDTO) => {
    setEditing(user);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
  };

  const toggleActive = async (user: AdminUserDTO) => {
    setPendingId(user.id);
    setNotice(null);

    try {
      await apiRequest(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !user.isActive }),
      });

      setNotice({
        tone: 'success',
        message: `Akun "${user.username}" ${user.isActive ? 'dinonaktifkan' : 'diaktifkan'}.`,
      });
      router.refresh();
    } catch (caught) {
      setNotice({ tone: 'danger', message: errorMessage(caught) });
    } finally {
      setPendingId(null);
    }
  };

  const resetPassword = async (user: AdminUserDTO) => {
    const confirmed = window.confirm(
      `Reset password akun "${user.username}" menjadi password sementara? Password lama tidak akan berlaku lagi.`,
    );

    if (!confirmed) {
      return;
    }

    setPendingResetId(user.id);
    setNotice(null);

    try {
      const result = await apiRequest<ResetUserPasswordResult>(
        `/api/admin/users/${user.id}/reset-password`,
        { method: 'POST' },
      );

      setResetResult({
        username: result.user.username,
        temporaryPassword: result.temporaryPassword,
      });
      setNotice({
        tone: 'success',
        message: `Password akun "${result.user.username}" berhasil direset.`,
      });
      router.refresh();
    } catch (caught) {
      setNotice({ tone: 'danger', message: errorMessage(caught) });
    } finally {
      setPendingResetId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wide text-indigo-600">
            Super-Admin
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">
            Kelola Anggota
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-slate-500">
            Tambah pengguna baru, ubah role global, reset password, serta aktifkan atau nonaktifkan
            akun. Setiap perubahan dicatat pada audit trail.
          </p>
        </div>

        <Button onClick={openCreate}>+ Tambah Anggota</Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
            Total Anggota
          </p>
          <p className="mt-1 text-sm font-semibold tabular-nums text-slate-900">{total}</p>
          <p className="text-[11px] text-slate-500">Seluruh akun terdaftar</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
            Akun Aktif
          </p>
          <p className="mt-1 text-sm font-semibold tabular-nums text-emerald-700">{active}</p>
          <p className="text-[11px] text-slate-500">{total - active} akun nonaktif</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
            Admin Aktif
          </p>
          <p className="mt-1 text-sm font-semibold tabular-nums text-indigo-700">{activeAdmins}</p>
          <p className="text-[11px] text-slate-500">Minimal satu admin harus tetap aktif</p>
        </div>
      </div>

      {notice ? <Alert tone={notice.tone}>{notice.message}</Alert> : null}

      <Card>
        <CardHeader
          title="Daftar Anggota"
          description="Role global menentukan wewenang tulis di seluruh proyek; role proyek dapat diatur pada workspace masing-masing proyek."
        />
        <CardBody>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="px-2 py-2 font-semibold">Nama</th>
                  <th className="px-2 py-2 font-semibold">Username</th>
                  <th className="px-2 py-2 font-semibold">Role Global</th>
                  <th className="px-2 py-2 font-semibold">Status</th>
                  <th className="px-2 py-2 font-semibold">Proyek Diikuti</th>
                  <th className="px-2 py-2 font-semibold">Dibuat</th>
                  <th className="px-2 py-2 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-2 py-6 text-center text-slate-500">
                      Belum ada pengguna terdaftar.
                    </td>
                  </tr>
                ) : (
                  users.map((user) => (
                    <tr key={user.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-2 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-slate-800">{user.name}</span>
                          {user.id === currentUserId ? <Badge tone="info">Anda</Badge> : null}
                        </div>
                        <span className="text-[11px] text-slate-500">
                          {user.email ?? 'Tanpa email'}
                        </span>
                      </td>
                      <td className="px-2 py-2 font-mono text-slate-700">{user.username}</td>
                      <td className="px-2 py-2">
                        <RoleBadge role={user.role} title={roleLabel(user.role)} />
                      </td>
                      <td className="px-2 py-2">
                        <Badge tone={user.isActive ? 'success' : 'danger'}>
                          {user.isActive ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </td>
                      <td className="px-2 py-2 text-slate-600">
                        {user.projects.length === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {user.projects.map((project) => (
                              <Badge key={project.id} tone="neutral" title={project.name}>
                                {project.code}
                                {project.projectRole ? ` • ${project.projectRole}` : ''}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-2 text-slate-600">{formatDate(user.createdAt)}</td>
                      <td className="px-2 py-2">
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          <Button variant="outline" size="sm" onClick={() => openEdit(user)}>
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            loading={pendingResetId === user.id}
                            onClick={() => void resetPassword(user)}
                          >
                            Reset Password
                          </Button>
                          <Button
                            variant={user.isActive ? 'ghost' : 'success'}
                            size="sm"
                            loading={pendingId === user.id}
                            onClick={() => void toggleActive(user)}
                          >
                            {user.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            {ROLE_DESCRIPTIONS.ADMIN} Sistem menolak penonaktifan atau penurunan role ADMIN terakhir
            yang masih aktif agar tidak terjadi lockout.
          </p>
        </CardBody>
      </Card>

      {dialogOpen ? (
        <UserDialog
          key={editing?.id ?? 'create'}
          open
          user={editing}
          onClose={closeDialog}
          onSaved={(message) => setNotice({ tone: 'success', message })}
        />
      ) : null}

      {resetResult ? (
        <TemporaryPasswordDialog
          key={`${resetResult.username}-${resetResult.temporaryPassword}`}
          open
          username={resetResult.username}
          temporaryPassword={resetResult.temporaryPassword}
          onClose={() => setResetResult(null)}
        />
      ) : null}
    </div>
  );
}
