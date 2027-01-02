export type Role =
  | 'ADMIN'
  | 'DIREKSI'
  | 'ESTIMATOR'
  | 'PIC_PROYEK'
  | 'QS'
  | 'PM_PROYEK'
  | 'PURCHASING'
  | 'KEUANGAN'
  | 'ACCOUNTING'
  | 'ADMIN_PROYEK';

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrator',
  DIREKSI: 'Direksi',
  ESTIMATOR: 'Estimator',
  PIC_PROYEK: 'PIC Proyek',
  QS: 'QS (Quantity Surveyor)',
  PM_PROYEK: 'PM Proyek',
  PURCHASING: 'Purchasing',
  KEUANGAN: 'Keuangan',
  ACCOUNTING: 'Accounting',
  ADMIN_PROYEK: 'Admin Proyek',
};

/**
 * Role yang boleh membuka halaman Finance lintas proyek (`/finance/po`).
 * Dipakai bersama oleh navigasi, halaman, dan penegakan API.
 */
export const FINANCE_PO_ROLES: Role[] = ['ADMIN', 'DIREKSI', 'KEUANGAN', 'PURCHASING'];

/**
 * Role yang dapat melihat modul KBS (Kas Proyek Mingguan, `/finance/kbs`).
 * ADMIN (SystemRole) mendapat superadmin; PIC/PM Proyek -> ADMIN_PROYEK;
 * ADMIN_PROYEK (SystemRole) -> ADMIN_PROYEK, akses per proyek (project-scoped).
 * KEUANGAN/QS/DIREKSI -> peran yang sama, hanya pada proyek tempat terdaftar.
 */
export const KBS_ROLES: Role[] = [
  'ADMIN',
  'PIC_PROYEK',
  'PM_PROYEK',
  'ADMIN_PROYEK',
  'KEUANGAN',
  'QS',
  'DIREKSI',
];

/**
 * Role yang boleh membuka tab Purchasing (PO Purchasing, `/purchasing/po`).
 * KEUANGAN tidak termasuk: aksesnya hanya lewat Finance > Semua PO.
 */
export const PURCHASING_PO_ROLES: Role[] = ['ADMIN', 'DIREKSI', 'PURCHASING'];

/**
 * Role yang boleh membuka halaman Finance → Semua Tagihan.
 * PIC Proyek hanya melihat tagihan proyek tempat ia menjadi anggota.
 */
export const FINANCE_BILLING_ROLES: Role[] = ['ADMIN', 'DIREKSI', 'KEUANGAN', 'PIC_PROYEK'];

/**
 * Role yang boleh membuka tab Accounting → Nota Beli (mockup register invoice supplier).
 * ACCOUNTING adalah role utama; KEUANGAN dipertahankan agar akun lama tetap bisa masuk.
 * Mockup ini read-only terhadap PO/TTM: tidak mengubah logika modul tersebut.
 */
export const ACCOUNTING_NOTA_BELI_ROLES: Role[] = ['ADMIN', 'DIREKSI', 'ACCOUNTING', 'KEUANGAN'];

/**
 * Role yang boleh membuka modul Master Data (proyek, supplier, material, subkon).
 * Estimator memiliki akses yang sama dengan ADMIN pada modul master data.
 */
export const MASTER_DATA_ROLES: Role[] = ['ADMIN', 'ESTIMATOR'];

/**
 * Role yang boleh membuka modul Estimasi (Budget Proyek).
 * ADMIN & ESTIMATOR mengisi/mengubah/mengajukan; QS membaca, DIREKSI memutuskan.
 */
export const ESTIMATION_ROLES: Role[] = ['ADMIN', 'DIREKSI', 'ESTIMATOR', 'QS'];

/**
 * Role yang boleh membuka modul Operasional Kantor (FPB).
 * ADMIN mengelola dokumen & budget; DIREKSI, QS, dan PIC Proyek memutuskan approval.
 */
export const OPERASIONAL_ROLES: Role[] = ['ADMIN', 'DIREKSI', 'QS', 'PIC_PROYEK'];

/**
 * Modul mandiri Admin Proyek (`/admin-proyek`): kartu KBS, realisasi kas
 * proyek, transfer per pengirim, dan export Excel BKK.
 * ADMIN_PROYEK menginput realisasi; KEUANGAN mengoreksi dan menandai transfer.
 */
