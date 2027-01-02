import {
  ACCOUNTING_NOTA_BELI_ROLES,
  KBS_ROLES,
  ESTIMATION_ROLES,
  FINANCE_BILLING_ROLES,
  FINANCE_PO_ROLES,
  LOGISTICS_ROLES,
  MASTER_DATA_ROLES,
  OPERASIONAL_ROLES,
  PROJECT_ADMIN_ROLES,
  PURCHASING_PO_ROLES,
  REPORT_ROLES,
  type Role,
} from './roles';

/**
 * Konfigurasi navigasi Sidebar aplikasi.
 *
 * Modul ini murni (tanpa React/DOM) agar aturan tampil/sembunyi menu dapat
 * diuji terpisah dan dipakai konsisten oleh komponen Sidebar.
 */
export interface NavItem {
  href: string;
  label: string;
  description: string;
  roles: readonly Role[];
}

export interface NavGroup {
  id:
    | 'f2m'
    | 'accounting'
    | 'finance'
    | 'purchasing'
    | 'estimation'
    | 'operasional'
    | 'lapangan'
    | 'laporan'
    | 'master'
    | 'adminProyek';
  label: string;
  items: NavItem[];
}

const ALL_ROLES: readonly Role[] = [
  'ADMIN',
  'DIREKSI',
  'ESTIMATOR',
  'PIC_PROYEK',
  'QS',
  'PM_PROYEK',
  'PURCHASING',
  'KEUANGAN',
];

/**
 * Role yang melihat grup F2M (Portfolio Eksekutif).
 * ESTIMATOR tidak termasuk: sidebar-nya hanya Master Data dan Estimasi/Budget.
 */
const PORTFOLIO_ROLES: readonly Role[] = ALL_ROLES.filter((role) => role !== 'ESTIMATOR');

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: 'f2m',
    label: 'F2M',
    items: [
      {
        href: '/',
        label: 'Portfolio Eksekutif',
        description: 'Ringkasan seluruh proyek dan daftar proyek aktif.',
        roles: PORTFOLIO_ROLES,
      },
      {
        href: '/daftar_proyek',
        label: 'Daftar Proyek',
        description: 'Tabel daftar proyek dengan kolom kontrak, PO, dan cash flow.',
        roles: PORTFOLIO_ROLES,
      },
      {
        href: '/admin/users',
        label: 'Kelola Anggota',
        description: 'Manajemen akun pengguna dan penugasan proyek.',
        roles: ['ADMIN'],
      },
      {
        href: '/admin/activity-logs',
        label: 'Activity Log',
        description: 'Jejak audit terpusat seluruh mutasi data.',
        roles: ['ADMIN'],
      },
    ],
  },
  {
    id: 'accounting',
    label: 'Accounting',
    items: [
      {
        href: '/accounting/nota-beli',
        label: 'Nota Beli',
        description: 'Register invoice supplier dari TTM yang sudah diterima (mockup).',
        roles: ACCOUNTING_NOTA_BELI_ROLES,
      },
    ],
  },
  {
    id: 'finance',
    label: 'Finance',
    items: [
      {
        href: '/finance/po',
        label: 'Semua PO',
        description: 'Daftar Purchase Order lintas proyek beserta status pembayaran.',
        roles: FINANCE_PO_ROLES,
      },
      {
        href: '/finance/tagihan',
        label: 'Semua Tagihan',
        description: 'Daftar tagihan kontrak lintas proyek beserta status bayar dan jatuh tempo.',
        roles: FINANCE_BILLING_ROLES,
      },
      {
        href: '/finance/kbs',
        label: 'Kas Proyek Mingguan',
        description: 'Daftar Kas Proyek Mingguan (KBS) per proyek dengan alur (Draft → Keuangan → QS → Direksi).',
        roles: KBS_ROLES,
      },
    ],
  },
  {
    id: 'purchasing',
    label: 'Purchasing',
    items: [
      {
        href: '/purchasing/po',
        label: 'PO Purchasing',
        description: 'PO Master per proyek dengan approval Direksi dan penautan ke item PO F2M.',
        roles: PURCHASING_PO_ROLES,
      },
    ],
  },
  {
    id: 'estimation',
    label: 'Estimasi',
    items: [
      {
        href: '/estimasi/budget',
        label: 'Budget Proyek',
        description: 'Estimasi material dan tarikan per pekerjaan untuk setiap proyek.',
        roles: ESTIMATION_ROLES,
      },
    ],
  },
  {
    id: 'operasional',
    label: 'Operasional',
    items: [
      {
        href: '/operasional/fpb',
        label: 'Permintaan Barang',
        description: 'Form Permintaan Barang (FPB) material utama, bantu, dan non project.',
        roles: OPERASIONAL_ROLES,
      },
    ],
  },
  {
    id: 'lapangan',
    label: 'Lapangan',
    items: [
      {
        href: '/lapangan',
        label: 'Logistik Lapangan',
        description: 'TTM material masuk, saldo gudang proyek, dan FPMP material keluar.',
        roles: LOGISTICS_ROLES,
      },
    ],
  },
  {
    id: 'laporan',
    label: 'Laporan',
    items: [
      {
        href: '/laporan',
        label: 'Budget vs FPB',
        description: 'Rekap perbandingan qty budget estimasi terhadap permintaan FPB per material.',
        roles: REPORT_ROLES,
      },
      {
        href: '/laporan/material-price',
        label: 'Material Price',
        description: 'Cari harga satuan material dari PO yang sudah disetujui lintas proyek.',
        roles: REPORT_ROLES,
      },
    ],
  },
  {
    id: 'adminProyek',
    label: 'Admin Proyek',
    items: [
      {
        href: '/admin-proyek',
        label: 'Realisasi Kas Proyek',
        description:
          'Realisasi kas proyek, transfer per pengirim, kartu KBS, dan export Excel BKK.',
        roles: PROJECT_ADMIN_ROLES,
      },
    ],
  },
  {
    id: 'master',
    label: 'Master Data',
    items: [
      {
        href: '/master',
        label: 'Master Data',
        description: 'Master proyek, supplier, material (utama/bantu), dan subkon lintas proyek.',
        roles: MASTER_DATA_ROLES,
      },
    ],
  },
];

/**
 * Mengembalikan grup & item menu yang boleh dilihat oleh role tertentu.
 * Grup kosong dibuang agar sidebar tidak menampilkan judul tanpa isi.
 */
export function visibleNavigationFor(role: string): NavGroup[] {
  const castRole = role as Role;

  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.roles.includes(castRole)),
  })).filter((group) => group.items.length > 0);
}

/** Menandai item menu aktif: `/` hanya untuk root, sisanya prefix segmen. */
export function isNavItemActive(href: string, pathname: string): boolean {
  if (href === '/') {
    return pathname === '/';
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}
