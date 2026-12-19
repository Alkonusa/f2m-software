import { PrismaClient, type Prisma } from '@prisma/client';
import { compare } from 'bcryptjs';

import {
  changeOwnPassword,
  createUser,
  listAllUsers,
  resetUserPassword,
  updateUser,
} from '../src/server/services/userService';
import { AppError, normalizeError } from '../src/server/errors';
import { normalizeUsername } from '../src/server/auth/authenticate';

const prisma = new PrismaClient();

const TEST_USERNAME = 'verifikasi5';
const TEST_PASSWORD = 'verif12345';
const NEW_PASSWORD = 'passwordBaru123';

interface CheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

const checks: CheckResult[] = [];

function record(name: string, passed: boolean, detail: string): void {
  checks.push({ name, passed, detail });
  console.log(`${passed ? '[LULUS]' : '[GAGAL]'} ${name} — ${detail}`);
}

function isAppErrorWithStatus(error: unknown, status: number): boolean {
  return error instanceof AppError && error.status === status;
}

function hasResetMarker(value: Prisma.JsonValue): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    (value as Prisma.JsonObject).resetKredensial === true
  );
}

async function cleanup(): Promise<void> {
  const user = await prisma.user.findUnique({ where: { username: TEST_USERNAME } });

  if (!user) {
    return;
  }

  await prisma.activityLog.deleteMany({
    where: { OR: [{ userId: user.id }, { entityId: user.id }] },
  });
  await prisma.user.delete({ where: { id: user.id } });
}

