'use client';

import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';

export interface PoConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
}

export function PoConfirmDialog({
  request,
  onCancel,
  onConfirm,
}: {
  request: PoConfirmRequest | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      open={request !== null}
      onClose={onCancel}
      title={request?.title ?? 'Konfirmasi'}
      description="Tindakan ini akan diterapkan pada PO yang sedang dibuka."
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onCancel}>
            Batal
          </Button>
          <Button
            variant={request?.tone === 'primary' ? 'primary' : 'danger'}
            onClick={onConfirm}
          >
            {request?.confirmLabel ?? 'Lanjutkan'}
          </Button>
        </>
      }
    >
      <p className="text-sm leading-relaxed text-slate-700">{request?.message}</p>
    </Modal>
  );
}
