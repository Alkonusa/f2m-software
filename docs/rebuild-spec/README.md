# Rebuild Spec F2M Schedule MOS & Cash Flow

Paket dokumentasi untuk **membangun ulang sistem F2M dari nol** dengan alur dan perilaku yang sama persis, tanpa melihat implementasi aslinya.

**Status:** snapshot · **Diperbarui:** 2026-12-23

## Cara memakai paket ini

1. Baca `00-baseline.md` untuk versi, perintah, dan kriteria paritas.
2. Pahami produk lewat `01-product.md`, lalu arsitektur lewat `02-architecture.md`.
3. Implementasikan model data dari `03-data-model.md`, endpoint dari `04-api-contract.md`, perhitungan dari `05-business-rules.md`, alur status dari `06-state-machines.md`, dan otorisasi dari `07-rbac.md`.
4. Bangun antarmuka mengikuti `08-ui-flows.md`.
5. Siapkan lingkungan dan deployment dari `09-operations.md`.
6. Nyatakan selesai hanya jika seluruh poin di `10-acceptance.md` lulus.

## Isi folder

| Berkas | Isi |
| --- | --- |
| `00-baseline.md` | Baseline yang dibekukan: versi, akun demo, angka uji, artefak |
| `01-product.md` | Tujuan produk, aktor, modul, dan alur end-to-end |
| `02-architecture.md` | Stack, lapisan, struktur folder, siklus request, konvensi kode |
| `03-data-model.md` | ERD 30 model, relasi, enum, invarian data |
| `04-api-contract.md` | Seluruh endpoint HTTP beserta payload dan respons |
| `05-business-rules.md` | Rumus Cash In, termin/CQ, billing, PO, portofolio, FPB |
| `06-state-machines.md` | Transisi status dan rantai approval per modul |
| `07-rbac.md` | Matriks role global, role proyek, aksi, dan field |
| `08-ui-flows.md` | Peta halaman, tab, dialog, validasi, dan umpan balik per role |
| `09-operations.md` | Environment, seed, Docker, cron, timezone, keamanan |
| `10-acceptance.md` | Checklist paritas rebuild |
| `artifacts/` | Artefak golden (Excel, Snapshot JSON, screenshot) yang harus diisi sebelum rebuild dimulai |

## Prinsip

- **Spec ini adalah acuan perilaku, kode lama bukan.** Agent pelaksana tidak perlu dan tidak boleh menyalin implementasi lama.
- **Test suite adalah acceptance contract.** Test yang sudah ada dijalankan terhadap hasil rebuild; jumlah dan perilaku yang diuji tidak boleh berkurang.
- **Angka uang tidak boleh dibulatkan ulang di tempat lain.** Semua perhitungan memakai `decimal.js` dengan presisi `Decimal(18,2)` untuk Rupiah.
- **Bila spec ambigu, berhenti dan tanyakan.** Jangan menebak; catat pertanyaan pada `10-acceptance.md` bagian "Pertanyaan terbuka".
