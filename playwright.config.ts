import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';

// Same env the app uses locally. In CI the variables come from the job instead.
if (fs.existsSync('.env')) process.loadEnvFile('.env');

// Browser smoke tests against a real production build of the app, served
// from its own build folder and port so it never collides with `npm run dev`.
//
// Needs the same .env as dev (DATABASE_URL, NEXTAUTH_SECRET): global-setup
// creates a test user and a signed session cookie so the signed-in screen can
// be checked without going through Google.
const PORT = 3100;

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices['Desktop Chrome'],
    // Real WebGL in headless Chrome, so the Liquid Glass shader path is the
    // one under test (not the CSS fallback).
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: `npm run build:e2e && npm run start:e2e -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 300_000,
    reuseExistingServer: false,
    env: { NEXTAUTH_URL: `http://localhost:${PORT}` },
  },
});
