# ERD & Kamus Data F2M Schedule MOS & Cash Flow

**Status:** aktif · **Diperbarui:** 2026-12-23
**Sumber kebenaran:** `prisma/schema.prisma` (30 model, 19 enum).
**Audiens:** backend, database engineer, QA, dan tim produk.

Dokumen ini memetakan struktur basis data relasional aplikasi F2M: entitas, kunci, relasi, kardinalitas, aturan penghapusan, serta makna kolom penting. Diagram ditulis dengan sintaks Mermaid sehingga dapat dirender langsung di GitHub, GitLab, VS Code, atau Mermaid Live Editor. Bila dokumen ini berbeda dengan `prisma/schema.prisma`, **schema Prisma adalah acuan**; perbarui dokumen setiap kali schema berubah.

---

## 1. Konvensi Skema

- **Primary key:** seluruh model memakai `id String @id @default(cuid())` kecuali `OperationalDocumentCounter` yang memakai `key String @id`.
- **Nama tabel fisik** dipetakan lewat `@@map` ke bentuk `snake_case` (contoh `Project` → `projects`, `PurchaseOrderItem` → `purchase_order_items`).
- **Uang:** `Decimal @db.Decimal(18, 2)` (Rupiah, 2 desimal). Seluruh perhitungan aplikasi memakai `decimal.js`.
- **Kuantitas:** `Decimal @db.Decimal(18, 4)`.
- **Persentase:** `Decimal @db.Decimal(7, 4)` untuk progres/termin (0–100, 4 desimal) dan `Decimal @db.Decimal(5, 2)` untuk DP, retensi, dan pajak.
- **Tanggal bisnis:** `DateTime @db.Date` (tanpa jam) untuk tanggal efektif, jatuh tempo, tanggal bayar, dan periode PO. Timestamp teknis memakai `createdAt @default(now())` dan `updatedAt @updatedAt`.
- **Soft delete:** hanya master data (`Supplier`, `Subcontractor`) yang memakai `isActive`; data transaksi dihapus keras atau dibatasi lewat `onDelete`.
- **Audit:** `ActivityLog` menyimpan `oldValue`/`newValue` sebagai JSON.
- **Enum bersama:** `MaterialRequestStatus` dan `MaterialRequestApprovalStatus` dipakai bersama oleh FPB biasa dan FPB Budget (Addendum/Overbudget).

---

## 2. Diagram Relasi per Domain

### 2.1 Identitas, Akses & Proyek

```mermaid
erDiagram
  User ||--o{ ProjectMember : "memberships"
  Project ||--o{ ProjectMember : "members"
  User ||--o{ ActivityLog : "activityLogs"
  Project ||--o{ PeriodSnapshot : "snapshots"
  User ||--o{ PeriodSnapshot : "SnapshotCreatedBy"
  Project ||--o{ PeriodReopen : "periodReopens"
  User ||--o{ PeriodReopen : "PeriodReopenBy"

  User {
    string id PK
    string username UK
    string email UK "nullable"
    string name
    string passwordHash
    SystemRole role
    boolean isActive
  }
  Project {
    string id PK
    string code UK
    string name
    ProjectStatus status
    int cashFlowStartYear
    int cashFlowStartMonth
    int cashFlowEndYear
    int cashFlowEndMonth
  }
  ProjectMember {
    string id PK
    string projectId FK
    string userId FK
    SystemRole projectRole "nullable"
  }
  ActivityLog {
    string id PK
    string userId FK
    ActivityAction action
    string entityName
    string entityId
    json oldValue
    json newValue
  }
```

**Catatan**

- `ProjectMember` unik per pasangan `(projectId, userId)`; `projectRole` kosong berarti memakai role global pengguna.
- `ActivityLog.userId` memakai `onDelete: Restrict` agar jejak audit tidak hilang saat user dihapus.
- `PeriodSnapshot.createdById` dan `PeriodReopen.reopenedById` juga `Restrict`; `projectId` keduanya `Cascade`.

### 2.2 Kontrak, Progres & Penagihan

