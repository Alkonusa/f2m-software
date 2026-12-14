import { Prisma, type SystemRole } from '@prisma/client';

import { generateTemporaryPassword, hashPassword, verifyPassword } from '../auth/password';
import { normalizeUsername } from '../auth/authenticate';
import { db, withTransaction } from '../db';
import { ConflictError, NotFoundError, UnauthorizedError, ValidationError } from '../errors';
import { assertFieldPermissions, authorizeGlobalAccess, logActivity } from '../rbac';
import {
  changePasswordSchema,
  idString,
  userCreateSchema,
  userUpdateSchema,
  type ChangePasswordInput,
  type UserCreateInput,
  type UserUpdateInput,
} from '../validation';
import { evaluateAdminTransition } from './userRules';

/** Proyek yang diikuti pengguna beserta role proyeknya (bila ada). */
export interface AdminUserProjectDTO {
  id: string;
  code: string;
  name: string;
  projectRole: SystemRole | null;
}

/** Data pengguna untuk halaman super-admin "Kelola Anggota". */
export interface AdminUserDTO {
  id: string;
  name: string;
  username: string;
  email: string | null;
  role: SystemRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  projects: AdminUserProjectDTO[];
  /** True bila baris ini adalah akun yang sedang login. */
  isSelf: boolean;
}

/** Hasil reset password 1-klik: password sementara hanya dikembalikan sekali. */
export interface ResetUserPasswordResult {
  user: AdminUserDTO;
  temporaryPassword: string;
}

const USER_SELECT = {
  id: true,
  name: true,
  username: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const;

interface UserRecord {
  id: string;
  name: string;
  username: string;
  email: string | null;
  role: SystemRole;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface MembershipRecord {
  projectRole: SystemRole | null;
  project: { id: string; code: string; name: string };
}

function toAdminUserDto(
  user: UserRecord,
  memberships: readonly MembershipRecord[],
  viewerId: string,
): AdminUserDTO {
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    projects: memberships
      .map((membership) => ({
        id: membership.project.id,
        code: membership.project.code,
        name: membership.project.name,
        projectRole: membership.projectRole,
      }))
      .sort((left, right) => left.code.localeCompare(right.code)),
    isSelf: user.id === viewerId,
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/** Seluruh pengguna (aktif maupun nonaktif) + proyek yang diikuti — khusus ADMIN. */
export async function listAllUsers(viewerId: string): Promise<AdminUserDTO[]> {
  await authorizeGlobalAccess(viewerId, ['ADMIN']);

  const users = await db.user.findMany({
    select: {
      ...USER_SELECT,
      memberships: {
        select: {
          projectRole: true,
          project: { select: { id: true, code: true, name: true } },
        },
      },
    },
    orderBy: [{ role: 'asc' }, { name: 'asc' }],
  });

  return users.map((user) => toAdminUserDto(user, user.memberships, viewerId));
}

/**
 * Menambah anggota baru: cukup Nama Lengkap, Username, Password, Role Global.
 * Hanya ADMIN; setiap pembuatan dicatat ke `ActivityLog`.
 */
export async function createUser(
  actorId: string,
  input: UserCreateInput,
): Promise<AdminUserDTO> {
  const actor = await authorizeGlobalAccess(actorId, ['ADMIN']);
  const parsed = userCreateSchema.parse(input);

  assertFieldPermissions(
    actor.role,
    'User',
    {
      username: parsed.username,
      email: parsed.email ?? undefined,
      name: parsed.name,
      role: parsed.role,
      isActive: true,
      passwordHash: 'baru',
    },
    'CREATE',
  );

  const existing = await db.user.findFirst({
    where: {
      OR: [
        { username: normalizeUsername(parsed.username) },
        ...(parsed.email ? [{ email: parsed.email }] : []),
      ],
    },
    select: { username: true, email: true },
  });

  if (existing) {
    throw new ConflictError(
      existing.username === parsed.username
        ? `Username "${parsed.username}" sudah digunakan.`
        : `Email "${parsed.email}" sudah digunakan.`,
      { field: existing.username === parsed.username ? 'username' : 'email' },
    );
  }

  const passwordHash = await hashPassword(parsed.password);

  try {
    const created = await withTransaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username: normalizeUsername(parsed.username),
          email: parsed.email ?? null,
          name: parsed.name,
          passwordHash,
          role: parsed.role,
          isActive: true,
        },
        select: USER_SELECT,
      });

      await logActivity(
        {
          userId: actorId,
          action: 'CREATE',
          entityName: 'User',
          entityId: user.id,
          newValue: {
            name: user.name,
            username: user.username,
            email: user.email,
            role: user.role,
            isActive: user.isActive,
          },
        },
        tx,
      );

      return user;
    });

    return toAdminUserDto(created, [], actorId);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ConflictError(`Username "${parsed.username}" sudah digunakan.`, {
        field: 'username',
      });
    }

    throw error;
  }
}

