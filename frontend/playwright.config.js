import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.EVENTLINE_E2E_PORT || 4174);
if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error('Invalid EVENTLINE_E2E_PORT');

const baseURL = `http://127.0.0.1:${port}`;
const executablePath = process.env.EVENTLINE_BROWSER_EXECUTABLE;
const browserName = process.env.EVENTLINE_BROWSER_ENGINE || 'chromium';
if (!['chromium', 'firefox', 'webkit'].includes(browserName)) throw new Error('Invalid browser engine');

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.js',
  outputDir: `test-results/${browserName}-${port}`,
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    browserName,
    baseURL,
    launchOptions: browserName === 'chromium' && executablePath ? { executablePath } : {},
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node e2e/start-test-app.cjs',
    name: 'Isolated Eventline',
    url: `${baseURL}/api/health`,
    env: { EVENTLINE_E2E_PORT: String(port) },
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
    timeout: 90000,
  },
});