```mermaid
erDiagram
  Project ||--o{ Contract : "contracts"
  Contract ||--o{ MonthlyProgressPlan : "progressPlans"
  Contract ||--o{ MonthlyProgressRealization : "progressRealizations"
  Contract ||--o{ ContractBilling : "billings"

  Contract {
    string id PK
    string projectId FK
    ContractType type
    string name
    decimal contractValue
    decimal dpPercentage
    decimal retentionPercentage
    int dpPaymentYear
    int dpPaymentMonth
    BillingMethod billingMethod
    int billingTopDays
    int retentionPeriodMonths
  }
  MonthlyProgressPlan {
    string id PK
    string contractId FK
    int periodYear
    int periodMonth
    decimal cumulativeProgress
  }
  MonthlyProgressRealization {
    string id PK
    string contractId FK
    int periodYear
    int periodMonth
    decimal cumulativeProgress
  }
  ContractBilling {
    string id PK
    string contractId FK
    int periodYear
    int periodMonth
    string invoiceNumber
    date submittedDate
    date dueDate
    date paidDate
    decimal amountNetto
    decimal billedProgressPct
    ContractBillingStatus status
  }
```

**Catatan**

- Kontrak unik per `(projectId, type, name)`; satu proyek wajib punya tepat satu kontrak `UTAMA` (ditegakkan di service).
- `MonthlyProgressPlan` dan `MonthlyProgressRealization` masing-masing unik per `(contractId, periodYear, periodMonth)`; keduanya sengaja tabel terpisah agar rencana dan realisasi tidak saling menimpa.
- `ContractBilling` diindeks pada `(contractId, periodYear, periodMonth)`, `status`, dan `dueDate` untuk query tagihan lintas proyek.
- `dpPercentage` default 20 dan `retentionPercentage` default 5 (dibatasi di validasi agar totalnya ≤ 100).

### 2.3 Pengadaan F2M: Budget, PO, Termin & PO Master Purchasing

```mermaid
erDiagram
  Project ||--o{ Division : "divisions"
  Project ||--o{ MaterialBudgetItem : "budgetItems"
  Division ||--o{ MaterialBudgetItem : "budgetItems"
  MaterialBudgetItem ||--o{ PurchaseOrderItem : "purchaseOrders"
  PurchaseOrderItem ||--o{ PoPaymentTerm : "paymentTerms"
  Project ||--o{ PurchaseOrder : "purchaseOrders"
  PurchaseOrder ||--o{ PurchaseOrderLine : "lines"
  PurchaseOrder |o--o| PurchaseOrderItem : "f2mItem"

  Division {
    string id PK
    string projectId FK
    string code
    string name
  }
  MaterialBudgetItem {
    string id PK
    string projectId FK
    string divisionId FK
    string itemCode
    string description
    decimal pbBudgetValue
    decimal pnValue
  }
  PurchaseOrderItem {
    string id PK
    string budgetItemId FK
    string purchaseOrderId FK "UK, nullable"
    string poNumber
    boolean isForecast
    string brand
    string supplierName
    decimal poValue
    decimal dpPercentage
    date mosTargetDate
  }
  PoPaymentTerm {
    string id PK
    string purchaseOrderItemId FK
    int sortOrder
    string label
    decimal percentage
    decimal amount
    date plannedDate
    PoPaymentMethod paymentMethod
    PoPaymentTermStatus status
    string giroNumber
    date giroDueDate
    date paidDate
  }
  PurchaseOrder {
    string id PK
    string projectId FK
    PurchaseOrderType poType
    string poNumber UK
    date poDate
    string supplierName
    string brand
    decimal subtotalAmount
    decimal discountAmount
    PurchaseOrderTaxMode taxMode
    decimal taxPercent
    decimal taxAmount
    decimal totalAmount
    PurchaseOrderApprovalStatus status
  }
  PurchaseOrderLine {
    string id PK
    string purchaseOrderId FK
    string materialRequestItemId
    string materialMasterId
    string materialName
    string uom
    decimal qty
    decimal unitPrice
    decimal discountAmount
    decimal lineTotal
  }
```

**Catatan**

