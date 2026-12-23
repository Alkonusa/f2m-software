/**
 * Model tampilan dokumen cetak (FPB, PO, TTM).
 *
 * Model ini sengaja terpisah dari DTO server: mapper murni mengubah DTO menjadi
 * model siap cetak, sehingga template hanya mengurus tata letak dan seluruh
 * perhitungan dapat diuji dengan vitest tanpa React, Next, maupun Prisma.
 */

export interface PrintSignature {
  /** Label kolom tanda tangan, mis. "Menyetujui SM". */
  label: string;
  /** Nama penanda tangan; `null` berarti garis titik-titik (blanko asli). */
  name: string | null;
}

export interface PrintFooterInfo {
  /** Tanggal cetak sesuai gaya dokumen asli, mis. `23-Dec-2026`. */
  date: string;
  /** Jam cetak sesuai gaya dokumen asli, mis. `20:12:33`. */
  time: string;
}

// ---------------------------------------------------------------------------
// FPB (Formulir Permintaan Barang)
// ---------------------------------------------------------------------------

export interface FpbPrintLine {
  no: number;
  description: string;
  qty: string;
  uom: string;
  unitPrice: string;
  amount: string;
  note: string;
}

export interface FpbPrintModel {
  formNumber: string;
  requestNumber: string;
  date: string;
  projectCode: string;
  projectName: string;
  projectLocation: string;
  revision: string;
  statusLabel: string;
  items: FpbPrintLine[];
  note: string;
  approvedDate: string;
  signatures: PrintSignature[];
  /** Jumlah baris item per halaman cetak. */
  linesPerPage: number;
}

// ---------------------------------------------------------------------------
// PO (Purchase Order)
// ---------------------------------------------------------------------------

export interface PoPrintLine {
  no: number;
  description: string;
  qty: string;
  uom: string;
  unitPrice: string;
  discount: string;
  amount: string;
}

export interface PoPrintModel {
  poNumber: string;
  poDate: string;
  supplierName: string;
  contactPerson: string;
  contractNumber: string;
  fpbNumber: string;
  note: string;
  projectCode: string;
  projectName: string;
  deliveryAddress: string;
  items: PoPrintLine[];
  disc1Amount: string;
  disc2Amount: string;
  disc3Amount: string;
  subtotal: string;
  taxPercent: string;
  taxAmount: string;
  total: string;
  approvedDate: string;
  postedDate: string;
  signatures: PrintSignature[];
  linesPerPage: number;
}

// ---------------------------------------------------------------------------
// TTM (Tanda Terima Material)
// ---------------------------------------------------------------------------

export interface TtmPrintLine {
  no: number;
  description: string;
  qty: string;
  uom: string;
  note: string;
}

export interface TtmPrintModel {
  formNumber: string;
  systemNumber: string;
  date: string;
  projectCode: string;
  projectName: string;
  supplierName: string;
  poNumber: string;
  items: TtmPrintLine[];
  note: string;
  signatures: PrintSignature[];
  linesPerPage: number;
}
