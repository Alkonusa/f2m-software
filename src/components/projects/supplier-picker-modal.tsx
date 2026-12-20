"use client";

import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { apiRequest, errorMessage } from "@/lib/api";
import type { SupplierOptionDTO } from "@/lib/dto";

const SEARCH_DEBOUNCE_MS = 300;

/**
 * Modal pemilih supplier untuk dialog PO. Daftar hanya muncul setelah user
 * mengetik (maks. 5 hasil dari server) dan tiap baris hanya menampilkan nama
 * supplier + tombol Tambah. Sumber data murni dari master supplier yang sudah ada.
 */
export function SupplierPickerModal({
  open,
  currentSupplierName,
  onSelect,
  onClear,
  onClose,
}: {
  open: boolean;
  currentSupplierName: string;
  onSelect: (name: string) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<SupplierOptionDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const keyword = search.trim();
  const currentName = currentSupplierName.trim();

  // Reset seluruh state setiap kali modal dibuka.
  useEffect(() => {
    if (!open) return;
    setSearch("");
    setResults([]);
    setLoading(false);
    setError(null);
  }, [open]);

  // Cari supplier setelah user berhenti mengetik; hasil usang diabaikan.
  useEffect(() => {
    if (!open) return;

    if (keyword === "") {
      setResults([]);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(() => {
      void apiRequest<{ items: SupplierOptionDTO[] }>(
        `/api/master/suppliers/options?q=${encodeURIComponent(keyword)}`,
      )
        .then((response) => {
          if (cancelled) return;
          setResults(response.items);
        })
        .catch((caught: unknown) => {
          if (cancelled) return;
          setResults([]);
          setError(caught);
        })
        .finally(() => {
          if (cancelled) return;
          setLoading(false);
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, keyword]);

  const selectSupplier = (name: string) => {
    onSelect(name);
    onClose();
  };

  const clearSupplier = () => {
    onClear();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Pilih Supplier"
      description="Ketik nama supplier untuk mencari data master supplier."
    >
      <div className="space-y-3">
        <Input
          aria-label="Cari supplier"
          placeholder="Ketik nama supplier..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          maxLength={150}
          autoFocus
        />

        {error ? (
          <Alert tone="danger" title="Gagal memuat supplier">
            {errorMessage(error)}
          </Alert>
        ) : null}

        {keyword !== "" ? (
          <div className="space-y-2" aria-live="polite">
            {loading ? (
              <p role="status" className="text-sm text-slate-600">
                Mencari supplier...
              </p>
            ) : null}

            {!loading && !error && results.length > 0 ? (
              <ul className="space-y-2">
                {results.map((item) => {
                  const selected = item.name === currentName;
                  return (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2"
                    >
                      <span className="min-w-0 truncate text-sm text-slate-900">
                        {item.name}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={selected}
                        aria-label={
                          selected
                            ? `${item.name} sudah dipilih`
                            : `Tambah ${item.name}`
                        }
                        onClick={() => selectSupplier(item.name)}
                      >
                        {selected ? "Dipilih" : "Tambah"}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {!loading && !error && results.length === 0 ? (
              <p className="text-sm text-slate-600">
                Supplier tidak ditemukan di master supplier.
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-slate-600">
            Supplier diambil dari Master Supplier. Ketik nama untuk mencari.
          </p>
        )}

        {currentName !== "" ? (
          <div className="flex justify-end border-t border-slate-100 pt-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearSupplier}
            >
              Kosongkan Supplier
            </Button>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