- **Relasi 1:1 opsional:** `PurchaseOrderItem.purchaseOrderId` bersifat `@unique`, sehingga satu PO Master hanya tertaut ke satu item PO F2M. Sisi `PurchaseOrder.f2mItem` opsional (`PurchaseOrderItem?`).
- **Zero double-counting:** `pbBudgetValue` berada di `MaterialBudgetItem`; beberapa `PurchaseOrderItem` boleh menunjuk item anggaran yang sama dan diagregasi oleh engine, bukan dijumlahkan dua kali.
- `PoPaymentTerm` adalah satu-satunya sumber Cash Out; minimal satu termin per PO dan `SUM(amount) = poValue` (CQ = 0).
- `PurchaseOrderItem.purchaseOrderId` memakai `onDelete: Restrict`; PO Master yang sudah tertaut tidak bisa dihapus.
- `MaterialBudgetItem.divisionId` memakai `Restrict`: divisi tidak boleh dihapus selama masih punya item anggaran.

### 2.4 Master Data

```mermaid
erDiagram
  MaterialMaster ||--o{ EstimationBudgetItem : "estimationBudgetItems"
  MaterialMaster ||--o{ MaterialRequestItem : "materialRequestItems"
  MaterialMaster ||--o{ BudgetFpbItem : "budgetFpbItems"

  MaterialMaster {
    string id PK
    string code UK
    string name
    MaterialCategory category
    string unit
  }
  Supplier {
    string id PK
    string code UK
    string name UK
    SupplierCategory category
    boolean isActive
    int defaultPaymentTermDays
  }
  Subcontractor {
    string id PK
    string code UK
    string name UK
    string workScope
    boolean isActive
    int defaultPaymentTermDays
  }
```

**Catatan:** `Supplier` dan `Subcontractor` saat ini berdiri sendiri (tanpa foreign key) karena form PO masih memakai `supplierName` teks bebas. `MaterialMaster` adalah sumber material tunggal untuk estimasi, FPB, dan FPB Budget. Penghapusan master yang masih direferensikan akan ditolak (`Restrict` pada level aplikasi) atau menghasilkan `SetNull` pada relasi opsional.

### 2.5 Estimasi Budget & Budget Pool

```mermaid
erDiagram
  Project ||--o{ EstimationBudgetHeader : "estimationBudgetHeaders"
  EstimationBudgetHeader ||--o{ EstimationBudgetItem : "items"
  Project ||--o{ BudgetPool : "budgetPools"
  MaterialMaster |o--o{ EstimationBudgetItem : "materialMaster"
  EstimationBudgetItem |o--o{ MaterialRequestItem : "materialRequestItems"

  EstimationBudgetHeader {
    string id PK
    string projectId FK
    string kodeBudget
    string namaPekerjaan
    EstimationBudgetKind budgetKind
    string sourceReference
    int sortOrder
  }
  EstimationBudgetItem {
    string id PK
    string headerId FK
    string materialMasterId FK "nullable"
    string no
    string materialName
    string specification
    string deskripsiTarikan
    decimal qty
    string uom
    decimal hargaSatuan
  }
  BudgetPool {
    string id PK
    string projectId FK
    EstimationBudgetKind kind
    string code
    string sourceReference
  }
```

**Catatan**

- `EstimationBudgetHeader` unik per `(projectId, kodeBudget)`; `EstimationBudgetItem` unik per `(headerId, no)`.
- Tidak ada kolom total tersimpan: total budget selalu dihitung dari `qty × hargaSatuan`.
- `materialMasterId` opsional dengan `SetNull` agar item historis tetap utuh saat master berubah.
- `BudgetPool` sudah ada di database tetapi **belum dihubungkan** ke FPB/header estimasi; ia hanya identitas pool per proyek.

### 2.6 Operasional: FPB Material & FPB Budget (Addendum/Overbudget)

