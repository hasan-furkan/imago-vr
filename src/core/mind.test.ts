import { expect, it } from 'vitest'
import { Mind, RULES, type Senses, type Step } from './mind'

const seeded = (): (() => number) => { let n = 5; return () => (n = n * 16807 % 2147483647) / 2147483647 }
const senses = (lift: number, speed = 0): Senses => ({ lamp: { x: 0.4, y: 1.11 + lift * 0.47, z: 1.7 }, lift, speed, held: true, visitor: { x: 0, y: 1.62, z: 2.25 } })
function live(mind: Mind, seconds: number, s: Senses, look?: () => void): void {
  for (let i = 0; i < seconds * 72; i++) { mind.update(1 / 72, s); look?.() }
}

it('sleeps while the lamp hangs, breathes, and never breathes twice the same way', () => {
  const mind = new Mind(seeded())
  const tops: number[] = []
  let before = -1
  let rising = true
  live(mind, 40, senses(0), () => {
    if (rising && mind.breath < before) tops.push(mind.time)
    rising = mind.breath >= before
    before = mind.breath
  })
  expect(mind.step).toBe('asleep')
  expect(mind.open[0]).toBeLessThan(0.05)
  const lengths = tops.slice(1).map((t, i) => Math.round((t - (tops[i] as number)) * 20))
  expect(lengths.length).toBeGreaterThan(4)
  expect(new Set(lengths).size).toBeGreaterThan(3)
})

it('wakes, shivers and opens in this order, and only after a while', () => {
  const steps: Step[] = []
  const mind = new Mind(seeded())
  mind.onStep = step => { steps.push(step) }
  live(mind, RULES.noticeFor - 0.1, senses(1))
  expect(steps).toEqual([])
  live(mind, 18, senses(1))
  expect(steps).toEqual(['waking', 'shivering', 'opening', 'open'])
  expect(mind.open[0]).toBeGreaterThan(0.9)
})

it('does not open for a lamp that is only half raised', () => {
  const mind = new Mind(seeded())
  live(mind, 30, senses(0.55))
  expect(mind.step).toBe('waking')
})

it('draws the wings in for a rough hand and for a low lamp, and opens again when it is calm', () => {
  const mind = new Mind(seeded())
  live(mind, 20, senses(1))
  live(mind, 0.5, senses(1, 3.5))
  live(mind, 1.2, senses(1))
  expect(mind.step).toBe('drawn-in')
  expect(mind.open[0]).toBeLessThan(0.75)
  live(mind, 9, senses(1))
  expect(mind.step).toBe('open')
  expect(mind.open[0]).toBeGreaterThan(0.85)
  live(mind, 4, senses(0))
  expect(mind.open[0]).toBeLessThan(0.72)
  expect(mind.open[0]).toBeGreaterThan(0.4)
})

it('turns her head after the light, a moment late', () => {
  const mind = new Mind(seeded())
  const right = senses(0.6)
  live(mind, 6, right)
  const left = senses(0.6)
  left.lamp.x = -0.6
  live(mind, 0.1, left)
  expect(mind.yaw).toBeGreaterThan(0)
  // In between she may look at the visitor for a while.
  let least = 0
  live(mind, 6, left, () => { least = Math.min(least, mind.yaw) })
  expect(least).toBeLessThan(-0.08)
})

it('stays within what a body can do, whatever the lamp does', () => {
  const random = seeded()
  const mind = new Mind(random)
  // The furthest of all is kept and looked at once: 140,000 single checks took longer than all the movement.
  let most = 0
  for (let i = 0; i < 20000; i++) {
    const s = senses(random() * 2 - 0.5, random() * 6)
    s.lamp.x = random() * 4 - 2
    s.lamp.z = random() * 4 - 1
    mind.update(random() * 0.05 + 0.001, s)
    for (const v of [mind.yaw, mind.pitch, mind.roll, mind.leanX, mind.leanZ, mind.antennae[0].raise, mind.antennae[1].turn]) most = Number.isNaN(v) ? Infinity : Math.max(most, Math.abs(v))
  }
  expect(most).toBeLessThan(1.4)
})
