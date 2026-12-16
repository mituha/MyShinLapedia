import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['schema/__tests__/**/*.test.ts'],
    exclude: ['node_modules', 'app/**'],
  },
});