```mermaid
erDiagram
  Project ||--o{ MaterialRequest : "materialRequests"
  User ||--o{ MaterialRequest : "requestedBy/approvedBy/rejectedBy"
  MaterialRequest ||--o{ MaterialRequestItem : "items"
  MaterialRequest ||--o{ MaterialRequestApproval : "approvals"
  User ||--o{ MaterialRequestApproval : "decidedBy"
  Project ||--o{ BudgetFpb : "budgetFpbs"
  User ||--o{ BudgetFpb : "requestedBy/approvedBy/rejectedBy"
  BudgetFpb ||--o{ BudgetFpbItem : "items"
  BudgetFpb ||--o{ BudgetFpbApproval : "approvals"
  User ||--o{ BudgetFpbApproval : "decidedBy"
  MaterialMaster ||--o{ BudgetFpbItem : "materialMaster"
  BudgetFpb ||--o{ Notification : "notifications"

  MaterialRequest {
    string id PK
    string requestNumber UK
    MaterialRequestType type
    MaterialRequestStatus status
    string projectId FK "nullable"
    EstimationBudgetKind budgetPool
    string requestedById FK
    datetime submittedAt
    string approvedById FK
    datetime approvedAt
    string rejectedById FK
    string rejectedReason
  }
  MaterialRequestItem {
    string id PK
    string materialRequestId FK
    string estimationBudgetItemId FK "nullable"
    string materialMasterId FK "nullable"
    string materialName
    string uom
    decimal qtyRequested
    decimal budgetQtySnapshot
    decimal budgetUsedSnapshot
    decimal remainingQtySnapshot
    decimal overQty
  }
  MaterialRequestApproval {
    string id PK
    string materialRequestId FK
    int step
    SystemRole approverRole
    MaterialRequestApprovalStatus status
    string decidedById FK
    datetime decidedAt
    string note
  }
  BudgetFpb {
    string id PK
    string requestNumber UK
    BudgetFpbKind kind
    MaterialRequestStatus status
    string projectId FK
    string requestedById FK
  }
  BudgetFpbItem {
    string id PK
    string budgetFpbId FK
    string materialMasterId FK "nullable"
    string materialCode
    string materialName
    string uom
    decimal qtyRequested
  }
  BudgetFpbApproval {
    string id PK
    string budgetFpbId FK
    int step
    SystemRole approverRole
    MaterialRequestApprovalStatus status
    string decidedById FK
  }
```

**Catatan**

- `MaterialRequest.projectId` nullable secara schema (kompatibilitas data lama), tetapi validasi API mewajibkan proyek untuk semua tipe FPB. Relasi ke proyek `Restrict`.
- `BudgetFpb.projectId` wajib dan `Restrict`.
- Snapshot volume (`budgetQtySnapshot`, `budgetUsedSnapshot`, `remainingQtySnapshot`, `overQty`) dibekukan saat FPB diajukan/disetujui sehingga approver melihat angka saat itu, bukan angka berubah.
- Approval unik per `(materialRequestId, step)` dan `(budgetFpbId, step)`, agar satu tahap hanya diputuskan sekali.
- `requestedById` memakai `Restrict`, sedangkan `approvedById`/`rejectedById`/`decidedById` memakai `SetNull` agar dokumen tetap ada bila user dinonaktifkan/dihapus.
- `estimatedUnitPrice` dan `lineEstimate` di FPB dipertahankan untuk kompatibilitas, tetapi harga tidak lagi ditampilkan/diisi (FPB hanya volume).

---

## 3. Matriks Relasi Lengkap