export const PROJECT_ADMIN_ROLES: Role[] = ['ADMIN', 'ADMIN_PROYEK', 'KEUANGAN'];
export const PROJECT_ADMIN_INPUT_ROLES: Role[] = ['ADMIN', 'ADMIN_PROYEK'];
export const PROJECT_ADMIN_REVIEW_ROLES: Role[] = ['ADMIN', 'KEUANGAN'];

/** Role yang boleh menyetujui atau menolak FPB pada tahapnya. */
export const OPERASIONAL_APPROVER_ROLES: Role[] = ['DIREKSI', 'QS', 'PIC_PROYEK'];

/**
 * Role yang boleh membuka tab Logistik Lapangan (TTM, Gudang Proyek, FPMP).
 * Tulis: ADMIN, PIC/PM Proyek. Role lain read-only.
 */
export const LOGISTICS_ROLES: Role[] = [
  'ADMIN',
  'DIREKSI',
  'PIC_PROYEK',
  'PM_PROYEK',
  'KEUANGAN',
  'PURCHASING',
];

export const LOGISTICS_WRITE_ROLES: Role[] = ['ADMIN', 'PIC_PROYEK', 'PM_PROYEK'];

/**
 * Role yang boleh membuka modul Laporan (rekap perbandingan lintas proyek).
 * Read-only; data dibatasi ProjectMember untuk role non-ADMIN/DIREKSI.
 */
export const REPORT_ROLES: Role[] = [
  'ADMIN',
  'DIREKSI',
  'ESTIMATOR',
  'QS',
  'PIC_PROYEK',
  'PM_PROYEK',
  'PURCHASING',
  'KEUANGAN',
];

/** Hanya ADMIN yang boleh membuat, mengubah, dan menghapus FPB. */
export function canManageMaterialRequest(role: string): boolean {
  return role === 'ADMIN';
}

export const FINANCE_PO_STATUS_LABELS: Record<string, string> = {
  FORECAST: 'Forecast',
  LUNAS: 'Lunas',
  OVERDUE: 'Overdue',
  JATUH_TEMPO: 'Jatuh Tempo',
  SEBAGIAN: 'Dibayar Sebagian',
  BELUM_DIBAYAR: 'Belum Dibayar',
};

/** Label status tampilan termin fleksibel PO (termasuk turunan OVERDUE). */
export const PO_PAYMENT_TERM_STATUS_LABELS: Record<string, string> = {
  BELUM_BAYAR: 'Belum Bayar',
  GIRO_BEREDAR: 'Giro Beredar',
  LUNAS: 'Lunas',
  OVERDUE: 'Overdue',
};

export const PO_PAYMENT_METHOD_LABELS: Record<string, string> = {
  TRANSFER: 'Transfer',
  GIRO: 'Giro',
  CASH: 'Tunai',
};

export const FINANCE_PO_VIEW_LABELS: Record<string, string> = {
  po: 'Per PO',
  termin: 'Per Termin',
};

/** Label status tampilan tagihan kontrak (termasuk turunan OVERDUE). */
export const FINANCE_BILLING_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Draft',
  DIAJUKAN: 'Diajukan',
  OVERDUE: 'Overdue',
  LUNAS: 'Lunas',
  SEMUA: 'Semua Status',
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  ADMIN: 'Akses penuh seluruh proyek dan konfigurasi sistem.',
  DIREKSI: 'Akses baca (read-only) seluruh proyek dan laporan.',
  ESTIMATOR: 'Mengisi dan mengubah budget estimasi material pada proyek yang ditugaskan.',
  PIC_PROYEK: 'Mengubah tanggal MOS dan menyetujui FPB pada proyek yang ditugaskan.',
  QS: 'Memverifikasi kuantitas, harga, dan addendum; menyetujui FPB pool Addendum.',
  PM_PROYEK: 'Mengubah tanggal MOS pada proyek yang ditugaskan.',
  PURCHASING: 'Mengelola pengadaan, termin pembayaran PO, dan nilai anggaran.',
  KEUANGAN: 'Mengelola progres rencana, verifikasi bayar, dan tutup periode.',
  ACCOUNTING: 'Mendaftarkan Nota Beli (invoice supplier) dari TTM yang sudah diterima.',
  ADMIN_PROYEK: 'Mengisi realisasi kas proyek dan melihat kartu KBS pada proyek yang ditugaskan.',
};

