# 10 — Kriteria Penerimaan Rebuild

Rebuild dinyatakan selesai hanya jika **seluruh gate di bawah lulus**. Setiap gate harus dibuktikan dengan perintah atau artefak, bukan pernyataan lisan.

## Gate 0 — Fondasi

- [ ] `package-lock.json`, versi Node, dan `prisma/schema.prisma` sama dengan baseline (`00-baseline.md`).
- [ ] `npx prisma validate` lulus.
- [ ] `npx tsc --noEmit` lulus tanpa error.
- [ ] `npx next build` sukses.

## Gate 1 — Test suite

- [ ] `npx vitest run`: minimal **67 file** dan **586 test** lulus.
- [ ] Tidak ada test yang dihapus, di-`skip`, atau assertion-nya dilemahkan.
- [ ] Test `purity.test.ts` lulus: `src/core/engine` tidak mengimpor React/Next/Prisma/I/O.
- [ ] Test engine untuk seluruh modul di `05-business-rules.md` lulus.

## Gate 2 — Model data

- [ ] 30 model dan 19 enum ada dengan nama dan field yang sama.
- [ ] Unique constraint kunci ada: `ProjectMember(projectId,userId)`, `Contract(projectId,type,name)`, `MonthlyProgressPlan(contractId,periodYear,periodMonth)`, `MonthlyProgressRealization(contractId,periodYear,periodMonth)`, `PurchaseOrderItem.purchaseOrderId`, `PurchaseOrder.poNumber`, `EstimationBudgetHeader(projectId,kodeBudget)`, `EstimationBudgetItem(headerId,no)`, `MaterialRequest.requestNumber`, `BudgetFpb.requestNumber`, tiga unique `Notification`.
- [ ] Aturan `onDelete` sama: Cascade untuk data turunan proyek/dokumen, Restrict untuk user/audit/PO Master/project pada FPB, SetNull untuk relasi master opsional dan approver.
- [ ] Index penting ada (status, periode, tanggal, pencarian master).
- [ ] Tidak ada kolom uang bertipe `Float`/`number`.

## Gate 3 — Kontrak API

- [ ] Seluruh endpoint di `04-api-contract.md` ada dengan path dan metode yang sama.
- [ ] Respons sukses memakai status dan kunci yang sama.
- [ ] Envelope error sama: `{ error: { code, message, details? } }`.
- [ ] Setiap route memakai `toErrorResponse(error, { route, method, userId })`.
- [ ] Tidak ada `catch` kosong.
- [ ] Pengecualian `POST /api/projects/[id]/members` (400 untuk validasi) dipertahankan atau didokumentasikan bila sengaja diubah.

## Gate 4 — Otorisasi

Uji negatif per modul (harus `403`, bukan 200):

- [ ] Role non-anggota tidak dapat membaca/menulis proyek orang lain.
- [ ] `DIREKSI` ditolak saat menulis (kecuali approval/reopen).
- [ ] `QS` ditolak mengedit Estimasi Budget.
- [ ] `KEUANGAN` ditolak menyusun termin; `PURCHASING` ditolak memproses pembayaran termin.
- [ ] `PIC_PROYEK` hanya dapat mengubah `mosTargetDate` pada PO.
- [ ] Role yang bukan approver tahap aktif ditolak memutuskan FPB.
- [ ] `ADMIN` tidak dapat menjadi approver FPB.
- [ ] Menu yang tersembunyi juga ditolak API-nya.

## Gate 5 — Perhitungan

- [ ] `Σ termin = poValue` untuk seluruh PO aktif (CQ = 0), termasuk kasus pembulatan.
- [ ] `dpAmount + settlementAmount = poValue`.
- [ ] `pbBudgetValue` dihitung sekali per item anggaran pada agregasi multi-PO.
- [ ] Diskon header PO diterapkan berurutan sebelum pajak; ketiga mode pajak benar.
- [ ] Cash In = bruto − DP proporsional − retensi + DP awal (hanya bulan DP).
- [ ] Realisasi Cash In tanpa DP awal.
- [ ] Saldo portofolio = akumulasi nett bulanan; identitas proyeksi − realisasi berlaku.
- [ ] Tanggal efektif termin sesuai tabel status × metode.
- [ ] Angka dibandingkan dengan test vector, bukan kira-kira.

## Gate 6 — Alur status dan approval

