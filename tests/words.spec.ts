import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'

/** The words beside the flame, with the browser's own permission for the microphone and its made device. The headset is EMULATED. */
const DEVICE = ['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream']

/** Half a second of nothing, as a sound file. */
function silence(): string {
  const bytes = Buffer.alloc(44 + 48000)
  bytes.write('RIFF', 0); bytes.writeUInt32LE(36 + 48000, 4); bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(48000, 24); bytes.writeUInt32LE(96000, 28)
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(48000, 40)
  mkdirSync('test-results', { recursive: true })
  const path = resolve('test-results/silence.wav')
  writeFileSync(path, bytes)
  return path
}

async function dark(browser: Browser, baseURL: string, setting: 'granted' | 'denied'): Promise<Page> {
  const page = await (await browser.newContext({ baseURL, viewport: { width: 900, height: 700 } })).newPage()
  const cdp = await browser.newBrowserCDPSession()
  const { targetInfo } = await (await page.context().newCDPSession(page)).send('Target.getTargetInfo')
  await cdp.send('Browser.setPermission', { permission: { name: 'microphone' }, setting, origin: baseURL, ...targetInfo.browserContextId && { browserContextId: targetInfo.browserContextId } })
  await page.goto('/?emulate&step=dark')
  expect(await page.evaluate(async () => (await navigator.permissions.query({ name: 'microphone' as PermissionName })).state)).toBe(setting)
  await page.getByRole('button', { name: 'Enter' }).click()
  await page.waitForFunction(() => {
    const w = window.__visit?.world
    return w !== undefined && w.signs.words === 1
  }, undefined, { timeout: 40_000 })
  return page
}
const shown = (page: Page): Promise<unknown> => page.evaluate(() => {
  const w = window.__visit?.world
  return { blow: w?.words.mesh.visible, hand: w?.wordsOfHand.mesh.visible }
})

for (const [name, setting, extra, expected] of [
  ['a microphone that hears: to blow is enough', 'granted', (): string[] => ['--use-fake-ui-for-media-stream'], { blow: true, hand: false }],
  ['refused: the hand round the glass is named', 'denied', (): string[] => ['--use-fake-ui-for-media-stream=deny'], { blow: false, hand: true }],
  ['allowed, but it gives only silence: the hand is named, too', 'granted', (): string[] => ['--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${silence()}`], { blow: false, hand: true }],
] as const) test(name, async ({ playwright, baseURL }) => {
  const browser = await playwright.chromium.launch({ args: [...DEVICE, ...extra()] })
  try {
    const page = await dark(browser, baseURL as string, setting)
    expect(await shown(page)).toEqual(expected)
    await page.screenshot({ path: `test-results/words-${setting}-${expected.hand ? 'hand' : 'blow'}.png` })
  } finally { await browser.close() }
})
