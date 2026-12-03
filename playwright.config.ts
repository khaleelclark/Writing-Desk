import { defineConfig, devices } from '@playwright/test'

const remoteUrl = process.env.PLAYWRIGHT_BASE_URL
const localUrl = 'http://127.0.0.1:3100'
const previewStorageState = remoteUrl ? process.env.PLAYWRIGHT_STORAGE_STATE : undefined

export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    ...devices['Desktop Chrome'],
    baseURL: remoteUrl ?? localUrl,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    storageState: previewStorageState,
    trace: previewStorageState ? 'off' : 'retain-on-failure',
  },
  webServer: remoteUrl ? undefined : {
    command: 'pnpm dev --hostname 127.0.0.1 --port 3100',
    url: localUrl,
    env: { NODE_ENV: 'development' },
    reuseExistingServer: !process.env.CI,
    timeout: 90_000,
  },
})
