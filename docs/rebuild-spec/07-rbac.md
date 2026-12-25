# 07 — RBAC: Role, Aksi, dan Field

## 1. Dua lapis role

1. **Role global** (`User.role`, enum `SystemRole`): `ADMIN`, `DIREKSI`, `ESTIMATOR`, `PIC_PROYEK`, `QS`, `PM_PROYEK`, `PURCHASING`, `KEUANGAN`.
2. **Role proyek** (`ProjectMember.projectRole`, nullable): menimpa role global **di dalam proyek tersebut**.

```
roleEfektif = membership.projectRole ?? user.role
```

## 2. Aturan akses proyek (`authorizeProjectAccess`)

- `ADMIN`: akses penuh ke seluruh proyek (global), tanpa perlu keanggotaan.
- `DIREKSI`: dapat **membaca** seluruh proyek, tetapi seluruh mutasi ditolak `403` kecuali prosedur yang secara eksplisit mengaktifkan `allowDireksiWrite` (mis. buka kembali periode).
- Role lain: **wajib** `ProjectMember` proyek tersebut; bila tidak → `403`.
- Bila `requiredRoles` diberikan: lolos bila role global `ADMIN`, atau role efektif **atau** role global ada dalam daftar.
- `mode: 'write'` memblokir `DIREKSI` (global maupun efektif) kecuali diizinkan eksplisit.

`authorizeGlobalAccess(userId, roles)` dipakai untuk operasi non-proyek (user, master data global, FPB, PO Purchasing): wajib login aktif dan role global ada dalam daftar.

`canReadProject` mengembalikan boolean tanpa melempar error.

## 3. Akses modul di UI

| Modul / menu | Role |
| --- | --- |
| Portfolio Eksekutif (`/`) | semua role **kecuali** `ESTIMATOR` |
| Kelola Anggota (`/admin/users`) | `ADMIN` |
| Activity Log (`/admin/activity-logs`) | `ADMIN` |
| Semua PO (`/finance/po`) | `ADMIN`, `DIREKSI`, `KEUANGAN`, `PURCHASING` |
| PO Purchasing (`/purchasing/po`) | `ADMIN`, `DIREKSI`, `PURCHASING` |
| Semua Tagihan (`/finance/tagihan`) | `ADMIN`, `DIREKSI`, `KEUANGAN`, `PIC_PROYEK` |
| Budget Proyek (`/estimasi/budget`) | `ADMIN`, `ESTIMATOR`, `QS` |
| Permintaan Barang (`/operasional/fpb`) | `ADMIN`, `DIREKSI`, `QS`, `PIC_PROYEK` |
| Master Data (`/master`) | `ADMIN`, `ESTIMATOR` |
| Lonceng notifikasi | `KEUANGAN`, `ADMIN`, `PIC_PROYEK`, `QS`, `DIREKSI` |
| Approver FPB/Budget FPB | `DIREKSI`, `QS`, `PIC_PROYEK` (sesuai tahap) |

Penyembunyian menu **selalu** ditegakkan ulang di backend; UI bukan pengaman.

### Landing path

- Default: `/`.
- `ESTIMATOR`: `/estimasi/budget` (setelah login).
- `next` hanya diterima bila path internal aman (`resolveSafeNextPath`).

## 4. Matriks aksi per role

Sumber: `ROLE_ACTION_POLICIES` (`src/server/rbac/constants.ts`). `ADMIN` memiliki seluruh aksi pada seluruh entitas terdaftar.

| Role | Entitas | Aksi |
| --- | --- | --- |
| `DIREKSI` | `MaterialRequestApproval`, `BudgetFpbApproval`, `PurchaseOrder` | `UPDATE` |
| `ESTIMATOR` | `Project`, `Contract`, `Supplier`, `MaterialMaster`, `Subcontractor`, `EstimationBudgetHeader`, `EstimationBudgetItem` | `CREATE`, `UPDATE`, `DELETE` |
| `PIC_PROYEK` | `PurchaseOrderItem` | `UPDATE` |
| `PIC_PROYEK` | `MaterialRequestApproval`, `BudgetFpbApproval` | `UPDATE` |
| `QS` | `MaterialRequestApproval`, `BudgetFpbApproval` | `UPDATE` |
| `PM_PROYEK` | `PurchaseOrderItem` | `UPDATE` |
| `PURCHASING` | `MaterialBudgetItem`, `PurchaseOrderItem`, `PurchaseOrder`, `PurchaseOrderLine`, `PoPaymentTerm` | `CREATE`, `UPDATE`, `DELETE` |
| `KEUANGAN` | `MonthlyProgressPlan`, `MonthlyProgressRealization` | `CREATE`, `UPDATE`, `DELETE` |
| `KEUANGAN` | `ContractBilling`, `PoPaymentTerm` | `CREATE`/`UPDATE` untuk billing, `UPDATE` untuk termin |
| `KEUANGAN` | `PeriodSnapshot` | `CREATE` |

## 5. Matriks field per role

Sumber: `ROLE_FIELD_POLICIES`. `ADMIN` memiliki seluruh field. `DIREKSI` dan `QS` tidak memiliki field yang dapat ditulis.