/**
 * Mengubah data pengguna: nama, username, role global, status aktif, dan/atau
 * reset password. Guard mencegah sistem kehilangan seluruh ADMIN aktif.
 */
export async function updateUser(
  actorId: string,
  targetUserId: string,
  input: UserUpdateInput,
): Promise<AdminUserDTO> {
  const actor = await authorizeGlobalAccess(actorId, ['ADMIN']);
  const targetId = idString.parse(targetUserId);
  const parsed = userUpdateSchema.parse(input);

  assertFieldPermissions(
    actor.role,
    'User',
    {
      name: parsed.name,
      username: parsed.username,
      role: parsed.role,
      isActive: parsed.isActive,
      passwordHash: parsed.password === undefined ? undefined : 'reset',
    },
    'UPDATE',
  );

  const target = await db.user.findUnique({
    where: { id: targetId },
    select: {
      ...USER_SELECT,
      memberships: {
        select: {
          projectRole: true,
          project: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });

  if (!target) {
    throw new NotFoundError('Pengguna tidak ditemukan.');
  }

  const nextRole = parsed.role ?? target.role;
  const nextActive = parsed.isActive ?? target.isActive;
  const removesActiveAdmin =
    target.role === 'ADMIN' && target.isActive && (nextRole !== 'ADMIN' || !nextActive);

  if (removesActiveAdmin) {
    const activeAdminCount = await db.user.count({
      where: { role: 'ADMIN', isActive: true },
    });

    const decision = evaluateAdminTransition({
      isSelf: actorId === target.id,
      activeAdminCount,
      nextRole,
      nextActive,
    });

    if (!decision.allowed) {
      throw new ConflictError(decision.message ?? 'Perubahan role/status ditolak.', {
        reason: decision.reason,
      });
    }
  }

  if (parsed.username !== undefined && parsed.username !== target.username) {
    const usernameTaken = await db.user.findUnique({
      where: { username: parsed.username },
      select: { id: true },
    });

    if (usernameTaken && usernameTaken.id !== target.id) {
      throw new ConflictError(`Username "${parsed.username}" sudah digunakan.`, {
        field: 'username',
      });
    }
  }

  const passwordHash = parsed.password === undefined ? undefined : await hashPassword(parsed.password);

  try {
    const updated = await withTransaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: target.id },
        data: {
          ...(parsed.name === undefined ? {} : { name: parsed.name }),
          ...(parsed.username === undefined
            ? {}
            : { username: normalizeUsername(parsed.username) }),
          ...(parsed.role === undefined ? {} : { role: parsed.role }),
          ...(parsed.isActive === undefined ? {} : { isActive: parsed.isActive }),
          ...(passwordHash === undefined ? {} : { passwordHash }),
        },
        select: USER_SELECT,
      });

      await logActivity(
        {
          userId: actorId,
          action: 'UPDATE',
          entityName: 'User',
          entityId: user.id,
          oldValue: {
            name: target.name,
            username: target.username,
            email: target.email,
            role: target.role,
            isActive: target.isActive,
          },
          newValue: {
            name: user.name,
            username: user.username,
            email: user.email,
            role: user.role,
            isActive: user.isActive,
            resetKredensial: parsed.password !== undefined,
          },
        },
        tx,
      );

      return user;
    });

    return toAdminUserDto(updated, target.memberships, actorId);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ConflictError('Username atau email sudah digunakan.', { field: 'username' });
    }

    throw error;
  }
}

