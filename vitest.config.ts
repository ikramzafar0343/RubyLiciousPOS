import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    pool: 'forks',
    testTimeout: 30_000,
    hookTimeout: 30_000,
    projects: [
      {
        extends: true,
        resolve: { alias: { '@': fileURLToPath(new URL('./desktop-app/frontend/src', import.meta.url)) } },
        test: { name: 'device', include: ['shared/**/*.test.ts', 'desktop-app/**/*.test.ts'] },
      },
      {
        extends: true,
        resolve: { alias: { '@': fileURLToPath(new URL('./mobile-app/frontend/src', import.meta.url)) } },
        test: { name: 'phone', include: ['mobile-app/**/*.test.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'cloud',
          include: ['cloud/**/*.test.ts', 'tests/**/*.test.ts'],
          globalSetup: ['cloud/database/test-support/startTestPostgres.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'screens',
          include: ['tests/screens/**/*.screen.ts'],
          globalSetup: ['cloud/database/test-support/startTestPostgres.ts', 'tests/screens/electronPath.ts'],
          testTimeout: 60_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'packed',
          include: ['tests/packed/**/*.packed.ts'],
          globalSetup: ['cloud/database/test-support/startTestPostgres.ts'],
          testTimeout: 60_000,
        },
      },
    ],
  },
});
