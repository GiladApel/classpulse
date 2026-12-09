import { defineConfig } from '@playwright/test';

// E2E scenarios of docs/08-stp-std.md §3. Needs the local PocketBase (docker compose up -d pocketbase).
// Starts its own API (MockProvider, 5 s QR windows) on :8788 and the built web app (vite preview) on :5174, so the dev servers can keep running.
// Locally it runs on the installed Edge; CI runs Chromium and WebKit (Safari's engine, as on iPhones).
const CI = !!process.env.CI;

export default defineConfig({
  testDir: '.',
  testIgnore: ['demo/**', 'screens/**'], // the backup demo video and the doc screenshots have their own configs
  timeout: CI ? 90_000 : 240_000, // this OneDrive/Edge machine runs the same steps ~10x slower than CI
  workers: 1,
  retries: CI ? 1 : 0,
  reporter: CI ? [['list'], ['html', { open: 'never', outputFolder: '../playwright-report' }]] : [['list']],
  use: {
    baseURL: 'http://localhost:5174',
    trace: 'retain-on-failure',
  },
  projects: CI
    ? [
        { name: 'chromium', use: { browserName: 'chromium' } },
        { name: 'webkit', use: { browserName: 'webkit' } },
      ]
    : [{ name: 'edge', use: { channel: 'msedge' } }],
  webServer: [
    {
      command: 'node --import tsx src/index.ts',
      cwd: '../apps/api',
      url: 'http://127.0.0.1:8788/health',
      env: { PORT: '8788', LLM_PROVIDER: 'mock', QR_WINDOW_SEC: '5', ADMIN_EMAILS: 'e2e-admin@classpulse.test' },
      reuseExistingServer: false,
    },
    {
      // The production bundle, as users get it: a cold dev-server page loads hundreds of separate modules, which on a
      // slow machine can outlast a QR window. `vite preview` uses the dev server's /api proxy.
      command: 'node ../../node_modules/vite/bin/vite.js build --outDir dist-e2e --emptyOutDir && node ../../node_modules/vite/bin/vite.js preview --outDir dist-e2e --port 5174 --strictPort',
      cwd: '../apps/web',
      url: 'http://localhost:5174',
      env: { API_PROXY: 'http://127.0.0.1:8788' },
      reuseExistingServer: false,
    },
  ],
});