/**
 * Reset password 1-klik oleh ADMIN: password diganti menjadi password sementara
 * acak. Password sementara hanya dikembalikan pada respons ini (tidak pernah
 * disimpan di database dalam bentuk plaintext maupun dicatat di audit log).
 */
export async function resetUserPassword(
  actorId: string,
  targetUserId: string,
): Promise<ResetUserPasswordResult> {
  const actor = await authorizeGlobalAccess(actorId, ['ADMIN']);
  const targetId = idString.parse(targetUserId);

  assertFieldPermissions(actor.role, 'User', { passwordHash: 'reset' }, 'UPDATE');

  const target = await db.user.findUnique({
    where: { id: targetId },
    select: {
      ...USER_SELECT,
      memberships: {
        select: {
          projectRole: true,
          project: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });

  if (!target) {
    throw new NotFoundError('Pengguna tidak ditemukan.');
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  const updated = await withTransaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: target.id },
      data: { passwordHash },
      select: USER_SELECT,
    });

    await logActivity(
      {
        userId: actorId,
        action: 'UPDATE',
        entityName: 'User',
        entityId: user.id,
        oldValue: {
          username: target.username,
          role: target.role,
          isActive: target.isActive,
        },
        newValue: {
          username: user.username,
          role: user.role,
          isActive: user.isActive,
          resetKredensial: true,
          sumberReset: 'ADMIN',
        },
      },
      tx,
    );

    return user;
  });

  return {
    user: toAdminUserDto(updated, target.memberships, actorId),
    temporaryPassword,
  };
}

/**
 * Ganti password mandiri untuk pengguna yang sedang login (semua role).
 * Wajib memverifikasi password saat ini dan menolak pemakaian ulang password
 * lama. Setiap perubahan dicatat ke `ActivityLog` tanpa data sensitif.
 */
export async function changeOwnPassword(
  actorId: string,
  input: ChangePasswordInput,
): Promise<void> {
  const parsed = changePasswordSchema.parse(input);

  const user = await db.user.findUnique({
    where: { id: actorId },
    select: { id: true, username: true, isActive: true, passwordHash: true },
  });

  if (!user || !user.isActive) {
    throw new UnauthorizedError();
  }

  const isCurrentPasswordValid = await verifyPassword(parsed.currentPassword, user.passwordHash);

  if (!isCurrentPasswordValid) {
    throw new UnauthorizedError('Password saat ini salah.', {
      fieldErrors: { currentPassword: ['Password saat ini salah.'] },
    });
  }

  const isReusedPassword = await verifyPassword(parsed.newPassword, user.passwordHash);

  if (isReusedPassword) {
    throw new ValidationError('Password baru harus berbeda dari password saat ini.', {
      fieldErrors: { newPassword: ['Password baru harus berbeda dari password saat ini.'] },
    });
  }

  const passwordHash = await hashPassword(parsed.newPassword);

  await withTransaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    await logActivity(
      {
        userId: actorId,
        action: 'UPDATE',
        entityName: 'User',
        entityId: user.id,
        oldValue: { username: user.username },
        newValue: {
          username: user.username,
          resetKredensial: true,
          sumberReset: 'MANDIRI',
        },
      },
      tx,
    );
  });
}

/** Ringkasan jumlah pengguna untuk dashboard admin (opsional, dipakai UI). */
export async function getUserStats(viewerId: string): Promise<{
  total: number;
  active: number;
  inactive: number;
  admins: number;
}> {
  await authorizeGlobalAccess(viewerId, ['ADMIN']);

  const [total, active, admins] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { isActive: true } }),
    db.user.count({ where: { role: 'ADMIN', isActive: true } }),
  ]);

  return { total, active, inactive: total - active, admins };
}
