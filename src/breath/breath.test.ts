import { afterEach, describe, expect, test, vi } from 'vitest'
import { Breath } from './breath'
import { Flame } from './flame'
import { BlowSense, WINDOW } from './sense'
import { RATE, blow, breathAt, breathing, cough, gated, knocks, laughing, music, plus, seeded, speech, through, whistled, type Random } from './signals'

/** The most `blow` that is found in a MADE signal, and how long it is above 0.3 (s). */
function listen(x: Float32Array): { most: number; long: number } {
  const sense = new BlowSense()
  let most = 0, long = 0
  for (let end = WINDOW; end <= x.length; end += RATE / 72) {
    const to = Math.floor(end)
    const value = sense.hear(x.subarray(to - WINDOW, to), RATE, 1 / 72)
    most = Math.max(most, value)
    if (value > 0.3) long += 1 / 72
  }
  return { most, long }
}
const found = (n: number, make: (r: Random) => Float32Array): number => {
  let count = 0
  for (let i = 1; i <= n; i++) {
    const r = seeded(i * 104729)
    if (listen(through(make(r), r, 1)).long > 0.5) count++
  }
  return count
}

// A few of each kind; MANY=30 tries more of those further down.
test('a real blow is heard', () => { expect(found(12, r => blow(r, -24 + 14 * r(), 1.1))).toBe(12) })
test('speech, coughs, knocks, breathing and an empty room are not', () => {
  expect(found(4, r => speech(r, -24, 5))).toBe(0)
  expect(found(6, r => cough(r, -40))).toBe(0)
  expect(found(4, r => knocks(r, -24, 5))).toBe(0)
  expect(found(3, r => breathing(r, -44, 6))).toBe(0)
  expect(found(3, () => new Float32Array(RATE * 5))).toBe(0)
})
test('a microphone that gives silence gives nothing', () => { expect(listen(new Float32Array(RATE * 3)).most).toBe(0) })

/** First her visitor breathes for some seconds, as everybody does; then the flame waits. */
function waits(x: Float32Array, r: Random): { long: number; sense: BlowSense } {
  const sense = new BlowSense()
  const usual = breathing(r, -58, 9)
  const all = new Float32Array(usual.length + x.length)
  all.set(usual)
  all.set(x, usual.length)
  const y = through(all, r, 0, all.length / RATE)
  let long = 0
  for (let end = WINDOW; end <= y.length; end += RATE / 72) {
    const to = Math.floor(end)
    sense.wanted = to > usual.length
    if (sense.hear(y.subarray(to - WINDOW, to), RATE, 1 / 72) > 0.3 && sense.wanted) long += 1 / 72
  }
  return { long, sense }
}
test('while the flame waits an ordinary breath from 20 to 40 cm is enough', () => {
  for (let i = 1; i <= 12; i++) {
    const r = seeded(i * 7919)
    expect(waits(breathAt(r, -46 + 8 * r(), 1.2), r).long, `${i}`).toBeGreaterThan(0.6)
  }
})
test('while it waits, ordinary breathing, speech and coughs still do not put it out', () => {
  for (let i = 1; i <= 5; i++) for (const make of [(r: Random) => breathing(r, -58, 8), (r: Random) => speech(r, -30, 5), (r: Random) => cough(r, -40)]) {
    const r = seeded(i * 15485)
    expect(waits(make(r), r).long).toBeLessThan(0.5)
  }
})
test('it tells in numbers why a breath was none', () => {
  const r = seeded(77)
  const quiet = waits(breathAt(r, -80, 1.2), r).sense.told()
  expect(quiet.why).toMatch(/quiet|usual/)
  expect(quiet.floor).toBeLessThan(-40)
  const { sense } = waits(speech(r, -28, 3), r)
  expect(sense.told().level).toBeGreaterThan(-45)
  const none = new BlowSense()
  none.wanted = true
  for (let i = 0; i < 50; i++) none.hear(new Float32Array(WINDOW), RATE, 1 / 72)
  expect(none.told()).toMatchObject({ why: 'silent', level: -99 })
})

