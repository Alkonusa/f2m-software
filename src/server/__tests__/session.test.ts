import { SystemRole } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  SESSION_VERSION,
  signSessionToken,
  verifySessionToken,
} from '../auth/token';

const TEST_SECRET = 'unit-test-secret-yang-cukup-panjang-1234567890';

describe('Session token HMAC', () => {
  const previousSecret = process.env.AUTH_SECRET;

  beforeEach(() => {
    process.env.AUTH_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    if (previousSecret === undefined) {
      delete process.env.AUTH_SECRET;
    } else {
      process.env.AUTH_SECRET = previousSecret;
    }
  });

  it('sign lalu verify mengembalikan payload yang sama', async () => {
    const token = await signSessionToken({ id: 'user-1', role: SystemRole.ADMIN });
    const payload = await verifySessionToken(token);

    expect(payload).not.toBeNull();
    expect(payload?.v).toBe(SESSION_VERSION);
    expect(payload?.sub).toBe('user-1');
    expect(payload?.role).toBe(SystemRole.ADMIN);
    expect(payload?.exp).toBeGreaterThan(payload?.iat ?? 0);
  });

  it('menerima semua nilai SystemRole yang ada di schema', async () => {
    for (const role of Object.values(SystemRole)) {
      const token = await signSessionToken({ id: `user-${role}`, role });
      const payload = await verifySessionToken(token);

      expect(payload?.role, `role ${role} harus lolos verifikasi sesi`).toBe(role);
    }
  });

  it('menolak token kosong / malformed', async () => {
    expect(await verifySessionToken(null)).toBeNull();
    expect(await verifySessionToken('')).toBeNull();
    expect(await verifySessionToken('tanpa-titik')).toBeNull();
    expect(await verifySessionToken('.')).toBeNull();
    expect(await verifySessionToken('abc.def')).toBeNull();
  });

  it('menolak token yang payload-nya diubah', async () => {
    const token = await signSessionToken({ id: 'user-1', role: SystemRole.PIC_PROYEK });
    const [payloadPart, signaturePart] = token.split('.');
    const decoded = JSON.parse(atob(payloadPart.replace(/-/g, '+').replace(/_/g, '/'))) as {
      sub: string;
      role: string;
    };

    decoded.role = SystemRole.ADMIN;
    const forgedPayload = btoa(JSON.stringify(decoded))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/u, '');

    expect(await verifySessionToken(`${forgedPayload}.${signaturePart}`)).toBeNull();
  });

  it('menolak token dengan tanda tangan berbeda secret', async () => {
    const token = await signSessionToken({ id: 'user-1', role: SystemRole.DIREKSI });
    process.env.AUTH_SECRET = 'secret-lain-yang-juga-cukup-panjang-0987654321';

    expect(await verifySessionToken(token)).toBeNull();
  });

  it('menolak token kedaluwarsa', async () => {
    const token = await signSessionToken(
      { id: 'user-1', role: SystemRole.KEUANGAN },
      { ttlSeconds: -60 },
    );

    expect(await verifySessionToken(token)).toBeNull();
  });

  it('menolak role yang tidak dikenal', async () => {
    const token = await signSessionToken({ id: 'user-1', role: SystemRole.PURCHASING });
    const [payloadPart, signaturePart] = token.split('.');
    const decoded = JSON.parse(atob(payloadPart.replace(/-/g, '+').replace(/_/g, '/'))) as {
      role: string;
    };

    decoded.role = 'SUPERUSER';
    const forgedPayload = btoa(JSON.stringify(decoded))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/u, '');

    expect(await verifySessionToken(`${forgedPayload}.${signaturePart}`)).toBeNull();
  });
});
