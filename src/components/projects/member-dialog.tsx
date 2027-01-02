'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Select } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage } from '@/lib/api';
import type { AssignableUserDTO } from '@/lib/dto';
import { ROLE_LABELS, type Role } from '@/lib/roles';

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

export function MemberDialog({
  open,
  onClose,
  projectId,
  users,
  existingUserIds,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  users: AssignableUserDTO[];
  existingUserIds: string[];
  onSaved?: (message: string) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const candidates = users.filter((user) => !existingUserIds.includes(user.id));
  const [userId, setUserId] = useState(candidates[0]?.id ?? '');
  const [projectRole, setProjectRole] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    setError(null);
    setLoading(false);

    if (open) {
      const firstCandidate = users.find((user) => !existingUserIds.includes(user.id));
      setUserId(firstCandidate?.id ?? '');
      setProjectRole('');
    }
    // Reset state hanya ketika modal dibuka/ditutup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (loading) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await apiRequest(`/api/projects/${projectId}/members`, {
        method: 'POST',
        body: JSON.stringify({
          userId,
          projectRole: projectRole === '' ? null : projectRole,
        }),
      });

      onSaved?.('Anggota proyek berhasil ditambahkan.');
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
      size="sm"
      title="Tambah Anggota Proyek"
      description="Anggota hanya dapat mengakses proyek yang ditugaskan kepadanya."
    >
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <Alert tone="danger" title="Gagal menambah anggota">
            {errorMessage(error)}
          </Alert>
        ) : null}

        {candidates.length === 0 ? (
          <Alert tone="info">
            Seluruh pengguna aktif sudah menjadi anggota proyek ini.
          </Alert>
        ) : (
          <>
            <Field label="Pengguna" required>
              <Select value={userId} onChange={(event) => setUserId(event.target.value)}>
                {candidates.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name} — @{user.username} ({user.role})
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Peran dalam Proyek"
              hint="Kosongkan untuk memakai role global pengguna."
            >
              <Select value={projectRole} onChange={(event) => setProjectRole(event.target.value)}>
                <option value="">— role global —</option>
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]} ({role})
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button
            type="submit"
            loading={loading}
            disabled={candidates.length === 0 || !userId}
          >
            Tambahkan
          </Button>
        </div>
      </form>
    </Modal>
  );
}
