import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import base from './playwright.config';

// Read by e2e/screens/capture.spec.ts; SCREENS_SET names the folder (before / after).
process.env.SCREENS_DIR ??= fileURLToPath(new URL('../docs/assets/screens', import.meta.url));

// Screenshots of the main screens for the docs: the same servers as the E2E suite, only the capture script.
export default defineConfig({
  ...base,
  testDir: './screens',
  testIgnore: undefined,
  retries: 0,
  reporter: [['list']],
  projects: [{ name: 'edge', use: { channel: 'msedge' } }],
});
