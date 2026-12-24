import { defineConfig } from '@playwright/test'

/** A port and a log file of its own: the tests never touch a server that a headset is using. */
const port = Number(process.env.IMAGO_TEST_PORT ?? 5420)

export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 900, height: 700 },
    launchOptions: {
      args: ['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
    },
  },
  webServer: {
    command: `npx vite --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`,
    env: { IMAGO_LOG: 'test-results/device-log.jsonl' },
    reuseExistingServer: false,
  },
})
