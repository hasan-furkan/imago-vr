// Writes every sound alone to files; the sound of the whole story comes with its films (scripts/story.mjs). Nothing is played: it is computed (OfflineAudioContext).
//   node scripts/sound.mjs [port]      into reports/sound
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'

const [port = '5446'] = process.argv.slice(2)
const server = await createServer({ server: { port: Number(port), strictPort: true }, logLevel: 'warn' })
function wav(path, text) {
  const data = Buffer.from(text, 'base64'), head = Buffer.alloc(44)
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22)
  head.writeUInt32LE(48000, 24); head.writeUInt32LE(192000, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40)
  writeFileSync(path, Buffer.concat([head, data]))
}
let browser
try {
  await server.listen()
  mkdirSync('reports/sound/alone', { recursive: true })
  browser = await chromium.launch({ headless: true })
  const open = async () => {
    const page = await browser.newPage()
    page.on('pageerror', e => { console.error('PAGE ERROR', e.message); process.exitCode = 1 })
    // An empty page: only the sound is loaded.
    await page.route('**/empty', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto(`http://127.0.0.1:${port}/empty`)
    return page
  }
  const began = Date.now()
  const work = []
  {
    const names = await (await open()).evaluate(async () => (await import('/src/audio/make.ts')).NAMES)
    for (const name of names) work.push(async page => { wav(`reports/sound/alone/${name}.wav`, await page.evaluate(async n => (await import('/src/audio/rehearsal.ts')).alone(n), name)) })
  }
  await Promise.all([0, 1, 2].map(async () => { let page = await open(); for (let job = work.shift(); job; job = work.shift()) { await job(page); await page.close(); page = await open() } }))
  console.log('done', (Date.now() - began) / 1000, 's')
} finally {
  await browser?.close()
  await server.close()
}
