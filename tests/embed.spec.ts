import { expect, test, type Frame, type Page } from '@playwright/test'

/** Another page of the same origin holds this one. The headset is EMULATED; that a press of the outer page counts inside is the browser's own doing. */
async function hold(page: Page): Promise<Frame> {
  await page.route('**/outer', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>outer</title>
    <button id="go" style="position: fixed; z-index: 2">Go</button><p id="told"></p>
    <iframe src="/?emulate" style="position: fixed; inset: 0; width: 100%; height: 100%; opacity: 0; pointer-events: none"></iframe>
    <script>
      const inside = () => document.querySelector('iframe').contentWindow
      document.querySelector('iframe').addEventListener('load', () => { document.title = inside().imagoVR ? 'door' : 'no door' })
      document.querySelector('#go').onclick = () => {
        const { imagoVR: vr } = inside()
        vr.enter().then(() => { window.entered = true }, e => { window.refused = e.message })
        // Nothing may lie between the press and the question.
        window.askedAtOnce = inside().asked
        vr.ended.then(({ message }) => { window.back = { message } })
      }
    </script>` }))
  await page.goto('/outer')
  await expect(page).toHaveTitle('door')
  const frame = page.frames()[1] as Frame
  expect(await frame.evaluate(() => window.imagoVR?.ready)).toEqual({ headset: true })
  await frame.evaluate(() => {
    const xr = navigator.xr as XRSystem
    const ask = xr.requestSession.bind(xr)
    Object.defineProperty(xr, 'requestSession', { configurable: true, value: (mode: XRSessionMode, wish?: XRSessionInit) => {
      Object.assign(window, { asked: true, active: navigator.userActivation.isActive })
      return ask(mode, wish)
    } })
  })
  return frame
}
const outer = (page: Page, name: string): Promise<unknown> => page.evaluate(n => (window as unknown as Record<string, unknown>)[n], name)
const leave = (frame: Frame): Promise<void> => frame.evaluate(async () => { await window.__emulator?.device.activeSession?.end() })

test('one press on the outer page: in the headset at once, a dark place until the house is there, back, and in again', async ({ page }) => {
  const large: string[] = []
  page.on('request', r => { if (/\.(bin|webp)$|makeWorker/.test(r.url())) large.push(r.url()) })
  let open = (): void => undefined
  const gate = new Promise<void>(resolve => { open = resolve })
  await page.route('**/moth.bin', async route => { await gate; await route.continue() })
  const frame = await hold(page)
  await page.waitForTimeout(500)
  expect(large).toEqual([])

  await page.getByRole('button', { name: 'Go' }).click()
  expect(await outer(page, 'askedAtOnce')).toBe(true)
  expect(await frame.evaluate(() => (window as unknown as { active: boolean }).active)).toBe(true)
  await page.waitForFunction(() => (window as unknown as { entered?: boolean }).entered)
  // The house is held back: the visitor stands in the dark, and is told after a while.
  await frame.waitForFunction(() => window.__waiting?.hint.need === 'loading')
  expect(await frame.evaluate(() => window.__visit)).toBeUndefined()
  open()
  await frame.waitForFunction(() => (window.__visit?.frames ?? 0) > 5, undefined, { timeout: 40_000 })
  expect(await frame.evaluate(() => window.__waiting)).toBeUndefined()
  // From the beginning, and it can be played.
  expect(await frame.evaluate(() => window.__visit?.world.story.step)).toBe('lamp')
  await frame.evaluate(() => window.__emulator?.raise(0.4, 0.8))
  expect(await frame.evaluate(() => window.__visit?.grab.side)).toBe(1)
  await leave(frame)
  await page.waitForFunction(() => (window as unknown as { back?: unknown }).back)
  expect(await outer(page, 'back')).toEqual({ message: null })

  await page.evaluate(() => { Object.assign(window, { back: null, entered: false }) })
  await page.getByRole('button', { name: 'Go' }).click()
  await page.waitForFunction(() => (window as unknown as { entered?: boolean }).entered)
  await frame.waitForFunction(() => (window.__visit?.frames ?? 0) > 5)
  await leave(frame)
  await page.waitForFunction(() => (window as unknown as { back?: unknown }).back)
})

test('the house does not come: it is said in the headset, the visitor is taken back, and the next press tries again', async ({ page }) => {
  let broken = true
  await page.route('**/moth.bin', route => broken ? route.fulfill({ status: 404 }) : route.continue())
  const frame = await hold(page)
  await page.getByRole('button', { name: 'Go' }).click()
  await frame.waitForFunction(() => window.__waiting?.hint.need === 'failed')
  await page.waitForFunction(() => (window as unknown as { back?: unknown }).back, undefined, { timeout: 15_000 })
  expect(await outer(page, 'back')).toEqual({ message: 'The house could not be loaded. Try again.' })
  broken = false
  // This time it is fetched before the press.
  await frame.evaluate(() => window.imagoVR?.preload())
  await page.getByRole('button', { name: 'Go' }).click()
  await frame.waitForFunction(() => (window.__visit?.frames ?? 0) > 5)
})

test('the headset refuses: the outer page is told, and nothing stays behind', async ({ page }) => {
  const frame = await hold(page)
  await frame.evaluate(() => { Object.defineProperty(navigator.xr, 'requestSession', { value: () => Promise.reject(new Error('no')) }) })
  await page.getByRole('button', { name: 'Go' }).click()
  await page.waitForFunction(() => (window as unknown as { refused?: string }).refused)
  expect(await outer(page, 'refused')).toContain('The headset did not allow the visit')
  expect(await frame.evaluate(() => window.imagoVR?.ended.then(e => e.message))).toContain('did not allow')
})
