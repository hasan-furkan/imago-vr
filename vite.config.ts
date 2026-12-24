import { defineConfig, type Plugin } from 'vite'
import { deviceLog } from './src/dev/deviceLog'

/**
 * Vite's own script in the page reloads it when the server comes back after a break. In the headset a
 * cable that was pulled and put back would then end the session, so the page is served without it.
 */
const noReload: Plugin = {
  name: 'no-reload',
  apply: 'serve',
  transformIndexHtml: { order: 'post', handler: html => html.replace(/<script type="module" src="\/@vite\/client"><\/script>/, '') },
}

/** The development log is off unless this names a file for it, for example reports/device-log.jsonl. */
const logFile = process.env.IMAGO_LOG

export default defineConfig({
  // Relative: the built page works at the root of a domain and in a folder of one (src/asset.ts).
  base: './',
  cacheDir: '.vite-cache',
  plugins: [noReload, ...logFile ? [deviceLog(logFile)] : []],
  // Tells the page whether anybody listens: without it nothing is written down (src/log.ts).
  define: { 'import.meta.env.IMAGO_LOG': JSON.stringify(Boolean(logFile)) },
  esbuild: { jsx: 'automatic' },
  server: {
    host: '127.0.0.1',
    hmr: false,
  },
  optimizeDeps: {
    include: ['react', 'react-dom/client', 'react/jsx-dev-runtime', 'three', '@react-three/fiber', 'iwer',
      'three/examples/jsm/utils/BufferGeometryUtils.js'],
  },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1400 },
  test: { /* No test measures time; on a busy computer the long ones need more than 5 s. */ testTimeout: 40_000, hookTimeout: 40_000, include: ['src/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0])
