import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Component and hook tests (jsdom); the screens themselves are covered by the Playwright scenarios in e2e/.
export default defineConfig({
  plugins: [react()],
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'], setupFiles: ['src/test-setup.ts'] },
});
