import { expect, test, type Page } from '@playwright/test'

/** All of these run on a computer: an EMULATED headset with SYNTHETIC hands, or the mouse. */
const errors: string[] = []
test.beforeEach(({ page }) => {
  errors.length = 0
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
})
test.afterEach(() => { expect(errors).toEqual([]) })

function events(page: Page): string[] {
  const list: string[] = []
  page.on('request', r => {
    if (!r.url().endsWith('/__log')) return
    const { event, step } = JSON.parse(r.postData() ?? '{}') as { event: string; step?: string }
    list.push(event, ...step ? [step] : [])
  })
  return list
}
async function enter(page: Page, query: string): Promise<void> {
  await page.goto(`/?${query}`)
  // Without a headset the house is fetched only when somebody asks to look around.
  if (!query.includes('emulate')) await page.getByRole('button', { name: 'Look around' }).click()
  await page.getByRole('button', { name: 'Enter' }).click()
}

test('the first page says what a stranger needs, with a headset and without, and fetches nothing large unasked', async ({ page }) => {
  const large: string[] = []
  page.on('request', r => { if (/\.bin$/.test(r.url())) large.push(r.url()) })
  await page.goto('/')
  await expect(page.getByText('Open this address in the browser of a Quest: imago.ihfk.me')).toBeVisible()
  await expect(page.getByRole('link', { name: 'See what it is about' })).toHaveAttribute('href', 'https://imago.ihfk.me')
  await expect(page.getByRole('link', { name: 'Source code' })).toHaveAttribute('href', 'https://github.com/hasan-furkan/imago-vr')
  await expect(page.getByRole('button', { name: 'Enter VR' })).toHaveCount(0)
  expect(large).toEqual([])
  await page.goto('/?emulate')
  await expect(page.getByRole('button', { name: 'Enter VR' })).toBeEnabled({ timeout: 40_000 })
  await expect(page.getByText('Put the controllers down')).toBeVisible()
  await expect(page.getByText('works without it, too')).toBeVisible()
})

test('hand tracking is off or refused: it is said in the headset, the controllers work, and the page says it afterwards', async ({ page }) => {
  await enter(page, 'emulate&nohands')
  await page.waitForFunction(() => window.__visit?.hint.need === 'trigger' && window.__visit.hint.mesh.visible)
  await page.evaluate(() => window.__emulator?.raise(0.4, 0.8))
  expect(await page.evaluate(() => window.__visit?.grab.side)).toBe(1)
  await page.waitForFunction(() => window.__visit?.hint.need === null, undefined, { timeout: 20_000 })
  await page.evaluate(() => window.__emulator?.device.activeSession?.end())
  await expect(page.getByRole('alert')).toContainText('Hand tracking was off')
})

test('the whole act with a bare hand: take the lamp, raise it, she wakes and opens, let go', async ({ page }) => {
  const told = events(page)
  const strangers: string[] = []
  page.on('request', r => { if (!/^(http:\/\/127\.0\.0\.1:|data:|blob:)/.test(r.url())) strangers.push(r.url()) })
  await enter(page, 'emulate')
  await page.waitForFunction(() => (window.__visit?.frames ?? 0) > 5)
  await page.evaluate(() => window.__emulator?.raise(0.5, 1.6))
  expect(await page.evaluate(() => window.__visit?.grab.side)).toBe(1)
  expect(await page.evaluate(() => window.__visit?.world.lamp.lift)).toBeGreaterThan(0.85)
  await page.waitForFunction(() => window.__visit?.world.mind.step === 'open', undefined, { timeout: 40_000 })
  expect(await page.evaluate(() => window.__visit?.world.mind.open[0])).toBeGreaterThan(0.85)
  const cost = await page.evaluate(() => window.__cost)
  expect(cost?.calls).toBeLessThanOrEqual(100)
  await page.evaluate(() => window.__emulator?.letGo())
  await page.waitForFunction(() => window.__visit?.grab.side === null)
  expect(told).toEqual(expect.arrayContaining(['session-start', 'placed', 'tracking-found', 'lamp-taken', 'waking', 'shivering', 'opening', 'open']))
  expect(strangers).toEqual([])
})

test('sitting, turned away, with a controller: she is in front and the lamp can be taken', async ({ page }) => {
  await enter(page, 'emulate&sit&turned&controllers')
  await page.waitForFunction(() => (window.__visit?.frames ?? 0) > 5)
  await page.evaluate(() => window.__emulator?.raise(0.4, 0.8))
  expect(await page.evaluate(() => window.__visit?.grab.side)).toBe(1)
  expect(await page.evaluate(() => window.__visit?.world.lamp.lift)).toBeGreaterThan(0.6)
})

