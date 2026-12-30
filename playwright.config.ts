import { defineConfig, devices } from '@playwright/test';
import { e2eAuthSecret } from './tests/e2e/auth-secret';

const e2eBaseUrl = process.env.TRACE_E2E_BASE_URL ?? 'http://127.0.0.1:3001';
const e2ePort = new URL(e2eBaseUrl).port || '3001';
const relayUrl = 'http://127.0.0.1:3005';
const panelToken = 'e2e-panel-token';
const databaseUrl =
  process.env.TRACE_E2E_DATABASE_URL ?? 'postgresql://trace:change-me@127.0.0.1:3002/trace_dev';

export default defineConfig({
  testDir: './tests/e2e',
  preserveOutput: 'always',
  // The tests share one queue engine, so they take turns.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: e2eBaseUrl,
    trace: 'on-first-retry',
  },
  webServer: [
    {
      command: 'tsx tests/e2e/relay.mts',
      url: `${relayUrl}/health`,
      env: { PORT: new URL(relayUrl).port, TRACE_PANEL_TOKEN: panelToken },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `pnpm --filter @trace/web start --hostname 127.0.0.1 --port ${e2ePort}`,
      url: `${e2eBaseUrl}/api/health`,
      env: {
        NODE_ENV: 'production',
        DATABASE_URL: databaseUrl,
        TRACE_RELAY_URL: relayUrl,
        TRACE_PANEL_TOKEN: panelToken,
        TRACE_PANEL_USERS: 'trace-e2e-owner',
        TRACE_ACCESS_KEY: 'e2e-access-key-e2e-access-key-e2e',
        TRACE_AUTH_SECRET: e2eAuthSecret,
        TRACE_PUBLIC_URL: e2eBaseUrl,
        GITHUB_OAUTH_CLIENT_ID: 'playwright-client',
        GITHUB_OAUTH_CLIENT_SECRET: 'playwright-secret',
        GITHUB_APP_ID: '12345',
        GITHUB_APP_CLIENT_ID: 'playwright-app-client',
        GITHUB_APP_CLIENT_SECRET: 'playwright-app-secret',
        GITHUB_APP_PRIVATE_KEY: 'test-private-key',
        GITHUB_WEBHOOK_SECRET: 'playwright-webhook-secret',
        GITHUB_APP_SLUG: 'trace-playwright',
        GITHUB_APP_CALLBACK_URL: `${e2eBaseUrl}/api/github/setup`,
        GITHUB_APP_INSTALL_URL: 'https://github.com/apps/trace-playwright/installations/new',
      },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(process.env.TRACE_E2E_CHROMIUM
          ? { launchOptions: { executablePath: process.env.TRACE_E2E_CHROMIUM } }
          : {}),
      },
    },
  ],
});
