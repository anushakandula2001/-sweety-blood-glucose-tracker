import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

try {
  process.loadEnvFile(fileURLToPath(new URL('backend/.env', import.meta.url)));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
if (!process.env.TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL (see backend/.env.example) to run these tests.');

const PORT = 4100;

// Runs the production build against the test database.
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, locale: 'en-GB', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'mobile', use: devices['Pixel 7'] },
  ],
  webServer: {
    command: 'node backend/src/server.js',
    url: `http://localhost:${PORT}/api/health`,
    // All tests share one address, and together they make more requests a minute than one patient may.
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL, PORT: String(PORT), NODE_ENV: 'test', RATE_LIMITS: 'false' },
  },
});
