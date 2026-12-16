import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    testTimeout: 20_000, // password hashing is slow on purpose
    fileParallelism: false, // the API tests share one database
  },
});
