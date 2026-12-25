'use client';

import { useEffect, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';

export function PoRejectDialog({
  open,
  poNumber,
  saving,
  error,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  poNumber: string | null;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason('');
      setLocalError(null);
    }
  }, [open]);

  const confirm = () => {
    if (saving) return;
    if (!reason.trim()) {
      setLocalError('Alasan penolakan wajib diisi.');
      return;
    }
    onConfirm(reason.trim());
  };

  return (
    <Modal
      open={open}
      onClose={onCancel}
      title="Tolak Purchase Order"
      description={poNumber ? `PO ${poNumber} akan berstatus DITOLAK dan dapat direvisi Purchasing.` : undefined}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onCancel} disabled={saving}>
            Batal
          </Button>
          <Button variant="danger" onClick={confirm} disabled={saving}>
            {saving ? 'Memproses...' : 'Tolak'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? (
          <Alert tone="danger" title="Gagal menolak PO">
            {error}
          </Alert>
        ) : null}
        <Field label="Alasan penolakan" required error={localError ?? undefined}>
          <Textarea
            placeholder="Tulis alasan penolakan..."
            value={reason}
            disabled={saving}
            onChange={(event) => {
              setReason(event.target.value);
              if (localError) setLocalError(null);
            }}
          />
        </Field>
      </div>
    </Modal>
  );
}
