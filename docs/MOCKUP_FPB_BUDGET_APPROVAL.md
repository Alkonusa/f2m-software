# Mockup UI FPB, Budget Pool & Approval Berjenjang

Status: **prototipe localStorage** (diperbarui 2026-12-20). Bukan produksi.
Modul FPB produksi (`/operasional/fpb`) sudah memakai skema dan backend nyata;
mockup ini tinggal untuk eksplorasi tampilan tanpa menyentuh data asli.

## 1. Tujuan

Memvalidasi alur FPB + budget pool bersama PIC Proyek, QS, dan Direksi.
Mockup fokus pada dua pool:

- **Addendum (KT)** — budget kerja tambah.
- **Overbudget** — budget di luar kontrak.

## 2. Lokasi & berkas

- Route: `/operasional/fpb/mockup` (tautan **Mockup Budget** di halaman FPB).
- Shell: `AppShell` yang sudah ada, akses mengikuti `OPERASIONAL_ROLES`.
- Berkas:
  - `src/app/operasional/fpb/mockup/page.tsx`
  - `src/components/operasional/fpb-budget-mockup.tsx`
  - `src/components/operasional/fpb-budget-mockup-dialogs.tsx`
  - `src/components/operasional/fpb-budget-mockup-badges.tsx`
  - `src/components/operasional/fpb-budget-mockup-store.ts`
  - `src/components/operasional/__tests__/fpb-budget-mockup-store.test.ts`

## 3. Aturan yang disimulasikan

| Aspek | Aturan |
|---|---|
| Pool | Addendum dan Overbudget dipisah; tidak ada subsidi silang antar pool |
| Approval Addendum | QS → Direksi |
| Approval Overbudget | PIC Proyek → Direksi |
| Kewenangan | PIC/QS memverifikasi; Direksi keputusan akhir |
| Keputusan | Setujui, Tolak, Minta Klarifikasi |
| Penolakan | Tahap berikutnya menjadi `DIBATALKAN` |
| Klarifikasi | FPB berhenti sampai pengaju mengirim jawaban |
| Nomor Addendum | `{urut}/FPB-P/KT/{kode proyek}/ATI-SBY/{MM-yy}` |
| Nomor Overbudget | `{urut}/FPB-P/{kode proyek}/ATI-SBY/{MM-yy}` |
| Urutan nomor | Satu seri lintas pool; nomor terkunci saat FPB dibuat |

### Material

Material diambil dari **katalog Master Material (mock)** yang dikelola di layar
mockup (nama + UOM). UOM budget mengikuti katalog; tidak ada input material
bebas di baris budget.

### Volume, bukan harga

- Tidak ada harga di budget maupun FPB mockup.
- Ringkasan memakai qty per UOM.
- Kelebihan qty ditampilkan sebagai minus.
- Baris budget yang sudah dipakai FPB aktif menampilkan sisa, boleh negatif.

### Snapshot

Saat FPB dibuat, setiap baris menyimpan snapshot nama material, spesifikasi,
UOM, sisa qty saat itu, dan kelebihan qty. Perubahan budget sesudahnya tidak
mengubah FPB lama.

## 4. Penyimpanan

- Kunci: `f2m.fpb-budget-mockup.v1`.
- Bentuk: `{ version, projectCode, materials, budgets: { ADDENDUM, OVERBUDGET }, fpbs, counter }`.
- Dibaca/ditulis lewat external store (`useSyncExternalStore`).
- **Reset Mockup** menimpa state dengan state kosong.
- Belum ada data demo; katalog material dan budget diisi manual.

## 5. Skenario uji manual

1. Tambah material di **Master Material (mock)**, mis. `Semen` / `sak`.
2. Di tab Addendum, tambahkan baris budget: pilih Semen, qty 10.
3. Buat FPB qty 12 → baris kuning, kelebihan −2, status Diajukan.
4. Detail → Setujui sebagai QS → Setujui sebagai Direksi → FPB final.
5. Ulangi di Overbudget → PIC menyetujui → Direksi menyetujui.
6. Buat FPB lain lalu Tolak di tahap QS/PIC → tahap Direksi dibatalkan.
7. Buat FPB lalu Minta Klarifikasi → jawab dari dialog yang sama.
8. Hapus material dari katalog → baris budget lama tetap menyimpan snapshot.

## 6. Keputusan yang masih terbuka

1. Pool Kontrak dan rumus subsidi silang volume per UOM.
2. Apakah segmen `OB` perlu ditambahkan pada nomor Overbudget.
3. Apakah plafon pool disetujui sekali oleh Direksi atau per FPB.
4. Cakupan role QS (global atau anggota proyek) di modul produksi.
5. Kebijakan harga kosong di modul Estimasi sampai PO menjadi sumber harga.

## 7. Verifikasi 2026-12-20

- `npx tsc --noEmit` lulus.
- ESLint berkas terkait lulus.
- `npx vitest run` 60 berkas / 541 test lulus (9 test untuk store mockup).
- `npx next build` sukses.
