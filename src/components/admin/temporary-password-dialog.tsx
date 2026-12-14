'use client';

import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';

/**
 * Menampilkan password sementara hasil reset Admin. Password hanya dikirim
 * sekali oleh server; dialog ini tidak pernah menerima password lama.
 */
export function TemporaryPasswordDialog({
  open,
  username,
  temporaryPassword,
  onClose,
}: {
  open: boolean;
  username: string;
  temporaryPassword: string;
  onClose: () => void;
}) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const copyPassword = async () => {
    try {
      await navigator.clipboard.writeText(temporaryPassword);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Password Sementara"
      description={`Password akun @${username} telah direset.`}
      footer={
        <Button variant="outline" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      <div className="space-y-3">
        <Alert tone="warning" title="Salin sekarang">
          Password sementara hanya ditampilkan satu kali dan tidak dapat dilihat lagi setelah
          dialog ini ditutup.
        </Alert>

        <div>
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Password sementara
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 select-all rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-sm tracking-wider text-slate-900">
              {temporaryPassword}
            </code>
            <Button variant="outline" size="sm" onClick={() => void copyPassword()}>
              {copyState === 'copied' ? 'Tersalin ✓' : 'Salin Password'}
            </Button>
          </div>
          {copyState === 'failed' ? (
            <p className="mt-1 text-[11px] font-medium text-rose-600">
              Penyalinan otomatis gagal — pilih dan salin teks secara manual.
            </p>
          ) : null}
        </div>

        <p className="text-[11px] leading-relaxed text-slate-500">
          Sampaikan password ini kepada pengguna melalui saluran yang aman. Minta pengguna segera
          login, lalu menggantinya melalui menu{' '}
          <span className="font-semibold">Ganti Password</span> di header.
        </p>
      </div>
    </Modal>
  );
}
