// Pictures of the scene without a headset and without a clock. Opens nothing on the screen.
//   node scripts/shot.mjs <plan.json|-> [port]     plan: { query, shots: [{ name, run: [[seconds, hand|null]...], look: [yaw, pitch, place, fov], open, only }] }
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { createServer } from 'vite'

export async function withStill(work, query = '', port = 5430) {
  const server = await createServer({ server: { port, strictPort: true }, logLevel: 'warn' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
    const page = await browser.newPage({ viewport: { width: 1680, height: 1760 } })
    page.on('pageerror', e => { console.error('PAGE ERROR', e.message); process.exitCode = 1 })
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log(m.type(), m.text().slice(0, 1500)) })
    await page.goto(`http://127.0.0.1:${port}/?still&${query}`)
    await page.waitForFunction(() => window.__still, undefined, { timeout: 40000 })
    await work(page)
  } finally {
    await browser?.close()
    await server.close()
  }
}
export function save(path, url) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
}

if (process.argv[1]?.endsWith('shot.mjs')) {
  const plan = JSON.parse(process.argv[2] === '-' ? readFileSync(0, 'utf8') : readFileSync(process.argv[2], 'utf8'))
  await withStill(async page => {
    for (const shot of plan.shots) {
      const url = await page.evaluate(({ run = [], hold, act, look, open, only, power }) => {
        const s = window.__still
        if (hold !== undefined) s.hold(...hold)
        if (act) Object.assign(s.act, act)
        for (const [seconds, hand, from] of run) s.run(seconds, hand, from)
        if (look) s.look(...look)
        if (only) s.world.moth.only(only)
        if (open !== undefined) { s.world.mind.open[0] = s.world.mind.open[1] = open; s.world.moth.update(s.world.mind) }
        if (power !== undefined) s.world.setPower?.(power)
        return s.take('image/jpeg', .93)
      }, shot)
      save(shot.name, url)
      console.log(shot.name, JSON.stringify(await page.evaluate(() => ({ ...window.__still.cost(), step: window.__still.world.mind.step, open: window.__still.world.mind.open[0].toFixed(2) }))))
    }
  }, plan.query ?? '', Number(process.argv[3] ?? 5430))
}
