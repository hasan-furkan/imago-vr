// The heaviest moment in numbers. On this computer, in the emulated headset: nothing here is the headset's own speed.
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
const server = await createServer({ server: { port: 5444, strictPort: true }, logLevel: 'warn' })
await server.listen()
const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info'] })
const page = await browser.newPage({ viewport: { width: 1680, height: 880 } })
page.on('pageerror', e => { console.error('PAGE ERROR', e.message); process.exitCode = 1 })
await page.addInitScript(() => {
  // Every picture that goes to the graphics card, with its smaller copies.
  window.__bytes = 0
  const size = { 6408: 4, 33321: 1, 32856: 4, 34842: 8, 35907: 4 }
  const own = WebGL2RenderingContext.prototype
  for (const [name, w] of [['texStorage2D', 3], ['texStorage3D', 3]]) {
    const old = own[name]
    own[name] = function (...a) {
      let sum = 0
      for (let l = 0; l < a[1]; l++) sum += Math.max(1, a[w] >> l) * Math.max(1, a[w + 1] >> l) * (name === 'texStorage3D' ? a[5] : 1)
      window.__bytes += sum * (size[a[2]] ?? 4) * (a[0] === this.TEXTURE_CUBE_MAP ? 6 : 1)
      return old.apply(this, a)
    }
  }
})
await page.goto('http://127.0.0.1:5444/?emulate&stereo')
await page.getByRole('button', { name: 'Enter' }).click()
await page.waitForFunction(() => window.__visit?.frames > 5)
await page.evaluate(() => {
  window.__times = []; let last = performance.now()
  const next = () => { const now = performance.now(); window.__times.push(now - last); last = now; requestAnimationFrame(next) }
  requestAnimationFrame(next)
  void window.__emulator.raise(0.45, 1.6)
})
await page.waitForFunction(() => window.__visit.world.mind.step === 'open', undefined, { timeout: 40000 })
console.log(JSON.stringify(await page.evaluate(() => {
  const t = window.__times.toSorted((a, b) => a - b)
  return { ...window.__cost, note: 'both eyes', textureMB: Math.round(window.__bytes / 1e6), pictures: t.length, middleMs: +t[t.length >> 1].toFixed(1), percent99Ms: +t[Math.floor(t.length * .99)].toFixed(1), longestMs: +t.at(-1).toFixed(1) }
})))
await browser.close(); await server.close()
