import path from 'node:path';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(process.cwd(), 'src'),
    },
  },
  test: {
    environment: 'node',
    include: [
      'src/core/engine/__tests__/**/*.test.ts',
      'src/server/__tests__/**/*.test.ts',
    ],
    globals: false,
    testTimeout: 15_000,
    reporters: 'default',
  },
});
