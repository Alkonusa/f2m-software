"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import {
  buildMasterUrl,
  type MasterFilters,
  type MasterTabKey,
} from "@/lib/master";

/**
 * State filter/pagination Master Data berbasis URL.
 *
 * - Pencarian di-debounce 1000 ms lalu `router.replace` (tidak membanjiri server).
 * - Filter berubah selalu mereset halaman ke 1.
 * - Pagination memakai `router.push` agar tombol back berfungsi.
 */
export function useMasterQuery(tab: MasterTabKey, filters: MasterFilters) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const { q: urlQuery, status, category, page } = filters;
  const [search, setSearch] = useState(urlQuery);
  const [syncedQuery, setSyncedQuery] = useState(urlQuery);

  // Pola React resmi: sesuaikan state saat props (URL) berubah, tanpa effect.
  if (urlQuery !== syncedQuery) {
    setSyncedQuery(urlQuery);
    setSearch(urlQuery);
  }

  const navigate = (
    next: Partial<MasterFilters>,
    mode: "push" | "replace" = "replace",
  ): void => {
    const url = buildMasterUrl(tab, { ...filters, ...next });

    startTransition(() => {
      if (mode === "push") {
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
      const url = buildMasterUrl(tab, {
        q: search,
        status,
        category,
        page: 1,
      });

      startTransition(() => router.replace(url));
    }, 1000);

    return () => clearTimeout(timer);
  }, [search, urlQuery, status, category, page, tab, router]);

  return {
    search,
    setSearch,
    isPending,
    setStatus: (value: string) =>
      navigate({ q: search, status: value, page: 1 }),
    setCategory: (value: string) =>
      navigate({ q: search, category: value, page: 1 }),
    goToPage: (value: number) => navigate({ q: search, page: value }, "push"),
  };
}
