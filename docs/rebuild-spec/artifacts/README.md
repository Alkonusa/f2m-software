# Artefak Golden

Letakkan berkas bukti di folder ini **sebelum** rebuild dimulai. Artefak dipakai untuk membandingkan hasil rebuild dengan sistem baseline, karena tidak semua perilaku dapat ditangkap test otomatis.

## Berkas wajib

| Berkas | Cara memperoleh | Dipakai untuk |
| --- | --- | --- |
| `database.dump` | `pg_dump` database hasil seeder demo: `pg_dump -Fc -d "$DATABASE_URL" -f artifacts/database.dump` | Membandingkan isi data awal |
| `package-lock.json` | Salin dari root repo | Mengunci versi dependensi |
| `schema.prisma` | Salin `prisma/schema.prisma` | Pembanding model data |
| `test-results-baseline.txt` | `npx vitest run > artifacts/test-results-baseline.txt` | Jumlah file/test baseline |
| `tsc-baseline.txt` | `npx tsc --noEmit` (kosong = lulus) | Typecheck baseline |
| `build-baseline.txt` | `npx next build` | Build baseline |
| `export-proyek.xlsx` | Workspace proyek → Export Excel | Pembanding laporan proyek |
| `export-finance-po.xlsx` | `/finance/po` → Export Excel | Pembanding 2 sheet PO + Termin |
| `export-finance-tagihan.xlsx` | `/finance/tagihan` → Export Excel | Pembanding laporan tagihan |
| `snapshot-contoh.json` | Buka Snapshot di tab Tutup Periode, salin payload JSON | Pembanding payload beku |

## Screenshot (`screenshots/`)

Penamaan: `<role>-<halaman>[-<tab>][-<dialog>].png`, contoh `keuangan-proyek-cashflow.png`, `admin-master-supplier-dialog.png`.

Minimal per role (`admin`, `direksi`, `pic`, `pm`, `purchasing`, `keuangan`, `estimator`, `qs`):

- Halaman utama yang dapat diakses role tersebut.
- Workspace proyek: kelima tab (bila terlihat).
- Finance PO/Tagihan, Master, Estimasi, Operasional FPB, Purchasing PO sesuai akses.
- Satu dialog form per modul, termasuk state error validasi.

## Aturan

- Artefak dibuat dari baseline yang sama (`00-baseline.md`) dan tidak boleh diubah setelahnya.
- Jangan menaruh rahasia (password asli, `AUTH_SECRET`, `CRON_SECRET`, kredensial database) di folder ini.
- Berkas biner besar (dump, xlsx, gambar) disimpan di penyimpanan tim, bukan di git; folder ini memuat daftar dan versi/link-nya.
- Setiap artefak dicatat di tabel `00-baseline.md` bagian "Artefak golden".