/** Warna badge per role (kelas Tailwind statis agar tidak dipurge). */
export const ROLE_BADGE_CLASS: Record<Role, string> = {
  ADMIN: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  DIREKSI: 'bg-amber-50 text-amber-700 ring-amber-200',
  ESTIMATOR: 'bg-cyan-50 text-cyan-700 ring-cyan-200',
  PIC_PROYEK: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  QS: 'bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200',
  PM_PROYEK: 'bg-teal-50 text-teal-700 ring-teal-200',
  PURCHASING: 'bg-sky-50 text-sky-700 ring-sky-200',
  KEUANGAN: 'bg-violet-50 text-violet-700 ring-violet-200',
  ACCOUNTING: 'bg-teal-50 text-teal-700 ring-teal-200',
  ADMIN_PROYEK: 'bg-orange-50 text-orange-700 ring-orange-200',
};

export function roleLabel(role: string): string {
  return ROLE_LABELS[role as Role] ?? role;
}

export function canManageProject(role: string): boolean {
  return role === 'ADMIN';
}

export function canEditMos(role: string): boolean {
  return role === 'ADMIN' || role === 'PIC_PROYEK' || role === 'PM_PROYEK';
}

export function canManageProcurement(role: string): boolean {
  return role === 'ADMIN' || role === 'PURCHASING';
}

export function canManageFinance(role: string): boolean {
  return role === 'ADMIN' || role === 'KEUANGAN' || role === 'ACCOUNTING';
}

export function isReadOnlyRole(role: string): boolean {
  return role === 'DIREKSI';
}

export const PROJECT_STATUS_LABELS: Record<string, string> = {
  PERENCANAAN: 'Perencanaan',
  AKTIF: 'Aktif',
  DITUNDA: 'Ditunda',
  SELESAI: 'Selesai',
  ARSIP: 'Arsip',
};

export const PROJECT_STATUS_CLASS: Record<string, string> = {
  PERENCANAAN: 'bg-slate-100 text-slate-700 ring-slate-200',
  AKTIF: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  DITUNDA: 'bg-amber-50 text-amber-700 ring-amber-200',
  SELESAI: 'bg-sky-50 text-sky-700 ring-sky-200',
  ARSIP: 'bg-slate-200 text-slate-600 ring-slate-300',
};

export const ACTION_LABELS: Record<string, string> = {
  CREATE: 'Tambah',
  UPDATE: 'Ubah',
  DELETE: 'Hapus',
};

export const ACTION_CLASS: Record<string, string> = {
  CREATE: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  UPDATE: 'bg-sky-50 text-sky-700 ring-sky-200',
  DELETE: 'bg-rose-50 text-rose-700 ring-rose-200',
};

export const ENTITY_LABELS: Record<string, string> = {
  Project: 'Proyek',
  Division: 'Divisi',
  Contract: 'Kontrak',
  MaterialBudgetItem: 'Item Anggaran',
  PurchaseOrderItem: 'Item PO',
  PoPaymentTerm: 'Termin Pembayaran PO',
  MonthlyProgressPlan: 'Progres Rencana',
  MonthlyProgressRealization: 'Progres Realisasi',
  ContractBilling: 'Tagihan Kontrak',
  PeriodSnapshot: 'Snapshot Periode',
  PeriodReopen: 'Buka Kembali Periode',
  ProjectMember: 'Anggota Proyek',
  Supplier: 'Master Supplier',
  MaterialMaster: 'Master Material',
  Subcontractor: 'Master Subkon',
  EstimationBudgetHeader: 'Kode Budget Estimasi',
  EstimationBudgetItem: 'Item Estimasi',
  MaterialRequest: 'Form Permintaan Barang',
  MaterialRequestItem: 'Item Permintaan Barang',
  MaterialRequestApproval: 'Tahap Approval FPB',
  BudgetFpb: 'FPB Addendum/Overbudget',
  BudgetFpbItem: 'Item FPB Addendum/Overbudget',
  BudgetFpbApproval: 'Tahap Approval FPB Addendum/Overbudget',
  User: 'Pengguna',
  ProjectOpeningBalance: 'Saldo Awal Proyek',
  ProjectSender: 'Pengirim Transfer',
  ProjectCashTransfer: 'Transfer Kas Proyek',
  ProjectCashRealization: 'Realisasi Kas Proyek',
  ProjectCashRealizationItem: 'Item Realisasi Kas Proyek',
};
