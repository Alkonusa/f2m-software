'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { apiRequest } from '@/lib/api';

export function LogoutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleLogout = async () => {
    setLoading(true);

    try {
      await apiRequest<undefined>('/api/auth/logout', { method: 'POST' });
    } catch {
      // Sesi lokal tetap dibersihkan walau permintaan logout gagal.
    } finally {
      router.replace('/login');
      router.refresh();
    }
  };

  return (
    <Button variant="outline" size="sm" onClick={handleLogout} loading={loading}>
      Keluar
    </Button>
  );
}