test('a hand that is lost for a moment keeps the lamp, one that stays away does not', async ({ page }) => {
  await enter(page, 'emulate')
  await page.waitForFunction(() => (window.__visit?.frames ?? 0) > 5)
  await page.evaluate(() => window.__emulator?.raise(0.4, 0.8))
  await page.evaluate(() => { window.__emulator?.seen(false) })
  await page.waitForTimeout(250)
  expect(await page.evaluate(() => window.__visit?.grab.side)).toBe(1)
  await page.waitForFunction(() => window.__visit?.grab.why === 'lost')
})

test('the hand that is shown lies on the lamp, also when it is measured badly, and the lamp goes from hand to hand', async ({ page }) => {
  await enter(page, 'emulate')
  await page.waitForFunction(() => window.__visit?.holding.hands.every(hand => hand.ready))
  await page.evaluate(() => window.__emulator?.raise(0.4, 0.8))
  await page.waitForTimeout(500)
  /** From the hollow of the shown fist to the lamp's handle or the chain just above it (m). */
  const gap = (side: 0 | 1): Promise<number> => page.evaluate(s => window.__visit?.holding.gap(s) ?? 9, side)
  expect(await gap(1)).toBeLessThan(0.012)
  const wavering = page.evaluate(() => window.__emulator?.waver(2.5))
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(250)
    expect(await page.evaluate(() => window.__visit?.grab.side)).toBe(1)
    expect(await gap(1)).toBeLessThan(0.012)
  }
  await wavering
  await page.evaluate(() => window.__emulator?.pass())
  expect(await page.evaluate(() => window.__visit?.grab.side)).toBe(0)
  await page.waitForTimeout(400)
  expect(await gap(0)).toBeLessThan(0.012)
})

test('a palm held out with a controller: she comes to it, and her heart is felt', async ({ page }) => {
  const told = events(page)
  await enter(page, 'emulate&controllers&step=hand')
  await page.waitForFunction(() => window.__visit?.world.story.act === 'offer', undefined, { timeout: 20_000 })
  await page.waitForFunction(() => (window.__visit?.world.mind.resting ?? 0) > 0.5 && (window.__visit?.palms.both[1].open ?? 0) > 0.5)
  await page.waitForFunction(() => (window.__visit?.pulses ?? 0) > 1)
  await page.waitForFunction(() => window.__visit?.world.story.step === 'wheel', undefined, { timeout: 20_000 })
  // Lines are sent one after the other.
  await expect.poll(() => told).toContain('wheel')
  // Taking the headset off writes the last line.
  await page.evaluate(() => (window.__visit as unknown as { renderer: { xr: { getSession: () => XRSession } } }).renderer.xr.getSession().end())
  await expect.poll(() => told).toContain('visit')
  expect(told).toEqual(expect.arrayContaining(['microphone', 'palm-offered', 'foot-landed', 'step-done']))
})

test('a fist on the wheel: it lies on the rim, does not take the lamp, and the roof opens', async ({ page }) => {
  const told = events(page)
  await enter(page, 'emulate&step=wheel')
  await page.waitForFunction(() => window.__visit?.holding.hands.every(hand => hand.ready))
  const turning = page.evaluate(() => window.__emulator?.crank(9.6, 7))
  await page.waitForFunction(() => window.__visit?.world.roof.holds(1))
  await page.waitForTimeout(400)
  for (let i = 0; i < 6; i++) {
    const seen = await page.evaluate(() => ({ holds: window.__visit?.world.roof.holds(1), gap: window.__visit?.holding.gap(1) ?? 9, lamp: window.__visit?.grab.side }))
    expect(seen.holds).toBe(true)
    expect(seen.lamp).toBe(null)
    expect(seen.gap).toBeLessThan(0.012)
    await page.waitForTimeout(500)
  }
  await turning
  await page.evaluate(() => window.__emulator?.letGo())
  await page.waitForFunction(() => (window.__visit?.world.roof.open ?? 0) > 0.98)
  await page.waitForFunction(() => window.__visit?.world.story.step === 'choice')
  await expect.poll(() => told).toContain('wheel-taken')
})

test('a bare palm held up before her breast, the tips in her fur, gets the foot the first time', async ({ page }) => {
  const told = events(page)
  await enter(page, 'emulate&sit&step=hand')
  await page.waitForFunction(() => window.__visit?.holding.hands.every(hand => hand.ready))
  await page.waitForFunction(() => window.__visit?.world.mind.carriage.beside === true && window.__visit.world.story.act === 'offer', undefined, { timeout: 20_000 })
  await page.evaluate(() => window.__emulator?.offer(0.6))
  await page.waitForFunction(() => (window.__visit?.world.mind.resting ?? 0) > 1.5, undefined, { timeout: 8_000 })
  expect(await page.evaluate(() => window.__visit?.world.mind.carriage.touch.lamp)).toBe(false)
  await expect.poll(() => told).toContain('foot-landed')
})

