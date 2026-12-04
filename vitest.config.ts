import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@seed': path.resolve(__dirname, 'seed'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.{ts,mts}', 'tests/unit/**/*.test.{ts,tsx}'],
    exclude: ['node_modules', 'e2e', 'refs', '.next'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
  },
});