| Dari | Ke | Kardinalitas | FK | onDelete |
| --- | --- | --- | --- | --- |
| ProjectMember | Project | N:1 | `projectId` | Cascade |
| ProjectMember | User | N:1 | `userId` | Cascade |
| Contract | Project | N:1 | `projectId` | Cascade |
| MonthlyProgressPlan | Contract | N:1 | `contractId` | Cascade |
| MonthlyProgressRealization | Contract | N:1 | `contractId` | Cascade |
| ContractBilling | Contract | N:1 | `contractId` | Cascade |
| Division | Project | N:1 | `projectId` | Cascade |
| MaterialBudgetItem | Project | N:1 | `projectId` | Cascade |
| MaterialBudgetItem | Division | N:1 | `divisionId` | Restrict |
| PurchaseOrderItem | MaterialBudgetItem | N:1 | `budgetItemId` | Cascade |
| PurchaseOrderItem | PurchaseOrder | 1:0..1 | `purchaseOrderId` (unique) | Restrict |
| PoPaymentTerm | PurchaseOrderItem | N:1 | `purchaseOrderItemId` | Cascade |
| PurchaseOrder | Project | N:1 | `projectId` | Cascade |
| PurchaseOrderLine | PurchaseOrder | N:1 | `purchaseOrderId` | Cascade |
| Notification | User | N:1 | `userId` | Cascade |
| Notification | Project | N:1 | `projectId` | Cascade |
| Notification | PurchaseOrderItem | N:0..1 | `purchaseOrderId` | Cascade |
| Notification | PoPaymentTerm | N:0..1 | `paymentTermId` | Cascade |
| Notification | ContractBilling | N:0..1 | `contractBillingId` | Cascade |
| Notification | BudgetFpb | N:0..1 | `budgetFpbId` | Cascade |
| PeriodSnapshot | Project | N:1 | `projectId` | Cascade |
| PeriodSnapshot | User | N:1 | `createdById` | Restrict |
| PeriodReopen | Project | N:1 | `projectId` | Cascade |
| PeriodReopen | User | N:1 | `reopenedById` | Restrict |
| ActivityLog | User | N:1 | `userId` | Restrict |
| EstimationBudgetHeader | Project | N:1 | `projectId` | Cascade |
| EstimationBudgetItem | EstimationBudgetHeader | N:1 | `headerId` | Cascade |
| EstimationBudgetItem | MaterialMaster | N:0..1 | `materialMasterId` | SetNull |
| BudgetPool | Project | N:1 | `projectId` | Cascade |
| MaterialRequest | Project | N:0..1 | `projectId` | Restrict |
| MaterialRequest | User (requester) | N:1 | `requestedById` | Restrict |
| MaterialRequest | User (approver) | N:0..1 | `approvedById` | SetNull |
| MaterialRequest | User (rejecter) | N:0..1 | `rejectedById` | SetNull |
| MaterialRequestApproval | MaterialRequest | N:1 | `materialRequestId` | Cascade |
| MaterialRequestApproval | User | N:0..1 | `decidedById` | SetNull |
| MaterialRequestItem | MaterialRequest | N:1 | `materialRequestId` | Cascade |
| MaterialRequestItem | EstimationBudgetItem | N:0..1 | `estimationBudgetItemId` | SetNull |
| MaterialRequestItem | MaterialMaster | N:0..1 | `materialMasterId` | SetNull |
| BudgetFpb | Project | N:1 | `projectId` | Restrict |
| BudgetFpb | User (requester) | N:1 | `requestedById` | Restrict |
| BudgetFpb | User (approver) | N:0..1 | `approvedById` | SetNull |
| BudgetFpb | User (rejecter) | N:0..1 | `rejectedById` | SetNull |
| BudgetFpbItem | BudgetFpb | N:1 | `budgetFpbId` | Cascade |
| BudgetFpbItem | MaterialMaster | N:0..1 | `materialMasterId` | SetNull |
| BudgetFpbApproval | BudgetFpb | N:1 | `budgetFpbId` | Cascade |
| BudgetFpbApproval | User | N:0..1 | `decidedById` | SetNull |

---

## 4. Kamus Entitas