test('a breath at the lamp before its time: it nearly goes out and comes back; the ear is told', async ({ page }) => {
  const told = events(page)
  await enter(page, 'emulate&sit&step=hand')
  await page.waitForFunction(() => window.__visit?.holding.hands.every(hand => hand.ready))
  // The emulated hand takes the lamp where it hangs still.
  await page.waitForFunction(() => window.__visit?.world.story.act === 'offer' && window.__visit.world.lamp.speed < 0.08, undefined, { timeout: 20_000 })
  await page.evaluate(() => window.__emulator?.raise(0.3, 0.6))
  await page.evaluate(() => window.__emulator?.toFace(0.8))
  // The lamp comes a little after the hand.
  await page.waitForFunction(() => window.__visit?.world.listens === true, undefined, { timeout: 3000 })
  // Nobody blows in a test: what the ear gives is put in its place.
  const least = await page.evaluate(async () => {
    const visit = window.__visit as NonNullable<typeof window.__visit>
    const breath = (visit as unknown as { breath: { update: () => void; blow: number } }).breath
    const own = breath.update
    breath.update = () => { breath.blow = 1 }
    await new Promise(done => setTimeout(done, 1500))
    const { alive } = visit.world.flame
    breath.blow = 0
    breath.update = own
    return alive
  })
  expect(least).toBeLessThan(0.3)
  expect(least).toBeGreaterThan(0)
  await page.waitForFunction(() => (window.__visit?.world.flame.alive ?? 0) > 0.95)
  await expect.poll(() => told).toContain('ear')
})

test('everything joined: petted while the other hand has the lamp, then that hand goes from her to the wheel, and the story goes with it', async ({ page }) => {
  const told = events(page)
  await enter(page, 'emulate&step=hand')
  await page.waitForFunction(() => window.__visit?.holding.hands.every(hand => hand.ready))
  await page.waitForFunction(() => window.__visit?.world.story.act === 'offer', undefined, { timeout: 20_000 })
  await page.evaluate(() => window.__emulator?.raise(0.25, 0.8))
  expect(await page.evaluate(() => window.__visit?.grab.side)).toBe(1)
  const petting = page.evaluate(() => window.__emulator?.pet(7))
  await page.waitForFunction(() => (window.__visit?.world.mind.feeling.calm ?? 0) > 0.8 && (window.__visit?.world.mind.purr ?? 0) > 0.4, undefined, { timeout: 12_000 })
  expect(await page.evaluate(() => ({ lamp: window.__visit?.grab.side, wheel: window.__visit?.world.roof.held }))).toEqual({ lamp: 1, wheel: false })
  await petting
  const turning = page.evaluate(() => window.__emulator?.leftTurns(-5, 5))
  await page.waitForFunction(() => window.__visit?.world.roof.holds(0))
  await page.waitForTimeout(400)
  const seen = await page.evaluate(() => ({ lamp: window.__visit?.grab.side, gap: window.__visit?.holding.gap(0) ?? 9, off: window.__visit?.holding.hands[0].group.position.length() }))
  expect(seen).toMatchObject({ lamp: 1, off: 0 })
  expect(seen.gap).toBeLessThan(0.012)
  await turning
  await page.waitForFunction(() => window.__visit?.world.story.step === 'wheel')
  expect(await page.evaluate(() => window.__visit?.world.mind.purr ?? 9)).toBeLessThan(0.15)
  await expect.poll(() => told).toContain('wheel-taken')
})

test('petted in the step of the flame: her signs still come, and the end does', async ({ page }) => {
  await enter(page, 'emulate&step=dark')
  await page.waitForFunction(() => window.__visit?.holding.hands.every(hand => hand.ready))
  void page.evaluate(() => window.__emulator?.pet(30)).catch(() => undefined)
  await page.waitForFunction(() => (window.__visit?.world.mind.feeling.calm ?? 0) > 0.8, undefined, { timeout: 12_000 })
  // No microphone in this browser: the words name the hand, too.
  await page.waitForFunction(() => window.__visit?.world.wordsOfHand.mesh.visible === true, undefined, { timeout: 12_000 })
  // The hand on her is not the one that closes the flame in.
  expect(await page.evaluate(() => ({ alive: (window.__visit?.world.flame.alive ?? 0) > 0.5, cup: Math.max(...window.__visit?.cups ?? [9]) }))).toEqual({ alive: true, cup: 0 })
  await page.waitForFunction(() => window.__visit?.world.story.step === 'flight', undefined, { timeout: 25_000 })
  await page.waitForFunction(() => window.__visit?.world.mind.carriage.flying === true && window.__visit.world.mind.purr < 0.05, undefined, { timeout: 10_000 })
})

