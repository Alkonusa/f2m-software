# Logistik Lapangan: TTM, Gudang Proyek, dan FPMP

Modul ini mencatat perjalanan material di lapangan setelah PO disetujui Direksi:

```
PO disetujui
   │  material datang (boleh partial)
   ▼
TTM  ──►  Gudang Proyek (stok masuk)
                │  material keluar
                ▼
              FPMP  ──►  stok berkurang
```

## Ringkasan aturan

- **TTM (Tanda Terima Material)** adalah dokumen penerimaan material berdasarkan PO. Satu PO boleh memiliki banyak TTM dan setiap TTM boleh berisi sebagian qty PO. Total qty TTM per baris PO **tidak boleh melebihi** qty baris PO.
- **Sumber TTM** adalah PO berstatus `DISETUJUI` (sudah disetujui Direksi), meskipun material datang lebih dulu sebelum PO masuk ke F2M.
- **Gudang Proyek** menyimpan saldo per material Master + UOM: `qtyOnHand = qtyIn (TTM) − qtyOut (FPMP)`.
- **FPMP (Form Pengeluaran Material Proyek)** mengurangi stok gudang. Qty keluar tidak boleh melebihi saldo dan stok tidak boleh minus. FPMP tidak terkait FPB.
- Nomor dokumen dibuat server dan terkunci:
  - `{urut}/TTM/{kode proyek}/ATI-SBY/{MM-yy}`
  - `{urut}/FPMP/{kode proyek}/ATI-SBY/{MM-yy}`
- Setiap mutasi berjalan dalam satu transaksi dan dicatat pada `ActivityLog`.

## Skema database (aditif)

| Model | Tabel | Kegunaan |
| --- | --- | --- |
| `MaterialReceipt` | `material_receipts` | Header TTM (proyek, PO, tanggal terima, penerima). |
| `MaterialReceiptItem` | `material_receipt_items` | Baris material TTM dengan snapshot nama/spesifikasi/UOM dari baris PO. |
| `ProjectStock` | `project_stocks` | Saldo stok per `[projectId, materialMasterId, uom]`. |
| `ProjectStockMovement` | `project_stock_movements` | Ledger mutasi bertanda (+ masuk TTM, − keluar FPMP). |
| `MaterialIssue` | `material_issues` | Header FPMP. |
| `MaterialIssueItem` | `material_issue_items` | Baris material FPMP dengan snapshot stok. |

Enum baru: `StockMovementSource` (`TTM`, `FPMP`).

## API

Semua endpoint memakai prefix `/api`.

| Method | Path | Keterangan |
| --- | --- | --- |
| `GET` | `/api/lapangan/ttm/[projectId]` | Daftar TTM (filter `q`, `purchaseOrderId`, pagination). |
| `POST` | `/api/lapangan/ttm/[projectId]` | Buat TTM. Body: `purchaseOrderId`, `receivedDate`, `notes?`, `items[{ purchaseOrderLineId, qtyReceived }]`. |
| `GET` | `/api/lapangan/ttm/[projectId]/sources` | PO `DISETUJUI` + qty diterima dan sisa tiap baris. |
| `GET` | `/api/lapangan/ttm/[projectId]/[receiptId]` | Detail TTM. |
| `DELETE` | `/api/lapangan/ttm/[projectId]/[receiptId]` | Hapus TTM dan balikkan stok (ditolak bila stok sudah terpakai FPMP). |
| `GET` | `/api/lapangan/gudang-proyek/[projectId]` | Saldo stok, total per UOM, dan mutasi terakhir (`movementLimit`, `q`). |
| `GET` | `/api/lapangan/fpmp/[projectId]` | Daftar FPMP. |
| `POST` | `/api/lapangan/fpmp/[projectId]` | Buat FPMP. Body: `issueDate`, `notes?`, `items[{ projectStockId, qtyIssued }]`. |
| `GET` | `/api/lapangan/fpmp/[projectId]/[issueId]` | Detail FPMP. |
| `DELETE` | `/api/lapangan/fpmp/[projectId]/[issueId]` | Hapus FPMP, hanya untuk `DRAFT`/`DITOLAK` (termasuk hasil Unpost → revisi; stok sudah dibalik saat unpost). Ditolak untuk `DIAJUKAN`/`DISETUJUI`/`DIPOSTING`. |
| `POST` | `/api/lapangan/fpmp/[projectId]/[issueId]` (`action: requestRevision`) | PIC/PM mengajukan revisi FPMP `DIPOSTING` (alasan wajib). Status FPMP dan stok tidak berubah; permohonan berstatus `MENUNGGU`. |
| `POST` | `/api/lapangan/fpmp/[projectId]/[issueId]` (`action: approveRevision` / `rejectRevision`) | `ADMIN` memutuskan revisi `MENUNGGU`. Persetujuan meng-unpost FPMP ke `DRAFT` dan membalik stok (idempoten per `postingVersion`); penolakan (alasan wajib) membiarkan FPMP tetap `DIPOSTING`. |

## RBAC

