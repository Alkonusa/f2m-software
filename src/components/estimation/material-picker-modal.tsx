'use client';

import { useEffect, useMemo, useState } from 'react';

import type { MaterialOptionDTO } from '@/lib/dto';
import { apiRequest, errorMessage } from '@/lib/api';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';

/**
 * Pemilih material berbasis checkbox untuk modul Estimasi.
 *
 * Sumber satu-satunya adalah Master Material (maks. 15 hasil per pencarian).
 * Tidak ada input material manual di sini; material baru dibuat lewat Master.
 */
export function MaterialPickerModal({
  open,
  onClose,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (materials: MaterialOptionDTO[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [materials, setMaterials] = useState<MaterialOptionDTO[]>([]);
  const [selected, setSelected] = useState<Map<string, MaterialOptionDTO>>(new Map());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    setQuery('');
    setDebouncedQuery('');
    setSelected(new Map());
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);

    return () => clearTimeout(timer);
  }, [query, open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    apiRequest<{ materials: MaterialOptionDTO[] }>(
      `/api/master/materials/options?q=${encodeURIComponent(debouncedQuery)}`,
    )
      .then((response) => {
        if (active) {
          setMaterials(response.materials);
        }
      })
      .catch((fetchError: unknown) => {
        if (active) {
          setMaterials([]);
          setError(errorMessage(fetchError));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [open, debouncedQuery]);

  const selectedMaterials = useMemo(() => [...selected.values()], [selected]);

  function toggle(material: MaterialOptionDTO): void {
    setSelected((current) => {
      const next = new Map(current);

      if (next.has(material.id)) {
        next.delete(material.id);
      } else {
        next.set(material.id, material);
      }

      return next;
    });
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tambah Material dari Master"
      description="Centang satu atau lebih material. QTY, tarikan, dan harga satuan diisi setelah baris ditambahkan."
      size="lg"
      footer={
        <>
          <Button variant="outline" type="button" onClick={onClose}>
            Batal
          </Button>
          <Button
            type="button"
            onClick={() => onConfirm(selectedMaterials)}
            disabled={selected.size === 0 || loading}
          >
            {selected.size === 0 ? 'Tambahkan Material' : `Tambahkan ${selected.size} Material`}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Input
          type="search"
          placeholder="Cari nama atau kode material…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Cari material"
          autoFocus
        />

        {error ? (
          <Alert tone="danger" title="Gagal memuat material">
            {error}
          </Alert>
        ) : null}

        <div className="max-h-[340px] space-y-1.5 overflow-y-auto pr-1">
          {loading ? (
            <p className="px-1 py-6 text-center text-sm text-slate-500">Memuat material…</p>
          ) : materials.length === 0 ? (
            <p className="px-1 py-6 text-center text-sm text-slate-500">
              Tidak ada material yang cocok. Material baru ditambahkan lewat Master Data → Material.
            </p>
          ) : (
            materials.map((material) => {
              const checked = selected.has(material.id);

              return (
                <label
                  key={material.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 transition ${
                    checked
                      ? 'border-indigo-300 bg-indigo-50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="mt-1 size-4 accent-indigo-600"
                    checked={checked}
                    onChange={() => toggle(material)}
                    aria-label={`Pilih material ${material.name}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900">
                      {material.name}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {material.code} • {material.unit} •{' '}
                      {material.category === 'UTAMA' ? 'Material Utama' : 'Material Bantu'}
                    </span>
                  </span>
                </label>
              );
            })
          )}
        </div>

        <p className="text-xs text-slate-500">
          Maksimal 15 material ditampilkan per pencarian. Gunakan kata kunci untuk mempersempit.
        </p>
      </div>
    </Modal>
  );
}