| Role | Entitas | Field yang boleh diubah |
| --- | --- | --- |
| `ESTIMATOR` | `Project` | seluruh field `Project` |
| `ESTIMATOR` | `Contract` | seluruh field `Contract` |
| `ESTIMATOR` | `Supplier`, `MaterialMaster`, `Subcontractor` | seluruh field entitas |
| `ESTIMATOR` | `EstimationBudgetHeader` | `namaPekerjaan`, `budgetKind`, `sourceReference` |
| `ESTIMATOR` | `EstimationBudgetItem` | `materialMasterId`, `specification`, `deskripsiTarikan`, `qty`, `uom`, `hargaSatuan` |
| `PIC_PROYEK` / `PM_PROYEK` | `PurchaseOrderItem` | `mosTargetDate` |
| `PURCHASING` | `MaterialBudgetItem` | `divisionId`, `itemCode`, `description`, `specification`, `pbBudgetValue`, `pnValue`, `sortOrder` |
| `PURCHASING` | `PurchaseOrderItem` | `purchaseOrderId`, `poNumber`, `isForecast`, `brand`, `supplierName`, `poValue`, `dpPercentage` |
| `PURCHASING` | `PurchaseOrder` | `poType`, `poDate`, `supplierName`, `brand`, `note`, `disc1–3Type/Value`, `taxMode`, `taxPercent` |
| `PURCHASING` | `PurchaseOrderLine` | `materialRequestItemId`, `materialMasterId`, `materialName`, `specification`, `uom`, `qty`, `unitPrice`, `discountAmount`, `budgetUnitPrice`, `budgetKind`, `sortOrder` |
| `PURCHASING` | `PoPaymentTerm` | `label`, `sortOrder`, `percentage`, `amount`, `plannedDate`, `paymentMethod`, `notes` |
| `KEUANGAN` | `MonthlyProgressPlan`, `MonthlyProgressRealization` | `periodYear`, `periodMonth`, `cumulativeProgress` |
| `KEUANGAN` | `ContractBilling` | `periodYear`, `periodMonth`, `invoiceNumber`, `submittedDate`, `dueDate`, `paidDate`, `amountNetto`, `billedProgressPct`, `status`, `notes` |
| `KEUANGAN` | `PoPaymentTerm` | `status`, `paymentMethod`, `giroNumber`, `giroDueDate`, `paidDate`, `notes` |
| `KEUANGAN` | `PeriodSnapshot` | `snapshotName`, `periodYear`, `periodMonth` |

Aturan tambahan: field sistem (`SYSTEM_MANAGED_FIELDS`, mis. `id`, `createdAt`, `updatedAt`, `requestNumber`, `projectId` pada dokumen) tidak dapat dikirim klien dan ditolak walaupun role punya akses entitas.

## 6. Scoping baca

| Endpoint | Siapa |
| --- | --- |
| Portofolio, daftar proyek | semua login; non-global hanya proyek yang diikuti |
| Detail/cash flow/billing proyek | anggota proyek, `ADMIN`, `DIREKSI` |
| Semua PO | `FINANCE_PO_ROLES`; non-global discoping keanggotaan |
| Semua Tagihan | `FINANCE_BILLING_ROLES`; non-global discoping keanggotaan |
| Master Data | `ADMIN`, `ESTIMATOR` |
| Opsi supplier | `ADMIN`, `PURCHASING` |
| Opsi material | `ADMIN`, `ESTIMATOR` |
| Estimasi Budget | `ADMIN`, `ESTIMATOR`, `QS`; non-ADMIN discoping |
| FPB / Budget FPB | `ADMIN`, `DIREKSI`, `QS`, `PIC_PROYEK` |
| PO Purchasing | `ADMIN`, `DIREKSI`, `PURCHASING` |
| Admin users/activity logs | `ADMIN` |
| Notifikasi | semua login (ADMIN melihat semua, lainnya milik sendiri) |
| Sinkron notifikasi | `KEUANGAN` |

## 7. Aturan khusus approval

- `ADMIN` **mengajukan/membatalkan/menjawab klarifikasi**, bukan approver FPB.
- `DIREKSI` adalah approver final untuk seluruh rantai FPB dan satu-satunya approver PO Purchasing.
- `QS` approver pertama Addendum; `PIC_PROYEK` approver pertama Overbudget.
- Approver non-Direksi wajib anggota proyek dengan `projectRole` yang sama dengan `approverRole` tahap tersebut.
- Satu tahap hanya diputuskan sekali (`@@unique([materialRequestId, step])`).

## 8. Penegakan dan kegagalan

| Kondisi | HTTP |
| --- | --- |
| Tidak ada sesi valid | `401 UNAUTHORIZED` |
| Role tidak berwenang / bukan anggota proyek | `403 FORBIDDEN` |
| Field di luar wewenang role | `403 FORBIDDEN` |
| Periode tertutup | `409 CONFLICT` |
| Entitas tidak ditemukan | `404 NOT_FOUND` |

Setiap penolakan harus terjadi di server, bukan hanya di UI, dan pesan berbahasa Indonesia.