- Baca: `ADMIN`, `DIREKSI`, `PIC_PROYEK`, `PM_PROYEK`, `KEUANGAN`, `PURCHASING`.
- Tulis & posting mandiri (TTM/FPMP): `ADMIN`, `PIC_PROYEK`, `PM_PROYEK` (lapangan/admin). Tanpa approval Direksi: dokumen `DRAFT` langsung dapat diposting; stok bergerak saat `DIPOSTING`. Role lain read-only.
- Role non-global wajib menjadi anggota proyek (`ProjectMember`). `DIREKSI` read-only.

Penegakan: `WRITE_ROLES` di `fieldLogisticsService.ts`, policy di `src/server/rbac/constants.ts`, dan `LOGISTICS_WRITE_ROLES` di `src/lib/roles.ts`.

## Engine murni

`src/core/engine/fieldLogistics.ts`:

- `receivedQtyByLine`
- `remainingPoQty`
- `assertReceiptQtyWithinOrder`
- `nextStockQty`
- `sumQty`
- `buildFieldDocumentNumber`

Unit test: `src/core/engine/__tests__/fieldLogistics.test.ts`.

## UI

Halaman mandiri `/lapangan` (grup sidebar **Lapangan**), setara Finance, Purchasing, Estimasi, Operasional, dan Master Data:

- `src/app/lapangan/page.tsx` + `src/components/lapangan/logistics-workspace.tsx` — pemilih proyek lalu tiga sub-tab: **TTM**, **Gudang Proyek**, dan **FPMP**.
- `src/components/projects/logistics-tab.tsx` — inti tampilan sub-tab; memuat data dari API di atas.
- `src/components/projects/logistics-dialogs.tsx` — dialog buat TTM (pilih PO + qty per baris), buat FPMP (pilih stok + qty keluar), detail dokumen, dan konfirmasi hapus.
- Halaman hanya dapat diakses role `LOGISTICS_ROLES` di `src/lib/roles.ts`; tombol tulis hanya untuk `ADMIN`.
- Semua aksi async memakai guard klik ganda, state loading di `finally`, toast sukses, serta `Alert` error di dalam modal.
- Tab logistik di workspace proyek sudah dipindahkan ke halaman mandiri ini.

## Catatan

- TTM/FPMP tidak melewati approval Direksi; posting mandiri oleh lapangan/admin dari `DRAFT`. Pemilih PO pada form TTM menampilkan PO `DISETUJUI` dengan sisa qty > 0 (termasuk PO yang sudah pernah diterima sebagian).
- Penghapusan FPMP menghapus mutasi ledger terkait (`sourceId` dokumen) dalam transaksi yang sama. Hapus FPMP `DRAFT`/`DITOLAK` tidak mengubah saldo. Pembalikan stok idempoten per `postingVersion`, sehingga urutan DIPOSTING → Unpost & Draft / revisi disetujui → revisi → hapus tidak mengembalikan stok dua kali. Jejak keputusan tetap tersimpan di `ActivityLog`.
- FPMP `DIPOSTING` tidak dapat dihapus oleh role mana pun (termasuk `ADMIN`). Koreksi hanya lewat permohonan revisi: PIC/PM mengajukan (`requestRevision`, alasan wajib, satu permohonan `MENUNGGU` aktif per FPMP), `ADMIN` menyetujui (`approveRevision`: stok dibalik lalu FPMP kembali `DRAFT`) atau menolak (`rejectRevision`: alasan wajib, FPMP tetap `DIPOSTING`). Selama permohonan `MENUNGGU`, aksi `resetDraft` admin ditolak. Slot revisi terakhir disimpan pada `material_issues` (`revisionStatus`/`revisionReason`/`revisionRequestedById`/`revisionRequestedAt`/`revisionReviewedById`/`revisionReviewedAt`/`revisionReviewNote`); slot dibersihkan saat FPMP diposting ulang atau di-unpost langsung, sedangkan riwayat keputusan lengkap tersimpan di `ActivityLog`.

## Nomor Formulir Manual TTM & FPMP (Ditambahkan 2026-12-23)

- `MaterialReceipt.formNumber` dan `MaterialIssue.formNumber` menyimpan nomor dari kertas formulir penerimaan/pengeluaran. Wajib diisi saat membuat dokumen dan unik per proyek (`@@unique([projectId, formNumber])`).
- Nomor internal (`receiptNumber`/`issueNumber`) tetap dibuat otomatis oleh `OperationalDocumentCounter` dan ditampilkan sebagai teks kecil; nomor formulir menjadi nomor utama di daftar, detail, dan ledger mutasi gudang (`sourceNumber`).
- Nilai dinormalisasi dan divalidasi oleh `formNumberSchema` (`src/server/validation/common.ts`, engine `src/core/engine/documentNumber.ts`, batas 3–80 karakter).
- Duplikat nomor pada proyek yang sama ditolak `409 ConflictError`; nomor terkunci sejak dokumen dibuat karena TTM/FPMP tidak memiliki endpoint ubah.
- Baris lama di-backfill: `formNumber` disamakan dengan nomor internalnya.
- Berkas utama: `src/server/validation/fieldLogistics.ts`, `src/server/services/fieldLogisticsService.ts`, `src/components/projects/logistics-dialogs.tsx`, `src/components/projects/logistics-tab.tsx`.
