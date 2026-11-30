import { defineConfig } from 'vitest/config';
import path from 'node:path';

// Unit tests for pure logic only (no DOM, no network). Browser-level checks
// live in e2e/ and run under Playwright.
export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
