# Mockup UI FPB, Budget Pool & Approval Berjenjang

> **Status 2026-12-21: digantikan.** Mockup localStorage dan route
> `/operasional/fpb/mockup` sudah dihapus. FPB Addendum/Overbudget kini modul
> database di `/operasional/fpb/addendum` dan `/operasional/fpb/overbudget`;
> lihat `docs/FPB_ADDENDUM_OVERBUDGET.md`. Isi di bawah hanya riwayat.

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

Material diambil dari **Master Material** sungguhan melalui
`GET /api/master/materials/options?q=` (pencarian, maksimal 15 hasil). Tidak ada
katalog mock maupun input material bebas di baris budget; UOM baris mengikuti
`unit` master. Endpoint tersebut masih khusus `ADMIN`, sehingga hanya ADMIN yang
dapat memilih material di mockup; role lain tetap bisa melihat dan menghapus
baris budget yang sudah ada.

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
- Bentuk: `{ version, projectCode, budgets: { ADDENDUM, OVERBUDGET }, fpbs, counter }`.
- Key `materials` pada data lama diabaikan saat dimuat; snapshot nama/UOM di baris
  budget dan FPB tetap dipertahankan.
- Dibaca/ditulis lewat external store (`useSyncExternalStore`).
- **Reset Mockup** menimpa state dengan state kosong.
- Belum ada data demo; baris budget diisi manual setelah memilih material dari
  Master Material.

## 5. Skenario uji manual

1. Sebagai ADMIN, buka tab Addendum lalu klik **Tambah Material** → pilih
   material dari Master Material (mis. `Semen` / `sak`), isi qty 10.
2. Buat FPB qty 12 → baris kuning, kelebihan −2, status Diajukan.
3. Detail → Setujui sebagai QS → Setujui sebagai Direksi → FPB final.
4. Ulangi di Overbudget → PIC menyetujui → Direksi menyetujui.
5. Buat FPB lain lalu Tolak di tahap QS/PIC → tahap Direksi dibatalkan.
6. Buat FPB lalu Minta Klarifikasi → jawab dari dialog yang sama.
7. Ganti material pada baris budget → FPB lama tetap menyimpan snapshot.
8. Masuk sebagai DIREKSI/QS/PIC → tombol pemilihan material nonaktif, baris
   budget lama tetap tampil.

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

## 8. Perubahan 2026-12-21: Material dari Master Material

- Katalog mock (`MockMaterial`, `MockState.materials`, form tambah/hapus) dihapus
  dari store dan layar mockup.
- Kolom Material pada tabel budget memakai `MockMaterialPickerModal`
  (`fpb-budget-mockup-dialogs.tsx`): pencarian debounce 300 ms ke
  `GET /api/master/materials/options?q=`, lalu satu material dipilih per baris.
- Tombol **Tambah Material** langsung membuka picker; baris dibuat setelah
  material dipilih.
- `page.tsx` meneruskan `userRole`; pemilihan material hanya aktif untuk ADMIN
  sesuai RBAC endpoint saat ini. Role lain mendapat catatan informatif.
- Verifikasi 2026-12-21: `npx tsc --noEmit` lulus; `npx vitest run` 60 berkas /
  541 test lulus; `npx next build` sukses.

## 9. Pengangkatan ke Skema Produksi (2026-12-21)

- Entitas baru `BudgetPool` (`budget_pools`) ditambahkan ke
  `prisma/schema.prisma` untuk menyimpan identitas pool yang di mockup ada di
  `budgets[pool]` (`code`, `sourceReference`). Satu proyek boleh punya banyak
  pool per jenis dengan unique `[projectId, kind, code]`.
- Pemetaan konsep mockup lainnya sudah tersedia di produksi: katalog material →
  `MaterialMaster`; baris budget → `EstimationBudgetItem`; FPB, item, dan tahap
  approval → `MaterialRequest`, `MaterialRequestItem`,
  `MaterialRequestApproval`; counter nomor → `OperationalDocumentCounter`.
- Belum diangkat: relasi pool ke header Estimasi/FPB, plafon pool, approval
  plafon, dan impor data localStorage lama. Mockup tetap berfungsi sebagai
  prototipe sampai UI pool produksi dibuat.
