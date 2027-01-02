export interface DemoAccount {
  username: string;
  role:
    | 'ADMIN'
    | 'DIREKSI'
    | 'PIC_PROYEK'
    | 'PM_PROYEK'
    | 'PURCHASING'
    | 'KEUANGAN'
    | 'ACCOUNTING'
    | 'ESTIMATOR'
    | 'QS'
    | 'ADMIN_PROYEK';
  name: string;
}

/**
 * Daftar akun demo yang dibuat oleh `prisma/seed.ts`.
 * Password TIDAK disimpan di sini agar modul ini aman diimpor oleh komponen
 * client maupun server component.
 */
export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { username: 'admin', role: 'ADMIN', name: 'Administrator Sistem' },
  { username: 'direksi', role: 'DIREKSI', name: 'Direksi F2M' },
  { username: 'pic', role: 'PIC_PROYEK', name: 'PIC Proyek' },
  { username: 'pm', role: 'PM_PROYEK', name: 'PM Proyek' },
  { username: 'purchasing', role: 'PURCHASING', name: 'Staf Purchasing' },
  { username: 'keuangan', role: 'KEUANGAN', name: 'Staf Keuangan' },
  { username: 'accounting', role: 'ACCOUNTING', name: 'Admin Accounting' },
  { username: 'estimator', role: 'ESTIMATOR', name: 'Estimator Budget' },
  { username: 'qs', role: 'QS', name: 'Quantity Surveyor' },
  { username: 'adminproyek', role: 'ADMIN_PROYEK', name: 'Admin Proyek' },
] as const;

/** Password default seeder demo. Hanya dipakai di sisi server (Server Action). */
const DEFAULT_DEMO_PASSWORD = 'f2m12345';

export function findDemoAccountByRole(role: string): DemoAccount | undefined {
  return DEMO_ACCOUNTS.find((account) => account.role === role);
}

/**
 * Mengembalikan password akun demo hanya pada lingkungan non-produksi.
 * Nilai ini tidak pernah dikirim ke browser: dipakai oleh Server Action untuk
 * melakukan login satu-klik tanpa menaruh kredensial pada query URL.
 */
export function resolveDemoPassword(): string | null {
  if (process.env.NODE_ENV === 'production') {
    return null;
  }

  const fromEnv = process.env.DEMO_ACCOUNT_PASSWORD?.trim();

  return fromEnv !== undefined && fromEnv !== '' ? fromEnv : DEFAULT_DEMO_PASSWORD;
}
