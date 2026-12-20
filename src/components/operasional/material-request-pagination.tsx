import { Button } from '@/components/ui/button';
import { materialRequestPageRange } from '@/lib/operasional';

/** Kontrol pagination tabel FPB (maks. 10 baris per halaman). */
export function MaterialRequestPagination({
  page,
  pageSize,
  total,
  totalPages,
  onPageChange,
  disabled = false,
}: {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}) {
  const { from, to } = materialRequestPageRange(page, pageSize, total);
  const lastPage = Math.max(totalPages, 1);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
      <p className="text-xs text-slate-600" aria-live="polite">
        Menampilkan <strong>{from}</strong>–<strong>{to}</strong> dari{' '}
        <strong>{total}</strong> data
      </p>
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Sebelumnya
        </Button>
        <span className="px-2 text-xs font-semibold text-slate-700">
          Halaman {page} dari {lastPage}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Berikutnya
        </Button>
      </div>
    </div>
  );
}