async function main(): Promise<void> {
  console.log('Verifikasi Gelombang 5 — Username & Super-Admin');
  console.log('-----------------------------------------------');

  await cleanup();

  const admin = await prisma.user.findUnique({ where: { username: 'admin' } });
  const direksi = await prisma.user.findUnique({ where: { username: 'direksi' } });

  record(
    'Akun demo berbasis username',
    admin !== null &&
      direksi !== null &&
      admin.role === 'ADMIN' &&
      direksi.role === 'DIREKSI' &&
      admin.isActive &&
      direksi.isActive,
    `admin=${admin?.username ?? 'tidak ada'} (aktif=${admin?.isActive ?? false}), direksi=${direksi?.username ?? 'tidak ada'} (aktif=${direksi?.isActive ?? false})`,
  );

  if (!admin || !direksi || !admin.isActive || !direksi.isActive) {
    throw new Error(
      'Seeder demo belum dijalankan atau akun demo nonaktif. Jalankan `npx prisma db seed`.',
    );
  }

  record(
    'Normalisasi username',
    normalizeUsername('  Admin ') === 'admin',
    `normalizeUsername("  Admin ") = "${normalizeUsername('  Admin ')}"`,
  );

  const users = await listAllUsers(admin.id);
  record(
    'Daftar pengguna + proyek',
    users.length >= 5 && users.every((user) => Array.isArray(user.projects)),
    `${users.length} pengguna, ${users.find((user) => user.username === 'keuangan')?.projects.length ?? 0} proyek untuk keuangan`,
  );

  let forbidden = false;

  try {
    await listAllUsers(direksi.id);
  } catch (error) {
    forbidden = isAppErrorWithStatus(error, 403);
  }

  record('Guard ADMIN pada daftar pengguna', forbidden, 'DIREKSI ditolak 403');

  const created = await createUser(admin.id, {
    name: 'Pengguna Verifikasi',
    username: `  ${TEST_USERNAME.toUpperCase()} `,
    password: TEST_PASSWORD,
    role: 'PIC_PROYEK',
  });

  record(
    'Tambah anggota (username dinormalisasi)',
    created.username === TEST_USERNAME && created.role === 'PIC_PROYEK' && created.isActive,
    `${created.username} • ${created.role} • aktif=${created.isActive}`,
  );

  let duplicateRejected = false;

  try {
    await createUser(admin.id, {
      name: 'Duplikat',
      username: TEST_USERNAME,
      password: TEST_PASSWORD,
      role: 'DIREKSI',
    });
  } catch (error) {
    duplicateRejected = isAppErrorWithStatus(error, 409);
  }

  record('Username duplikat ditolak', duplicateRejected, 'HTTP 409 CONFLICT');

  const updated = await updateUser(admin.id, created.id, {
    name: 'Pengguna Verifikasi Baru',
    role: 'KEUANGAN',
    password: NEW_PASSWORD,
  });
  const updatedRecord = await prisma.user.findUniqueOrThrow({ where: { id: created.id } });
  const newPasswordValid = await compare(NEW_PASSWORD, updatedRecord.passwordHash);
  const oldPasswordValid = await compare(TEST_PASSWORD, updatedRecord.passwordHash);

  record(
    'Ubah role + reset password',
    updated.role === 'KEUANGAN' &&
      updated.name === 'Pengguna Verifikasi Baru' &&
      newPasswordValid &&
      !oldPasswordValid,
    `role=${updated.role}, password baru valid, password lama tidak berlaku`,
  );

  const deactivated = await updateUser(admin.id, created.id, { isActive: false });
  record(
    'Nonaktifkan & aktifkan akun',
    deactivated.isActive === false &&
      (await updateUser(admin.id, created.id, { isActive: true })).isActive === true,
    'isActive false → true',
  );

  const activeAdminCount = await prisma.user.count({
    where: { role: 'ADMIN', isActive: true },
  });

  if (activeAdminCount <= 1) {
    let lastAdminBlocked = false;
    let lastAdminDetail = '';

    try {
      await updateUser(admin.id, admin.id, { isActive: false });
    } catch (error) {
      lastAdminBlocked = isAppErrorWithStatus(error, 409);
      lastAdminDetail = error instanceof AppError ? error.message : 'gagal tanpa pesan';
    }

    record(
      'ADMIN terakhir tidak dapat dinonaktifkan',
      lastAdminBlocked,
      lastAdminDetail || 'ditolak',
    );

    let lastAdminDemoteBlocked = false;

    try {
      await updateUser(admin.id, admin.id, { role: 'DIREKSI' });
    } catch (error) {
      lastAdminDemoteBlocked = isAppErrorWithStatus(error, 409);
    }

    record(
      'ADMIN terakhir tidak dapat diturunkan role-nya',
      lastAdminDemoteBlocked,
      'HTTP 409 CONFLICT',
    );
  } else {
    // Data nyata bisa memiliki lebih dari satu ADMIN aktif; guard "ADMIN
    // terakhir" hanya relevan saat tersisa satu. Aturan murninya diuji di
    // src/server/__tests__/userRules.test.ts agar tidak mengubah akun nyata.
    record(
      'ADMIN terakhir tidak dapat dinonaktifkan',
      true,
      `dilewati: ada ${activeAdminCount} ADMIN aktif (diuji unit test)`,
    );
    record(
      'ADMIN terakhir tidak dapat diturunkan role-nya',
      true,
      `dilewati: ada ${activeAdminCount} ADMIN aktif (diuji unit test)`,
    );
  }

  let resetForbidden = false;

  try {
    await resetUserPassword(direksi.id, created.id);
  } catch (error) {
    resetForbidden = isAppErrorWithStatus(error, 403);
  }

  record('Guard ADMIN pada reset password', resetForbidden, 'DIREKSI ditolak 403');

  const resetResult = await resetUserPassword(admin.id, created.id);
  const resetRecord = await prisma.user.findUniqueOrThrow({ where: { id: created.id } });
  const temporaryPasswordValid = await compare(
    resetResult.temporaryPassword,
    resetRecord.passwordHash,
  );
  const previousPasswordInvalid = !(await compare(NEW_PASSWORD, resetRecord.passwordHash));

  record(
    'Reset password 1-klik (password sementara)',
    resetResult.temporaryPassword.length === 12 &&
      temporaryPasswordValid &&
      previousPasswordInvalid,
    `panjang=${resetResult.temporaryPassword.length}, hash cocok, password lama tidak berlaku`,
  );

  let wrongCurrentPasswordRejected = false;

  try {
    await changeOwnPassword(created.id, {
      currentPassword: 'passwordSalah123',
      newPassword: 'mandiriBaru123',
    });
  } catch (error) {
    wrongCurrentPasswordRejected = isAppErrorWithStatus(error, 401);
  }

  record(
    'Ganti password mandiri menolak password saat ini salah',
    wrongCurrentPasswordRejected,
    'HTTP 401',
  );

  await changeOwnPassword(created.id, {
    currentPassword: resetResult.temporaryPassword,
    newPassword: 'mandiriBaru123',
  });

  const selfChangedRecord = await prisma.user.findUniqueOrThrow({ where: { id: created.id } });
  const selfChangedValid = await compare('mandiriBaru123', selfChangedRecord.passwordHash);
  const temporaryPasswordInvalid = !(await compare(
    resetResult.temporaryPassword,
    selfChangedRecord.passwordHash,
  ));

  record(
    'Ganti password mandiri berhasil',
    selfChangedValid && temporaryPasswordInvalid,
    'password baru valid, password sementara tidak berlaku',
  );

  let reusedPasswordRejected = false;

  try {
    await changeOwnPassword(created.id, {
      currentPassword: 'mandiriBaru123',
      newPassword: 'mandiriBaru123',
    });
  } catch (error) {
    reusedPasswordRejected = normalizeError(error).status === 422;
  }

  record(
    'Ganti password menolak pemakaian ulang password',
    reusedPasswordRejected,
    'HTTP 422',
  );

  const logs = await prisma.activityLog.findMany({
    where: { entityName: 'User', entityId: created.id },
    orderBy: { createdAt: 'asc' },
  });
  const resetLog = logs.find((log) => hasResetMarker(log.newValue ?? {}));
  const serializedLogs = JSON.stringify(logs.map((log) => log.newValue));

  record(
    'Audit trail CREATE & UPDATE',
    logs.some((log) => log.action === 'CREATE') &&
      logs.some((log) => log.action === 'UPDATE') &&
      resetLog !== undefined,
    `${logs.length} entri, penanda reset kredensial tercatat`,
  );

  record(
    'Tidak ada hash password di audit log',
    !serializedLogs.includes('$2b$') && !serializedLogs.includes('passwordHash'),
    'audit bersih dari data sensitif',
  );

  const adminResetLog = logs.find((log) => {
    const value = log.newValue;

    return (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      (value as Prisma.JsonObject).sumberReset === 'ADMIN'
    );
  });
  const selfChangeLog = logs.find((log) => {
    const value = log.newValue;

    return (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      (value as Prisma.JsonObject).sumberReset === 'MANDIRI'
    );
  });

  record(
    'Audit reset & ganti password',
    adminResetLog !== undefined && selfChangeLog !== undefined,
    'sumberReset ADMIN & MANDIRI tercatat',
  );

  await cleanup();
  console.log('Data uji verifikasi dibersihkan.');

  const failed = checks.filter((check) => !check.passed);

  console.log('-----------------------------------------------');
  console.log(`${checks.length - failed.length}/${checks.length} pemeriksaan lulus.`);

  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main()
  .catch(async (error: unknown) => {
    console.error(error);
    process.exitCode = 1;
    await cleanup();
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
