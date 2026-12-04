import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // R3F uses many unknown JSX props (position, args, attach...).
      'react/no-unknown-property': 'off',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  globalIgnores(['.next/**', 'node_modules/**', 'refs/**', 'out/**', 'test-results/**', 'playwright-report/**', 'tmp/**', 'next-env.d.ts', 'public/**']),
]);
