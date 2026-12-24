// Draw calls and triangles of every step of the story, both eyes, with hands. On this computer, in the emulated headset.
//   node scripts/measure-steps.mjs [port] [low]
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
const port = Number(process.argv[2] ?? 5428)
const server = await createServer({ server: { port, strictPort: true }, logLevel: 'warn' })
await server.listen()
const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
const one = async step => {
  const page = await browser.newPage({ viewport: { width: 1680, height: 880 } })
  page.on('pageerror', e => { console.error('PAGE ERROR', step, e.message); process.exitCode = 1 })
  await page.goto(`http://127.0.0.1:${port}/?emulate&stereo&step=${step}${process.argv[3] === "low" ? "&level=low" : ""}`)
  await page.getByRole('button', { name: 'Enter' }).click({ timeout: 60000 })
  await page.waitForFunction(() => window.__visit?.holding.hands.every(h => h.ready), undefined, { timeout: 60000 })
  if (step === 'wheel') await page.evaluate(() => { window.__visit.world.roof.nudge(1) })
  const most = await page.evaluate(lasts => new Promise(done => {
    let most = { calls: 0, triangles: 0 }; const end = performance.now() + lasts
    const look = () => { const c = window.__cost; if (c.calls > most.calls) most = { ...c }; if (performance.now() < end) requestAnimationFrame(look); else done(most) }
    look()
    // In the dark step until the words are there.
  }), step === 'dark' ? 12000 : 7000)
  console.log(step.padEnd(7), JSON.stringify(most))
  await page.close()
}
// It counts, it does not time: several at once change nothing.
for (const some of [['lamp', 'hand', 'wheel', 'choice'], ['dark', 'flight', 'after']]) await Promise.all(some.map(one))
await browser.close(); await server.close()
