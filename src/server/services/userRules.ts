import type { SystemRole } from '@prisma/client';

export type AdminTransitionBlockReason = 'LAST_ACTIVE_ADMIN';

export interface AdminTransitionState {
  /** ADMIN yang sedang melakukan perubahan (aktor). */
  isSelf: boolean;
  /** Jumlah ADMIN aktif sebelum perubahan (termasuk target bila aktif). */
  activeAdminCount: number;
  nextRole: SystemRole;
  nextActive: boolean;
}

export interface AdminTransitionDecision {
  allowed: boolean;
  reason?: AdminTransitionBlockReason;
  message?: string;
}

/**
 * Aturan murni: sistem tidak boleh kehilangan seluruh ADMIN aktif.
 *
 * - Menurunkan role atau menonaktifkan ADMIN terakhir selalu ditolak.
 * - Bila masih ada ADMIN aktif lain, perubahan diizinkan (termasuk terhadap
 *   akun sendiri).
 */
export function evaluateAdminTransition(state: AdminTransitionState): AdminTransitionDecision {
  const removesAdmin = state.nextRole !== 'ADMIN' || !state.nextActive;

  if (!removesAdmin) {
    return { allowed: true };
  }

  if (state.activeAdminCount <= 1) {
    return {
      allowed: false,
      reason: 'LAST_ACTIVE_ADMIN',
      message: state.isSelf
        ? 'Anda adalah satu-satunya ADMIN aktif. Promosikan ADMIN lain terlebih dahulu sebelum menurunkan role atau menonaktifkan akun sendiri.'
        : 'Akun ini adalah satu-satunya ADMIN aktif. Sistem harus selalu memiliki minimal satu ADMIN aktif.',
    };
  }

  return { allowed: true };
}
