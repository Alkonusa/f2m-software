'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage, fieldErrorMessage } from '@/lib/api';
import type { AdminUserDTO } from '@/lib/dto';
import { ROLE_DESCRIPTIONS, ROLE_LABELS, type Role } from '@/lib/roles';

const ROLES: Role[] = [
  'ADMIN',
  'DIREKSI',
  'ESTIMATOR',
  'PIC_PROYEK',
  'QS',
  'PM_PROYEK',
  'PURCHASING',
  'KEUANGAN',
  'ACCOUNTING',
  'ADMIN_PROYEK',
];

interface FormState {
  name: string;
  username: string;
  password: string;
  role: Role;
  isActive: boolean;
}

function stateFor(user: AdminUserDTO | null): FormState {
  return {
    name: user?.name ?? '',
    username: user?.username ?? '',
    password: '',
    role: user?.role ?? 'PIC_PROYEK',
    isActive: user?.isActive ?? true,
  };
}

export function UserDialog({
  open,
  user,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** `null` berarti mode tambah anggota baru. */
  user: AdminUserDTO | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const isEdit = user !== null;
  const [form, setForm] = useState<FormState>(() => stateFor(user));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const update = <Key extends keyof FormState>(key: Key, value: FormState[Key]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (loading) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (isEdit) {
        await apiRequest(`/api/admin/users/${user.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: form.name.trim(),
            username: form.username.trim(),
            role: form.role,
            isActive: form.isActive,
            ...(form.password === '' ? {} : { password: form.password }),
          }),
        });

        onSaved(`Data anggota "${form.username.trim()}" berhasil diperbarui.`);
      } else {
        await apiRequest('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify({
            name: form.name.trim(),
            username: form.username.trim(),
            password: form.password,
            role: form.role,
          }),
        });

        onSaved(`Anggota baru "${form.username.trim()}" berhasil ditambahkan.`);
      }

      onClose();
      router.refresh();
    } catch (caught) {
      setError(caught);
      toast('danger', errorMessage(caught));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={isEdit ? 'Ubah Anggota' : 'Tambah Anggota'}
      description={
        isEdit
          ? 'Perbarui identitas, role global, status aktif, atau reset password anggota.'
          : 'Cukup isi Nama Lengkap, Username, Password, dan Role Global.'
      }
    >
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <Alert tone="danger" title={isEdit ? 'Gagal memperbarui anggota' : 'Gagal menambah anggota'}>
            {errorMessage(error)}
          </Alert>
        ) : null}

        <Field label="Nama Lengkap" htmlFor="user-name" required error={fieldErrorMessage(error, 'name')}>
          <Input
            id="user-name"
            name="name"
            autoComplete="name"
            placeholder="mis. Budi Santoso"
            value={form.name}
            onChange={(event) => update('name', event.target.value)}
            required
          />
        </Field>

        <Field
          label="Username"
          htmlFor="user-username"
          required
          hint="3–32 karakter, huruf kecil/angka/titik/garis bawah/tanda hubung. Dipakai untuk login."
          error={fieldErrorMessage(error, 'username')}
        >
          <Input
            id="user-username"
            name="username"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="mis. budi.santoso"
            value={form.username}
            onChange={(event) => update('username', event.target.value)}
            required
          />
        </Field>

        <Field
          label={isEdit ? 'Reset Password' : 'Password'}
          htmlFor="user-password"
          required={!isEdit}
          hint={isEdit ? 'Kosongkan bila tidak ingin mereset password.' : 'Minimal 8 karakter.'}
          error={fieldErrorMessage(error, 'password')}
        >
          <Input
            id="user-password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="••••••••"
            value={form.password}
            onChange={(event) => update('password', event.target.value)}
            required={!isEdit}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Role Global" required error={fieldErrorMessage(error, 'role')}>
            <Select
              value={form.role}
              onChange={(event) => update('role', event.target.value as Role)}
            >
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]} ({role})
                </option>
              ))}
            </Select>
          </Field>

          {isEdit ? (
            <Field label="Status Akun" hint="Akun nonaktif tidak dapat login.">
              <label className="flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="size-4 accent-indigo-600"
                  checked={form.isActive}
                  onChange={(event) => update('isActive', event.target.checked)}
                />
                {form.isActive ? 'Aktif' : 'Nonaktif'}
              </label>
            </Field>
          ) : null}
        </div>

        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
          {ROLE_DESCRIPTIONS[form.role]}
        </p>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button type="submit" loading={loading}>
            {isEdit ? 'Simpan Perubahan' : 'Tambahkan Anggota'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
