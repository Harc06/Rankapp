import { defineConfig, devices } from '@playwright/test';

/**
 * Pruebas E2E reales: compilan la app, la sirven con `vite preview` (con cabeceras COOP/COEP)
 * y ejecutan el flujo completo con clips sintéticos generados por `npm run fixtures`.
 */
/** PW_BASE_URL permite ejecutar la suite contra un despliegue (p. ej. https://rankapp.netlify.app). */
const remote = process.env.PW_BASE_URL;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 240_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    baseURL: remote ?? 'http://localhost:4173',
    acceptDownloads: true,
    trace: 'off',
  },
  webServer: remote ? undefined : {
    command: 'npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
  ],
});