/** A visit in small: quiet, then the lamp comes near the face and the ear listens, all with our own sound in the ears and a little of it in the microphone. */
function near(make: (r: Random) => Float32Array | null, seed: number, shut: boolean, leak = -28, always = false): { long: number; first: number; stir: number; out: boolean; sense: BlowSense } {
  const r = seeded(seed * 7919)
  const what = make(r)
  const before = 6
  const seconds = before + 1 + (what ? what.length / RATE : 6) + 0.6
  const own = music(r, -24, seconds)
  const mic = plus(through(what ?? new Float32Array(1), r, always ? 0 : before + 1, seconds), own, leak)
  const x = shut ? gated(mic) : mic
  const sense = new BlowSense()
  const flame = new Flame()
  let [long, first, stir] = [0, -1, -1]
  for (let end = WINDOW; end <= x.length; end += RATE / 72) {
    const to = Math.floor(end)
    const t = to / RATE - before - 1
    sense.wanted = t > -1
    const b = sense.hear(x.subarray(to - WINDOW, to), RATE, 1 / 72, own.subarray(to - WINDOW, to))
    flame.update(1 / 72, b, 0, 0)
    if (sense.stir > 0.3 && stir < 0 && t > 0) stir = t
    if (b <= 0.3) continue
    long += 1 / 72
    if (first < 0) first = t
  }
  return { long, first, stir, out: flame.ended !== null, sense }
}
/** More of them: MANY=8 FROM=9. */
const MANY = Number(process.env.MANY ?? 0)
const FROM = Number(process.env.FROM ?? 4)
describe.each([['a microphone that shuts when it is quiet', true], ['one that is always open', false]] as const)('with our own sound and %s', (_, shut) => {
  test('a breath at the lamp is heard, also a narrow one, within half a second', () => {
    for (const make of [(r: Random) => breathAt(r, -42 + 8 * r(), 1.2), (r: Random) => whistled(r, -38 + 8 * r(), 1)]) for (let i = 1; i <= (MANY || 3); i++) {
      const { long, first, stir, out } = near(make, i, shut)
      if (process.env.TELL) console.log(shut, i, long.toFixed(2), first.toFixed(2), stir.toFixed(2))
      expect.soft(long, `${i}`).toBeGreaterThan(0.45)
      expect.soft(out, `${i}`).toBe(true)
      expect.soft(first, `${i}`).toBeLessThan(0.5)
      expect.soft(stir, `${i}`).toBeLessThan(0.35)
    }
  })
  test.each([
    ['speech', (r: Random) => speech(r, -30, 6)], ['laughter', (r: Random) => laughing(r, -28, 6)], ['breathing, as before,', (r: Random) => breathing(r, -58, 14)],
    ['coughs', (r: Random) => cough(r, -38)], ['knocks', (r: Random) => knocks(r, -30, 5)], ['our own sound alone', () => null],
  ] as const)('%s puts nothing out', (_: string, make) => {
    for (let i = FROM; i < FROM + (MANY || 2); i++) {
      const { long, out } = near(make, i, shut, i % 5 ? -28 : -12, _.startsWith('breathing'))
      if (process.env.TELL && long > 0.2) console.log(_, shut, i, long.toFixed(2), out)
      expect.soft(out, `${i}`).toBe(false)
    }
  })
})
test('a shut microphone is told, and is not taken for a quiet room', () => {
  const { sense } = near(() => null, 3, true)
  const told = sense.told()
  expect(told.shut).toBeGreaterThan(0.9)
  expect(told.floor).toBeGreaterThan(-85)
})

test('a microphone that never gives anything but silence is told from one that only shuts when it is quiet', () => {
  const heard = (x: Float32Array): boolean => {
    const sense = new BlowSense()
    for (let end = WINDOW; end <= x.length; end += RATE / 72) sense.hear(x.subarray(Math.floor(end) - WINDOW, Math.floor(end)), RATE, 1 / 72)
    return sense.opened
  }
  expect(heard(new Float32Array(RATE * 5))).toBe(false)
  // One word, and then it shuts again.
  const said = new Float32Array(RATE * 6)
  said.set(speech(seeded(5), -30, 1), RATE)
  expect(heard(gated(said))).toBe(true)
})

afterEach(() => { vi.unstubAllGlobals() })
test('refused, or no microphone at all: it says so once, and the visit goes on', async () => {
  const ask = vi.fn(() => Promise.reject(new Error('NotAllowedError')))
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: ask } })
  const breath = new Breath()
  await Promise.all([breath.ask(), breath.ask()])
  await breath.ask()
  expect(ask).toHaveBeenCalledTimes(1)
  breath.update(1 / 72)
  expect(breath).toMatchObject({ state: 'refused', blow: 0 })
  vi.stubGlobal('navigator', {})
  const none = new Breath()
  await none.ask()
  expect(none.state).toBe('refused')
})
test('an answer that comes too late leaves no microphone open', async () => {
  const stop = vi.fn()
  let answer: (stream: unknown) => void = () => undefined
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => new Promise(resolve => { answer = resolve }) } })
  const breath = new Breath(0.02)
  await breath.ask()
  expect(breath.state).toBe('refused')
  answer({ getTracks: () => [{ stop }] })
  await Promise.resolve()
  expect(stop).toHaveBeenCalledTimes(1)
  // The same when the visit ended while the question was still open.
  const left = new Breath(5)
  const asked = left.ask()
  left.close()
  answer({ getTracks: () => [{ stop }] })
  await asked
  expect(stop).toHaveBeenCalledTimes(2)
  expect(left.state).toBe('off')
})
