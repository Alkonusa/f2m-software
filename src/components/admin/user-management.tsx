'use client';

import { ShieldCheck, UserPlus, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { Alert } from '@/components/ui/alert';
import { Badge, RoleBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { HelperBanner } from '@/components/ui/helper-banner';
import { KpiCard } from '@/components/ui/kpi-card';
import { Toast } from '@/components/ui/toast';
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

    const timer = setTimeout(() => setNotice(null), 7000);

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
        message: `Password akun "${result.user.username}" berhasil direset. Sampaikan password sementara kepada pengguna.`,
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
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">Super-Admin</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Kelola Anggota
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600">
            Tambah pengguna baru, ubah role global, reset password, serta aktifkan atau nonaktifkan
            akun. Setiap perubahan dicatat pada audit trail.
          </p>
        </div>

        <Button
          onClick={openCreate}
          leadingIcon={<UserPlus aria-hidden className="size-4" />}
        >
          Tambah Anggota
        </Button>
      </div>

      <HelperBanner
        title="Panduan singkat kelola anggota"
        description="Satu akun memiliki satu role global. Role proyek dapat ditambahkan pada tab Master di workspace proyek."
        steps={[
          'Tekan Tambah Anggota, isi nama, username, dan role.',
          'Gunakan Edit untuk memperbaiki data atau role pengguna.',
          'Reset Password hanya bila pengguna benar-benar lupa password.',
          'Nonaktifkan akun yang sudah tidak bertugas, jangan dihapus.',
        ]}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard
          label="Total Anggota"
          value={total}
          hint="Seluruh akun terdaftar"
          icon={<Users className="size-4" />}
        />
        <KpiCard
          label="Akun Aktif"
          value={active}
          hint={`${total - active} akun nonaktif`}
          tone="positive"
          icon={<ShieldCheck className="size-4" />}
        />
        <KpiCard
          label="Admin Aktif"
          value={activeAdmins}
          hint="Minimal satu admin harus tetap aktif"
          tone="info"
          icon={<UserPlus className="size-4" />}
        />
      </div>

      {notice ? <Alert tone={notice.tone}>{notice.message}</Alert> : null}

      <Card>
        <CardHeader
          title="Daftar Anggota"
          description="Role global menentukan wewenang tulis di seluruh proyek; role proyek dapat diatur pada workspace masing-masing proyek."
          action={<Badge tone="neutral">{total} akun</Badge>}
        />
        <CardBody>
          <div className="matrix-scroll max-h-[640px] rounded-lg border border-slate-200">
            <table className="w-full min-w-[1020px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-100 text-left text-xs uppercase tracking-wide text-slate-700">
                  <th className="sticky top-0 z-10 bg-slate-100 px-3 py-2.5 font-bold">Nama</th>
                  <th className="sticky top-0 z-10 bg-slate-100 px-2 py-2.5 font-bold">Username</th>
                  <th className="sticky top-0 z-10 bg-slate-100 px-2 py-2.5 font-bold">Role Global</th>
                  <th className="sticky top-0 z-10 bg-slate-100 px-2 py-2.5 font-bold">Status</th>
                  <th className="sticky top-0 z-10 bg-slate-100 px-2 py-2.5 font-bold">
                    Proyek Diikuti
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-100 px-2 py-2.5 font-bold">Dibuat</th>
                  <th className="sticky top-0 z-10 bg-slate-100 px-3 py-2.5 text-right font-bold">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-600">
                      Belum ada pengguna terdaftar.
                    </td>
                  </tr>
                ) : (
                  users.map((user) => (
                    <tr
                      key={user.id}
                      className="border-b border-slate-100 last:border-0 odd:bg-white even:bg-slate-50/60 hover:bg-indigo-50/40"
                    >
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{user.name}</span>
                          {user.id === currentUserId ? <Badge tone="info">Anda</Badge> : null}
                        </div>
                        <span className="text-xs text-slate-600">
                          {user.email ?? 'Tanpa email'}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 font-mono text-slate-800">{user.username}</td>
                      <td className="px-2 py-2.5">
                        <RoleBadge role={user.role} title={roleLabel(user.role)} />
                      </td>
                      <td className="px-2 py-2.5">
                        <Badge tone={user.isActive ? 'success' : 'danger'} dot>
                          {user.isActive ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </td>
                      <td className="px-2 py-2.5 text-slate-700">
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
                      <td className="px-2 py-2.5 text-slate-700">{formatDate(user.createdAt)}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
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
                            className={user.isActive ? 'text-rose-700 hover:bg-rose-50' : undefined}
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

          <p className="mt-3 text-xs leading-relaxed text-slate-600">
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

      {notice ? (
        <Toast tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
      ) : null}
    </div>
  );
}
