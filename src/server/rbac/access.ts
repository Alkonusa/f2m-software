import type { Project, ProjectMember, SystemRole } from '@prisma/client';

import { db, type DbClient } from '../db';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../errors';
import type { AuthUser } from '../auth/currentUser';

export type AccessMode = 'read' | 'write';

export interface ProjectAccess {
  user: AuthUser;
  project: Project;
  membership: ProjectMember | null;
  effectiveRole: SystemRole;
  mode: AccessMode;
  isGlobalAccess: boolean;
}

export interface AuthorizeOptions {
  mode?: AccessMode;
  client?: DbClient;
  /**
   * Pengecualian eksplisit untuk prosedur darurat yang memang mengizinkan
   * DIREKSI melakukan mutasi (mis. buka kembali periode). Default: false.
   */
  allowDireksiWrite?: boolean;
}

/**
 * Guard akses proyek:
 * - `ADMIN` : akses penuh seluruh proyek.
 * - `DIREKSI`: baca seluruh proyek, seluruh mutasi ditolak (403).
 * - Role lain: wajib terdaftar sebagai `ProjectMember` proyek tersebut.
 */
export async function authorizeProjectAccess(
  userId: string,
  projectId: string,
  requiredRoles?: readonly SystemRole[],
  options: AuthorizeOptions = {},
): Promise<ProjectAccess> {
  const client = options.client ?? db;
  const mode = options.mode ?? 'read';

  if (!userId || !projectId) {
    throw new UnauthorizedError('Identitas pengguna dan proyek wajib disertakan.');
  }

  const user = await client.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true, email: true, name: true, role: true, isActive: true },
  });

  if (!user || !user.isActive) {
    throw new UnauthorizedError();
  }

  const project = await client.project.findUnique({ where: { id: projectId } });

  if (!project) {
    throw new NotFoundError('Proyek tidak ditemukan.');
  }

  const authUser: AuthUser = {
    id: user.id,
    username: user.username,
    email: user.email,
    name: user.name,
    role: user.role,
  };

  const isGlobalAccess = user.role === 'ADMIN' || user.role === 'DIREKSI';

  let membership: ProjectMember | null = null;

  if (!isGlobalAccess) {
    membership = await client.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
    });

    if (!membership) {
      throw new ForbiddenError('Anda tidak memiliki akses ke proyek ini.', {
        projectId,
        role: user.role,
      });
    }
  }

  const effectiveRole = membership?.projectRole ?? user.role;

  if (mode === 'write' && !options.allowDireksiWrite && user.role === 'DIREKSI') {
    throw new ForbiddenError('Role DIREKSI bersifat read-only dan tidak boleh mengubah data.');
  }

  if (mode === 'write' && !options.allowDireksiWrite && effectiveRole === 'DIREKSI') {
    throw new ForbiddenError('Role DIREKSI bersifat read-only dan tidak boleh mengubah data.');
  }

  if (requiredRoles && requiredRoles.length > 0) {
    const allowedByGlobal = user.role === 'ADMIN';
    const allowedByRole = requiredRoles.includes(effectiveRole) || requiredRoles.includes(user.role);

    if (!allowedByGlobal && !allowedByRole) {
      throw new ForbiddenError(
        `Role ${effectiveRole} tidak memiliki hak akses untuk operasi ini pada proyek tersebut.`,
        { requiredRoles, role: effectiveRole },
      );
    }
  }

  return { user: authUser, project, membership, effectiveRole, mode, isGlobalAccess };
}

/**
 * Guard untuk operasi non-proyek (mis. membuat proyek baru, manajemen user).
 * Wajib login dan memiliki salah satu role yang diminta.
 */
export async function authorizeGlobalAccess(
  userId: string,
  requiredRoles: readonly SystemRole[],
  options: { client?: DbClient } = {},
): Promise<AuthUser> {
  const client = options.client ?? db;
  const user = await client.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true, email: true, name: true, role: true, isActive: true },
  });

  if (!user || !user.isActive) {
    throw new UnauthorizedError();
  }

  if (requiredRoles.length > 0 && !requiredRoles.includes(user.role)) {
    throw new ForbiddenError(`Role ${user.role} tidak memiliki hak akses untuk operasi ini.`, {
      requiredRoles,
      role: user.role,
    });
  }

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

/** Menentukan apakah pengguna boleh membaca proyek tanpa melempar error. */
export async function canReadProject(userId: string, projectId: string): Promise<boolean> {
  try {
    await authorizeProjectAccess(userId, projectId, undefined, { mode: 'read' });
    return true;
  } catch {
    return false;
  }
}
