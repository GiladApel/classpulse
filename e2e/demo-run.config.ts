import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// The local demo run with synthetic students (docs/10-demo-plan.md §5): the E2E servers, only e2e/demo/demo-run.spec.ts.
export default defineConfig({
  ...base,
  testDir: './demo',
  testMatch: 'demo-run.spec.ts',
  testIgnore: undefined,
  retries: 0,
  reporter: [['list']],
  projects: [{ name: 'edge', use: { channel: 'msedge' } }],
});
