'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';

import {
  buildMaterialRequestUrl,
  type MaterialRequestFilters,
} from '@/lib/operasional';

/**
 * State filter/pagination FPB berbasis URL.
 *
 * - Pencarian di-debounce 300 ms lalu `router.replace`.
 * - Perubahan filter mereset halaman ke 1.
 * - Pagination memakai `router.push` agar tombol back berfungsi.
 */
export function useMaterialRequestQuery(filters: MaterialRequestFilters) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const { q: urlQuery, type, status, projectId, page } = filters;
  const [search, setSearch] = useState(urlQuery);
  const [syncedQuery, setSyncedQuery] = useState(urlQuery);

  // Pola React resmi: sesuaikan state saat props (URL) berubah, tanpa effect.
  if (urlQuery !== syncedQuery) {
    setSyncedQuery(urlQuery);
    setSearch(urlQuery);
  }

  const navigate = (
    next: Partial<MaterialRequestFilters>,
    mode: 'push' | 'replace' = 'replace',
  ): void => {
    const url = buildMaterialRequestUrl({ ...filters, ...next });

    startTransition(() => {
      if (mode === 'push') {
        router.push(url);
      } else {
        router.replace(url);
      }
    });
  };

  useEffect(() => {
    if (search === urlQuery) {
      return;
    }

    const timer = setTimeout(() => {
      startTransition(() => {
        router.replace(
          buildMaterialRequestUrl({ q: search, type, status, projectId, page: 1 }),
        );
      });
    }, 300);

    return () => clearTimeout(timer);
  }, [search, urlQuery, type, status, projectId, page, router]);

  return {
    search,
    setSearch,
    isPending,
    setType: (value: string) => navigate({ q: search, type: value, page: 1 }),
    setStatus: (value: string) => navigate({ q: search, status: value, page: 1 }),
    setProjectId: (value: string) => navigate({ q: search, projectId: value, page: 1 }),
    goToPage: (value: number) => navigate({ q: search, page: value }, 'push'),
  };
}