| Model | Tabel | PK | FK | Unique | Index penting | Fungsi |
| --- | --- | --- | --- | --- | --- | --- |
| `User` | `users` | `id` | — | `username`, `email` | — | Akun, role global, status aktif |
| `Project` | `projects` | `id` | — | `code` | `status` | Identitas proyek, rentang cash flow |
| `ProjectMember` | `project_members` | `id` | `projectId`, `userId` | `(projectId, userId)` | `userId` | Role efektif per proyek |
| `Contract` | `contracts` | `id` | `projectId` | `(projectId, type, name)` | `projectId` | Kontrak utama/addendum, DP, retensi, penagihan |
| `MonthlyProgressPlan` | `monthly_progress_plans` | `id` | `contractId` | `(contractId, periodYear, periodMonth)` | `contractId` | Progres rencana kumulatif |
| `MonthlyProgressRealization` | `monthly_progress_realizations` | `id` | `contractId` | `(contractId, periodYear, periodMonth)` | `contractId` | Progres realisasi kumulatif |
| `ContractBilling` | `contract_billings` | `id` | `contractId` | — | `(contractId, periodYear, periodMonth)`, `status`, `dueDate` | Tagihan/BAPP kontrak |
| `Division` | `divisions` | `id` | `projectId` | `(projectId, code)` | `projectId` | Divisi pekerjaan A–E |
| `MaterialBudgetItem` | `material_budget_items` | `id` | `projectId`, `divisionId` | `(projectId, itemCode)` | `divisionId` | Baris anggaran material (PB/PN) |
| `PurchaseOrderItem` | `purchase_order_items` | `id` | `budgetItemId`, `purchaseOrderId` | `purchaseOrderId` | `budgetItemId`, `poNumber`, `mosTargetDate` | PO F2M per item anggaran |
| `PoPaymentTerm` | `po_payment_terms` | `id` | `purchaseOrderItemId` | — | `(purchaseOrderItemId, sortOrder)`, `status`, `plannedDate`, `giroDueDate` | Termin pembayaran (sumber Cash Out) |
| `PurchaseOrder` | `po_master` | `id` | `projectId` | `poNumber` | `(projectId, poDate)`, `status` | PO Master Purchasing |
| `PurchaseOrderLine` | `po_detail` | `id` | `purchaseOrderId` | — | `purchaseOrderId`, `materialRequestItemId` | Baris material PO Master |
| `Notification` | `notifications` | `id` | `userId`, `projectId`, `purchaseOrderId`, `paymentTermId`, `contractBillingId`, `budgetFpbId` | `(userId, paymentTermId, overdueCycle)`, `(userId, contractBillingId, billingCycle)`, `(userId, budgetFpbId, approvalStep)` | `(userId, isRead)`, `projectId`, `createdAt` | Pengingat & inbox approval, idempoten |
| `PeriodSnapshot` | `period_snapshots` | `id` | `projectId`, `createdById` | `(projectId, snapshotName)` | `(projectId, periodYear, periodMonth)` | Penutupan periode, payload beku |
| `PeriodReopen` | `period_reopens` | `id` | `projectId`, `reopenedById` | — | `(projectId, periodYear, periodMonth)` | Jejak pembukaan kembali periode |
| `ActivityLog` | `activity_logs` | `id` | `userId` | — | `(entityName, entityId)`, `userId`, `createdAt` | Audit trail |
| `Supplier` | `suppliers` | `id` | — | `code`, `name` | `(isActive, name)`, `category` | Master supplier |
| `MaterialMaster` | `material_masters` | `id` | — | `code` | `(category, name)`, `name` | Master material |
| `Subcontractor` | `subcontractors` | `id` | — | `code`, `name` | `(isActive, name)` | Master subkon |
| `EstimationBudgetHeader` | `estimation_budget_headers` | `id` | `projectId` | `(projectId, kodeBudget)` | `(projectId, sortOrder)` | Kode Budget estimasi |
| `EstimationBudgetItem` | `estimation_budget_items` | `id` | `headerId`, `materialMasterId` | `(headerId, no)` | `(headerId, sortOrder)`, `materialMasterId` | Item estimasi material |
| `BudgetPool` | `budget_pools` | `id` | `projectId` | `(projectId, kind, code)` | `(projectId, kind)` | Identitas pool budget |
| `OperationalDocumentCounter` | `operational_document_counters` | `key` | — | — | — | Nomor urut dokumen operasional |
| `MaterialRequest` | `material_requests` | `id` | `projectId`, `requestedById`, `approvedById`, `rejectedById` | `requestNumber` | `(type, status)`, `(status, createdAt)`, `projectId`, `requestedById` | FPB material |
| `MaterialRequestItem` | `material_request_items` | `id` | `materialRequestId`, `estimationBudgetItemId`, `materialMasterId` | — | `(materialRequestId, sortOrder)`, `estimationBudgetItemId`, `materialMasterId` | Item FPB + snapshot volume |
| `MaterialRequestApproval` | `material_request_approvals` | `id` | `materialRequestId`, `decidedById` | `(materialRequestId, step)` | `(materialRequestId, status)`, `decidedById` | Tahap approval FPB |
| `BudgetFpb` | `budget_fpbs` | `id` | `projectId`, `requestedById`, `approvedById`, `rejectedById` | `requestNumber` | `(kind, status)`, `(kind, createdAt)`, `projectId`, `requestedById` | FPB Addendum/Overbudget |
| `BudgetFpbItem` | `budget_fpb_items` | `id` | `budgetFpbId`, `materialMasterId` | — | `(budgetFpbId, sortOrder)`, `materialMasterId` | Item FPB Budget |
| `BudgetFpbApproval` | `budget_fpb_approvals` | `id` | `budgetFpbId`, `decidedById` | `(budgetFpbId, step)` | `(budgetFpbId, status)`, `decidedById` | Tahap approval FPB Budget |

---

## 5. Referensi Enum

