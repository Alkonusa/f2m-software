'use client';

import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';

interface ImportColumnHint {
  header: string;
  required: boolean;
  note?: string;
}

interface ImportRowError {
  row: number;
  column?: string;
  message: string;
}

interface ImportResult {
  entity: 'supplier' | 'material' | 'subcontractor';
  imported: number;
  total: number;
  errors: ImportRowError[];
}

export function MasterImportDialog({
  open,
  onClose,
  onImported,
  title,
  description,
  templateUrl,
  importUrl,
  columns,
}: {
  open: boolean;
  onClose: () => void;
  onImported: (message: string) => void;
  title: string;
  description: string;
  templateUrl: string;
  importUrl: string;
  columns: ImportColumnHint[];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<ImportRowError[]>([]);

  const close = () => {
    if (loading) return;
    setFile(null);
    setError(null);
    setRowErrors([]);
    if (inputRef.current) inputRef.current.value = '';
    onClose();
  };

  const onFileChange = (next: File | null) => {
    setFile(next);
    setError(null);
    setRowErrors([]);
  };

  const submit = async () => {
    if (loading) return;
    if (!file) {
      setError('Pilih file .xlsx atau .csv terlebih dahulu.');
      return;
    }

    setLoading(true);
    setError(null);
    setRowErrors([]);

    try {
      const form = new FormData();
      form.append('file', file);

      const response = await fetch(importUrl, { method: 'POST', body: form });
      const payload = (await response.json().catch(() => null)) as
        | { result?: ImportResult; error?: { message?: string } }
        | null;

      const result = payload?.result;
      if (!response.ok) {
        const errors = Array.isArray(result?.errors) ? result.errors : [];
        setRowErrors(errors);
        setError(
          payload?.error?.message ??
            (errors.length > 0
              ? `Impor gagal. ${errors.length} baris bermasalah. Perbaiki file lalu coba lagi.`
              : 'Gagal mengimpor data.'),
        );
        return;
      }

      const imported = result?.imported ?? 0;
      onImported(`Berhasil mengimpor ${imported} data.`);
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengimpor data.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      description={description}
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={close} disabled={loading}>
            Batal
          </Button>
          <Button
            type="button"
            onClick={() => void submit()}
            loading={loading}
            disabled={!file}
            leadingIcon={<Upload aria-hidden className="size-4" />}
          >
            Impor Data
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="danger" title="Impor gagal">{error}</Alert> : null}

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">Template impor</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Gunakan template agar nama kolom sesuai. Kolom <span className="font-semibold">kode</span> dibuat otomatis oleh sistem dan tidak perlu diisi.
              </p>
            </div>
            <a
              href={templateUrl}
              className="inline-flex shrink-0 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Download aria-hidden className="size-4" />
              Unduh Template
            </a>
          </div>
        </div>

        <div className="space-y-2">
          <label htmlFor="master-import-file" className="block text-sm font-medium text-slate-800">
            File CSV / Excel
          </label>
          <input
            ref={inputRef}
            id="master-import-file"
            type="file"
            accept=".xlsx,.csv"
            onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
            className="block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-slate-700 hover:file:bg-slate-200"
          />
          <p className="text-xs text-slate-600">
            Format: .xlsx atau .csv. Maksimal 500 baris data, 5 MB.
          </p>
          {file ? (
            <p className="flex items-center gap-2 text-xs text-slate-700">
              <FileSpreadsheet aria-hidden className="size-4 text-emerald-700" />
              <span className="font-medium">{file.name}</span>
              <span className="text-slate-500">({Math.max(1, Math.round(file.size / 1024))} KB)</span>
            </p>
          ) : null}
        </div>

        <div className="rounded-lg border border-slate-200">
          <div className="border-b border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">Kolom yang dibutuhkan</p>
          </div>
          <div className="max-h-48 overflow-auto px-3 py-2">
            <ul className="grid gap-1 text-xs text-slate-700 sm:grid-cols-2">
              {columns.map((column) => (
                <li key={column.header} className="flex gap-2">
                  <span className="font-mono text-slate-900">{column.header}</span>
                  <span className={column.required ? 'text-rose-700' : 'text-slate-500'}>
                    {column.required ? 'wajib' : 'opsional'}
                  </span>
                  {column.note ? <span className="text-slate-500">— {column.note}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {rowErrors.length > 0 ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
            <p className="text-sm font-semibold text-rose-900">Detail error ({rowErrors.length})</p>
            <ul className="mt-2 max-h-48 space-y-1 overflow-auto text-xs text-rose-800">
              {rowErrors.slice(0, 50).map((item, index) => (
                <li key={`${item.row}-${item.column ?? 'row'}-${index}`}>
                  <span className="font-semibold">Baris {item.row}</span>
                  {item.column ? <span> ({item.column})</span> : null}
                  <span>: {item.message}</span>
                </li>
              ))}
              {rowErrors.length > 50 ? (
                <li className="font-medium">... dan {rowErrors.length - 50} error lainnya.</li>
              ) : null}
            </ul>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
