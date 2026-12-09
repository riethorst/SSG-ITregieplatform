import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://regie:regie@localhost:5432/regie_test',
      APP_DATABASE_URL: process.env.TEST_APP_DATABASE_URL ?? 'postgres://regie_app:regie_app@localhost:5432/regie_test',
      PUBLIC_URL: 'http://localhost:3999',
      APP_SECRET: 'test-secret-0123456789-0123456789-abcdef',
      LOG_LEVEL: 'silent',
    },
  },
});