| Enum | Nilai |
| --- | --- |
| `SystemRole` | `ADMIN`, `DIREKSI`, `ESTIMATOR`, `PIC_PROYEK`, `QS`, `PM_PROYEK`, `PURCHASING`, `KEUANGAN` |
| `ProjectStatus` | `PERENCANAAN`, `AKTIF`, `DITUNDA`, `SELESAI`, `ARSIP` |
| `ContractType` | `UTAMA`, `ADDENDUM` |
| `ActivityAction` | `CREATE`, `UPDATE`, `DELETE` |
| `PoPaymentMethod` | `TRANSFER`, `GIRO`, `CASH` |
| `PoPaymentTermStatus` | `BELUM_BAYAR`, `GIRO_BEREDAR`, `LUNAS` |
| `BillingMethod` | `PROGRES_BULANAN`, `TERMIN_MILESTONE` |
| `ContractBillingStatus` | `DRAFT`, `DIAJUKAN`, `LUNAS` |
| `SupplierCategory` | `MATERIAL`, `JASA`, `ALAT`, `LAINNYA` |
| `MaterialCategory` | `UTAMA`, `BANTU` |
| `EstimationBudgetKind` | `KONTRAK`, `ADDENDUM`, `OVERBUDGET` |
| `PurchaseOrderType` | `PROJECT`, `NON_PROJECT` |
| `PurchaseOrderApprovalStatus` | `DRAFT`, `DIAJUKAN`, `DISETUJUI`, `DITOLAK` |
| `PurchaseOrderTaxMode` | `NON_TAX`, `TAXABLE`, `INCLUDE_TAX` |
| `PoDiscountType` | `PERCENTAGE`, `AMOUNT` |
| `MaterialRequestType` | `MATERIAL_UTAMA`, `MATERIAL_BANTU`, `NON_PROJECT` |
| `MaterialRequestStatus` | `DRAFT`, `DIAJUKAN`, `PERLU_KLARIFIKASI`, `DISETUJUI`, `DITOLAK`, `DIBATALKAN` |
| `MaterialRequestApprovalStatus` | `MENUNGGU`, `DISETUJUI`, `DITOLAK`, `KLARIFIKASI`, `DIBATALKAN` |
| `BudgetFpbKind` | `ADDENDUM`, `OVERBUDGET` |

---

## 6. Invarian Data yang Penting

1. **Satu PO Master = satu item PO F2M.** Dijamin `PurchaseOrderItem.purchaseOrderId @unique`.
2. **CQ = 0.** Untuk setiap item PO aktif, jumlah `PoPaymentTerm.amount` sama dengan `PurchaseOrderItem.poValue`; selisih pembulatan diserap termin terakhir (dijaga service, bukan constraint database).
3. **Satu kontrak UTAMA per proyek.** Dijaga validasi service; unique `(projectId, type, name)` mencegah duplikat nama.
4. **Rencana dan realisasi progres terpisah.** Tidak ada kolom approval pada `MonthlyProgressPlan`; realisasi ada di tabel sendiri.
5. **Periode tertutup immutable.** `PeriodSnapshot` menyimpan payload beku; mutasi periode tertutup ditolak di service, bukan `PeriodSnapshot` itu diubah.
6. **Pengingat idempoten.** Tiga unique constraint pada `Notification` mencegah notifikasi ganda untuk termin, tagihan, dan approval yang sama.
7. **Penghapusan aman.** User/audit/proyek historis memakai `Restrict` atau `SetNull`; hanya data proyek yang benar-benar turunan yang memakai `Cascade`.
8. **Presisi uang.** Semua nominal `Decimal(18,2)`; tidak ada kolom `Float`.

---

## 7. Pemeliharaan

- Setiap perubahan `prisma/schema.prisma` wajib memperbarui diagram Mermaid, matriks relasi, dan kamus entitas.
- Setelah perubahan schema: `npx prisma validate`, `npx prisma db push`, lalu `npx prisma generate`.
- Dokumentasi terkait: `docs/API_CONTRACT.md` (kontrak endpoint), `docs/TERMIN_PEMBAYARAN_SEBAGAI_SUMBER_CASH_OUT.md`, `docs/FPB_ADDENDUM_OVERBUDGET.md`, `docs/PURCHASING_PO_MODULE.md`, dan `docs/ESTIMASI_BUDGET.md`.