- [ ] FPB: submit/reject/clarify/answer/cancel sesuai `06-state-machines.md`.
- [ ] Rantai approval: KONTRAK `DIREKSI`; ADDENDUM `QS → DIREKSI`; OVERBUDGET `PIC → DIREKSI`; MB/NP `DIREKSI`.
- [ ] Penolakan membatalkan tahap berikutnya; klarifikasi menahan FPB sampai dijawab.
- [ ] Termin: aksi sesuai status × metode; `bayar` hanya untuk non-giro.
- [ ] PO Purchasing: `DRAFT → DIAJUKAN → DISETUJUI/DITOLAK`, keputusan `DIREKSI`.
- [ ] Tagihan: `DIAJUKAN → LUNAS`, status OVERDUE turunan.

## Gate 7 — Governance periode

- [ ] Setelah Snapshot, mutasi progres/termin lunas/tagihan pada periode itu ditolak `409`.
- [ ] Reopen hanya `ADMIN`/`DIREKSI`, alasan 5–500 karakter, tercatat di `PeriodReopen` + `ActivityLog`.
- [ ] Snapshot dapat dibaca kembali dan payload beku tidak berubah.
- [ ] Snapshot lama tanpa `contracts`/`items` tidak menampilkan realisasi karangan.

## Gate 8 — Audit

- [ ] Setiap CREATE/UPDATE/DELETE pada entitas terdaftar menghasilkan baris `ActivityLog` dengan `userId`, `action`, `entityName`, `entityId`, `oldValue`, `newValue`.
- [ ] Log ditulis dalam transaksi yang sama: mutasi gagal tidak meninggalkan log, log gagal membatalkan mutasi.
- [ ] Activity Log terpusat dapat difilter per proyek/user/role/aksi/tanggal.

## Gate 9 — UI

- [ ] Peta halaman dan menu per role sama (`08-ui-flows.md`).
- [ ] Workspace proyek memiliki 5 tab dengan deep link `?tab=`.
- [ ] Matriks rencana & realisasi, grafik 4 seri, dan baris ringkasan sticky ada.
- [ ] Seluruh dialog/aksi utama berfungsi: proyek, anggota, kontrak, budget item, PO, termin, tagihan, FPB, Budget FPB, master, user, PO Purchasing.
- [ ] Tombol loading `disabled` + spinner + `aria-busy`, guard klik ganda.
- [ ] Sukses memunculkan toast; gagal memunculkan toast error Indonesia dan `Alert` di modal.
- [ ] Modal bertumpuk menutup dengan `Escape` hanya satu lapis.
- [ ] Format Rupiah `id-ID`, tanggal tampilan konsisten.
- [ ] Screenshot hasil rebuild dibandingkan dengan `artifacts/screenshots/` per role.

## Gate 10 — Export dan artefak

- [ ] Export Excel proyek berhasil diunduh.
- [ ] Export Finance PO memuat dua sheet: Semua PO Lintas Proyek + Termin Pembayaran PO.
- [ ] Export Finance Tagihan berhasil.
- [ ] Isi kolom dan total dibandingkan dengan artefak golden.
- [ ] Payload Snapshot JSON hasil rebuild setara secara struktural dengan `snapshot-contoh.json`.

## Gate 11 — Operasional

- [ ] Container start menjalankan `db push` → seed → server.
- [ ] `docker build` sukses; smoke test `GET /login` → 200.
- [ ] Seeder produksi 2× idempoten; seeder demo 2× idempoten.
- [ ] Login 8 akun demo berhasil; landing `ESTIMATOR` ke `/estimasi/budget`.
- [ ] Cron dengan secret valid membuat notifikasi; tanpa secret ditolak.
- [ ] Tidak ada rahasia di image/git.

## Matriks Paritas Ringkas

| Aspek | Bukti | Lulus |
| --- | --- | --- |
| Skema data | `prisma validate` + diff schema | ☐ |
| API | test + matriks `04` | ☐ |
| Rumus | test engine | ☐ |
| Status/approval | test service + skenario manual | ☐ |
| RBAC | test RBAC + uji negatif | ☐ |
| UI | screenshot + smoke test | ☐ |
| Export | file Excel pembanding | ☐ |
| Operasional | container + cron | ☐ |

## Pertanyaan Terbuka

Isi selama proses rebuild; jangan menebak.

| No | Pertanyaan | Konteks | Keputusan |
| --- | --- | --- | --- |
| 1 | Apakah test suite boleh diterima agent pelaksana sebagai acceptance contract? | Opsi akses A/B/C | Menunggu |
| 2 | Apakah artefak golden (dump DB, Excel, screenshot) tersedia? | Baseline | Menunggu |

## Sign-off

| Peran | Nama | Tanggal | Keputusan |
| --- | --- | --- | --- |
| Penguji teknis | | | ☐ Lulus ☐ Gagal |
| Product owner | | | ☐ Lulus ☐ Gagal |
| Pemilik sistem | | | ☐ Lulus ☐ Gagal |
