'use client';

import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage, fieldErrorMessage } from '@/lib/api';

interface FormState {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

const EMPTY_FORM: FormState = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
};

/** Tombol header untuk mengganti password akun yang sedang login. */
export function ChangePasswordButton() {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const openDialog = () => {
    setForm(EMPTY_FORM);
    setError(null);
    setSuccess(null);
    setOpen(true);
  };

  const closeDialog = () => {
    setOpen(false);
  };

  const update = <Key extends keyof FormState>(key: Key, value: FormState[Key]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (form.newPassword.length < 8) {
      const validationError = new Error('Password baru minimal 8 karakter.');
      setError(validationError);
      toast('danger', validationError.message);
      return;
    }

    if (form.newPassword !== form.confirmPassword) {
      const validationError = new Error('Konfirmasi password baru tidak cocok.');
      setError(validationError);
      toast('danger', validationError.message);
      return;
    }

    if (form.currentPassword === form.newPassword) {
      const validationError = new Error('Password baru harus berbeda dari password saat ini.');
      setError(validationError);
      toast('danger', validationError.message);
      return;
    }

    setLoading(true);

    try {
      await apiRequest('/api/auth/password', {
        method: 'PATCH',
        body: JSON.stringify({
          currentPassword: form.currentPassword,
          newPassword: form.newPassword,
        }),
      });

      setForm(EMPTY_FORM);
      const message = 'Password berhasil diubah. Gunakan password baru pada login berikutnya.';
      setSuccess(message);
      toast('success', 'Password berhasil diubah.');
    } catch (caught) {
      setError(caught);
      toast('danger', errorMessage(caught));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={openDialog}>
        Ganti Password
      </Button>

      <Modal
        open={open}
        onClose={closeDialog}
        size="sm"
        title="Ganti Password"
        description="Verifikasi password saat ini, lalu tentukan password baru."
      >
        <form onSubmit={submit} className="space-y-3">
          {success ? <Alert tone="success">{success}</Alert> : null}
          {error ? <Alert tone="danger">{errorMessage(error)}</Alert> : null}

          <Field
            label="Password Saat Ini"
            htmlFor="current-password"
            required
            error={fieldErrorMessage(error, 'currentPassword')}
          >
            <Input
              id="current-password"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={form.currentPassword}
              onChange={(event) => update('currentPassword', event.target.value)}
              required
            />
          </Field>

          <Field
            label="Password Baru"
            htmlFor="new-password"
            required
            hint="Minimal 8 karakter dan berbeda dari password saat ini."
            error={fieldErrorMessage(error, 'newPassword')}
          >
            <Input
              id="new-password"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={form.newPassword}
              onChange={(event) => update('newPassword', event.target.value)}
              required
            />
          </Field>

          <Field
            label="Konfirmasi Password Baru"
            htmlFor="confirm-password"
            required
            error={fieldErrorMessage(error, 'confirmPassword')}
          >
            <Input
              id="confirm-password"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={form.confirmPassword}
              onChange={(event) => update('confirmPassword', event.target.value)}
              required
            />
          </Field>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <Button type="button" variant="outline" onClick={closeDialog} disabled={loading}>
              Tutup
            </Button>
            <Button type="submit" loading={loading}>
              Simpan Password
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
