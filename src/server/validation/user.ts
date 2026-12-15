import { z } from 'zod';

import { isNonEmptyObject, SYSTEM_ROLES } from './common';

/**
 * Username adalah identitas login utama:
 * 3–32 karakter, diawali huruf/angka, boleh memuat titik, garis bawah, tanda
 * hubung. Selalu dinormalisasi menjadi huruf kecil.
 */
export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username minimal 3 karakter.')
  .max(32, 'Username maksimal 32 karakter.')
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/u,
    'Username hanya boleh memuat huruf, angka, titik, garis bawah, atau tanda hubung.',
  )
  .transform((value) => value.toLowerCase());

export const passwordSchema = z
  .string()
  .min(8, 'Password minimal 8 karakter.')
  .max(200, 'Password maksimal 200 karakter.');

/**
 * Payload login berbagi aturan username yang sama dengan pembuatan akun,
 * sehingga tidak ada perbedaan batas panjang/normalisasi antara login dan
 * pendaftaran pengguna.
 */
export const loginSchema = z.object({
  username: usernameSchema,
  password: z
    .string()
    .min(1, 'Password wajib diisi.')
    .max(200, 'Password terlalu panjang.'),
});

export const userNameSchema = z
  .string()
  .trim()
  .min(2, 'Nama lengkap minimal 2 karakter.')
  .max(120, 'Nama lengkap maksimal 120 karakter.');

const optionalEmailSchema = z
  .string()
  .trim()
  .max(200, 'Email terlalu panjang.')
  .transform((value) => value.toLowerCase())
  .pipe(z.email('Format email tidak valid.'))
  .nullish();

export const userCreateSchema = z.object({
  name: userNameSchema,
  username: usernameSchema,
  password: passwordSchema,
  role: z.enum(SYSTEM_ROLES),
  email: optionalEmailSchema,
});

export type UserCreateInput = z.infer<typeof userCreateSchema>;

export const userUpdateSchema = z
  .object({
    name: userNameSchema.optional(),
    username: usernameSchema.optional(),
    role: z.enum(SYSTEM_ROLES).optional(),
    isActive: z.boolean().optional(),
    password: passwordSchema.optional(),
  })
  .refine(isNonEmptyObject, 'Tidak ada perubahan pengguna yang dikirim.');

export type UserUpdateInput = z.infer<typeof userUpdateSchema>;

/**
 * Ganti password mandiri (semua role): wajib memverifikasi password saat ini.
 * Password baru tidak boleh sama dengan password lama.
 */
export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, 'Password saat ini wajib diisi.')
      .max(200, 'Password terlalu panjang.'),
    newPassword: passwordSchema,
  })
  .refine((value) => value.currentPassword !== value.newPassword, {
    message: 'Password baru harus berbeda dari password saat ini.',
    path: ['newPassword'],
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
