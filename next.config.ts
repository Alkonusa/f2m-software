import os from "node:os";

import type { NextConfig } from "next";

/**
 * Origin yang diizinkan memakai resource khusus development (`/_next/hmr`,
 * chunk dev, dan endpoint internal Next.js).
 *
 * Bila tidak didaftarkan, Next.js memblokir request lintas origin sehingga
 * halaman tetap tampil (SSR) tetapi **tidak pernah ter-hydrate**: tombol tidak
 * bereaksi dan form melakukan submit GET bawaan browser — yang membuat
 * username/password bocor ke query URL.
 *
 * Nilai default diambil dari alamat IPv4 lokal mesin ini supaya akses lewat
 * `http://<ip-lan>:3000` (mis. dari perangkat lain) tetap interaktif.
 * Dapat ditimpa dengan `ALLOWED_DEV_ORIGINS="host1,host2"` (tanpa skema/port).
 */
function resolveAllowedDevOrigins(): string[] {
  const fromEnv = process.env.ALLOWED_DEV_ORIGINS?.split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (fromEnv !== undefined && fromEnv.length > 0) {
    return fromEnv;
  }

  const localAddresses = Object.values(os.networkInterfaces())
    .flat()
    .filter(
      (entry): entry is os.NetworkInterfaceInfo =>
        entry !== undefined && entry.family === "IPv4" && !entry.internal,
    )
    .map((entry) => entry.address);

  return [...new Set(localAddresses)];
}

const nextConfig: NextConfig = {
  /* Keluaran standalone agar image Docker produksi ringkas (server.js mandiri). */
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  allowedDevOrigins: resolveAllowedDevOrigins(),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
