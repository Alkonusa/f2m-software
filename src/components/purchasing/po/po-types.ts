import type { PoDiscountType, PoTaxMode } from '@/core/engine/poTotals';

export type PoPreviewStatus = 'DRAFT' | 'DIAJUKAN' | 'DISETUJUI' | 'REVISI';

export type PoPreviewMode = 'CREATE' | 'UPDATE';

export const PO_PREVIEW_STATUS_LABELS: Record<PoPreviewStatus, string> = {
  DRAFT: 'Draft',
  DIAJUKAN: 'Diajukan',
  DISETUJUI: 'Disetujui',
  REVISI: 'Revisi',
};

export const PO_PREVIEW_STATUS_ORDER: PoPreviewStatus[] = [
  'DRAFT',
  'DIAJUKAN',
  'DISETUJUI',
  'REVISI',
];

export interface PoPreviewLine {
  id: string;
  fpbNo: string;
  budgetNo: string;
  description: string;
  material: string;
  qty: string;
  unit: string;
  price: string;
  discType: PoDiscountType;
  discValue: string;
  budgetPrice: string;
  note: string;
}

export interface PoPreviewHeader {
  id: string;
  poNumber: string;
  poDate: string;
  supplier: string;
  status: PoPreviewStatus;
  revision: boolean;
  ttm: boolean;
  poType: 'PROJECT' | 'SBY' | 'GSO';
  kerjaTambah?: boolean;
  flagYda?: boolean;
  flagGn1?: boolean;
  flagDasa?: boolean;
  projectCode: string;
  projectName: string;
  poRef: string;
  payType: 'CASH' | 'TRANSFER' | 'GIRO' | 'KREDIT';
  deliveryAddress: string;
  invoiceAddress: string;
  sendDate: string;
  currency: 'IDR';
  currencyRate: string;
  disc1Type: PoDiscountType;
  disc1: string;
  disc2Type: PoDiscountType;
  disc2: string;
  disc3Type: PoDiscountType;
  disc3: string;
  taxMode: PoTaxMode;
  taxType: 'PPN' | 'PPH';
  taxPercent: string;
  materialPercent: string;
  note: string;
  paymentRule: string;
  lastUpdatedBy: string;
  lastUpdatedAt: string;
  sendToProjectManager: boolean;
  revisionReason: string;
  revisionNote: string;
  budgetPool: string;
  lines: PoPreviewLine[];
}

export const PO_TYPE_LABELS: Record<PoPreviewHeader['poType'], string> = {
  PROJECT: 'Project',
  SBY: 'SBY',
  GSO: 'GSO',
};

export const PO_PAY_TYPE_LABELS: Record<PoPreviewHeader['payType'], string> = {
  CASH: 'CASH',
  TRANSFER: 'TRANSFER',
  GIRO: 'GIRO',
  KREDIT: 'KREDIT',
};

export const PO_TAX_MODE_LABELS: Record<PoTaxMode, string> = {
  NON_TAX: 'Non Tax',
  TAXABLE: 'Taxable',
  INCLUDE_TAX: 'Include Tax',
};

export function createEmptyPo(): PoPreviewHeader {
  return {
    id: `po-baru-${Math.random().toString(36).slice(2, 8)}`,
    poNumber: '',
    poDate: '',
    supplier: '',
    status: 'DRAFT',
    revision: false,
    ttm: false,
    poType: 'PROJECT',
    projectCode: 'CTR',
    projectName: '',
    poRef: '',
    payType: 'TRANSFER',
    deliveryAddress: '',
    invoiceAddress: '',
    sendDate: '',
    currency: 'IDR',
    currencyRate: '1',
    disc1Type: 'PERCENTAGE',
    disc1: '0',
    disc2Type: 'PERCENTAGE',
    disc2: '0',
    disc3Type: 'PERCENTAGE',
    disc3: '0',
    taxMode: 'TAXABLE',
    taxType: 'PPN',
    taxPercent: '11',
    materialPercent: '0',
    note: '',
    paymentRule: '',
    lastUpdatedBy: 'Anda',
    lastUpdatedAt: new Date().toISOString(),
    sendToProjectManager: false,
    revisionReason: '',
    revisionNote: '',
    budgetPool: '0',
    lines: [],
  };
}

export function createEmptyLine(index: number): PoPreviewLine {
  return {
    id: `line-baru-${index}-${Math.random().toString(36).slice(2, 6)}`,
    fpbNo: '',
    budgetNo: '',
    description: '',
    material: '',
    qty: '1',
    unit: 'pcs',
    price: '0',
    discType: 'PERCENTAGE',
    discValue: '0',
    budgetPrice: '0',
    note: '',
  };
}