test('the mouse turns the wheel', async ({ page }) => {
  await enter(page, 'step=wheel')
  await page.waitForFunction(() => window.__look?.world.story.step === 'wheel')
  const size = page.viewportSize() ?? { width: 1280, height: 720 }
  const x = size.width * 0.3
  const y = size.height * 0.3
  // Look to the left and a little down, where it is.
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 330, y - 70, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(200)
  const at = (angle: number): Promise<{ x: number; y: number }> => page.evaluate(a => {
    const look = window.__look as NonNullable<typeof window.__look>
    // The wheel's middle and directions, as in src/roof/roof.ts.
    const [yaw, tilt, r] = [1.05, 0.18, 0.13]
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)] as const
    const above = [-Math.sin(yaw) * Math.sin(tilt), Math.cos(tilt), -Math.cos(yaw) * Math.sin(tilt)] as const
    const p = (i: 0 | 1 | 2, o: number): number => o + r * (right[i] * Math.cos(a) + above[i] * Math.sin(a))
    return look.onScreen({ x: p(0, -0.355), y: p(1, 1.42), z: p(2, 2.06) })
  }, angle)
  const from = await at(1)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.waitForFunction(() => window.__look?.world.roof.held)
  for (let a = 1; a < 4.4; a += 0.12) { const p = await at(a); await page.mouse.move(p.x, p.y); await page.waitForTimeout(30) }
  await page.mouse.up()
  expect(await page.evaluate(() => window.__look?.world.roof.open)).toBeGreaterThan(0.15)
  await page.waitForFunction(() => !window.__look?.world.roof.held)
})

test('the end begins with the dark: the flame goes out, she flies, dust shines on the hands', async ({ page }) => {
  await enter(page, 'emulate&step=dark')
  await page.waitForFunction(() => (window.__visit?.frames ?? 0) > 5)
  expect(await page.evaluate(() => window.__visit?.world.story.step)).toBe('dark')
  // Nobody blows in a test: the draught, sooner than in a visit.
  await page.evaluate(() => { const { story } = (window.__visit as NonNullable<typeof window.__visit>).world; story.since = 34 })
  await page.waitForFunction(() => window.__visit?.world.story.step === 'after', undefined, { timeout: 50_000 })
  await page.waitForFunction(() => window.__visit?.world.mind.carriage.visible === false)
  await page.waitForFunction(() => (window.__visit?.world.story.dust ?? 0) > 0.7)
})

test('a headset that does not keep up is asked for less, slowly, and nothing new is made for it', async ({ page }) => {
  const told = events(page)
  await enter(page, 'emulate&step=wheel')
  await page.waitForFunction(() => window.__visit?.holding.hands.every(hand => hand.ready))
  const before = await page.evaluate(() => {
    const visit = window.__visit as NonNullable<typeof window.__visit>
    // Seven seconds of late pictures, as the visit would count them.
    for (let i = 0; i < 500; i++) (visit as unknown as { ease: (s: number) => void }).ease(1 / 36)
    return { wanted: visit.world.thrift.wanted, now: visit.world.thrift.now, triangles: window.__cost?.triangles ?? 0 }
  })
  expect(before.wanted).toBe(true)
  expect(before.now).toBeLessThan(0.1)
  await page.waitForFunction(() => window.__visit?.world.thrift.now === 1)
  await expect.poll(() => page.evaluate(() => window.__cost?.triangles ?? 0)).toBeLessThan(before.triangles * 0.9)
  await expect.poll(() => told).toContain('eased')
})

test('without a headset the lamp is dragged with the mouse and she notices', async ({ page }) => {
  await enter(page, '')
  await page.waitForFunction(() => (window.__look?.world.time ?? 0) > 0.2)
  const at = await page.evaluate(() => {
    const { lamp } = (window.__look as NonNullable<typeof window.__look>).world
    return { x: lamp.x, y: lamp.y }
  })
  expect(at.y).toBeGreaterThan(1)
  const handle = await page.evaluate(() => window.__look?.onScreen())
  if (!handle) throw new Error('the lamp is not in view')
  await page.mouse.move(handle.x, handle.y)
  await page.mouse.down()
  await page.mouse.move(handle.x + 20, handle.y - 300, { steps: 20 })
  await page.waitForFunction(() => window.__look?.world.mind.step !== 'asleep')
  expect(await page.evaluate(() => window.__look?.world.lamp.held)).toBe(true)
  await page.mouse.up()
  await page.waitForFunction(() => window.__look?.world.lamp.held === false)
})
