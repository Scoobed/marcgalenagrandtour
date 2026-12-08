import { defineConfig } from '@playwright/test';
const port = process.env.TEST_PORT ?? '4321';
export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: `http://127.0.0.1:${port}`, reducedMotion: 'reduce' },
  webServer: {
    command: `npm run preview -- --host 127.0.0.1 --port ${port}`,
    url: `http://127.0.0.1:${port}${process.env.TEST_BASE_PATH ?? ''}/`,
    reuseExistingServer: !process.env.CI,
  },
});
