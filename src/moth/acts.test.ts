import { expect, it } from 'vitest'
import { Matrix4, Vector3 } from 'three'
import { Mind, type Act, type Palm, type Senses } from '../core/mind'
import { LEGS, Leg } from './leg'
import { SPOTS } from './places'
import { TOUCH } from './touch'

const seeded = (): (() => number) => { let n = 5; return () => (n = n * 16807 % 2147483647) / 2147483647 }
const senses: Senses = { lamp: { x: 0.33, y: 1.115, z: 1.69 }, lift: 0, speed: 0, held: false, visitor: { x: 0, y: 1.62, z: 2.25 } }
const DT = 1 / 72
function live(mind: Mind, seconds: number, each?: (t: number) => void): void {
  for (let i = 0; i < Math.round(seconds * 72); i++) { each?.(i * DT); mind.update(DT, senses) }
}
const PALM = { x: -0.24, y: 1.06, z: 1.79 }
const palm = (x = 0, y = 0, z = 0): Palm => ({ x: PALM.x + x, y: PALM.y + y, z: PALM.z + z, open: 1 })
function onTheStand(): Mind {
  const mind = new Mind(seeded())
  mind.act('to-rim')
  live(mind, 9)
  expect(mind.arrived).toBe(true)
  mind.act('offer')
  return mind
}
function touching(): Mind {
  const mind = onTheStand()
  mind.palm = palm()
  live(mind, 9)
  expect(mind.carriage.touch.phase).toBe('resting')
  return mind
}
const off = (mind: Mind, p: Palm): number => { const f = mind.carriage.touch.foot; return Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z) }

it('lands on the stand, also when she was asleep', () => {
  const mind = onTheStand()
  expect(mind.root.x).toBeCloseTo(SPOTS.rim.x)
  expect(mind.root.y).toBeCloseTo(SPOTS.rim.y)
  expect(mind.open[0]).toBeGreaterThan(0.75)
})

it('lays the foot on a calm palm after about two seconds, and its pulse is felt from then on', () => {
  const mind = onTheStand()
  mind.palm = palm()
  live(mind, 0.8)
  expect(mind.resting).toBe(0)
  live(mind, 1.6)
  expect(mind.resting).toBeGreaterThan(0)
  live(mind, 3)
  expect(mind.resting).toBeGreaterThan(1)
  let most = 0
  let least = 1
  live(mind, 4, () => { most = Math.max(most, mind.heart); least = Math.min(least, mind.heart) })
  expect(most).toBeGreaterThan(0.8)
  expect(least).toBeLessThan(0.05)
  live(mind, 4)
  expect(mind.arrived).toBe(true)
})

it('goes with a hand that drifts and trembles: the foot does not slide on it', () => {
  const mind = touching()
  let worst = 0
  live(mind, 6, t => {
    mind.palm = palm(0.05 * Math.sin(t * 1.6), 0.03 * Math.sin(t * 1.1), 0.03 * Math.sin(t * 1.3))
    if (t > 0) worst = Math.max(worst, off(mind, mind.palm))
  })
  expect(mind.carriage.touch.phase).toBe('resting')
  expect(worst).toBeLessThan(0.008)
  // The tremble of the measurement (2 mm) is not passed on in full.
  let path = 0
  let last = { ...mind.carriage.touch.foot }
  live(mind, 2, t => {
    mind.palm = palm(0, 0.002 * (Math.round(t * 72) % 2 ? 1 : -1), 0)
    const f = mind.carriage.touch.foot
    if (t > 0.5) path = Math.max(path, Math.abs(f.y - last.y))
    last = { ...f }
  })
  expect(path).toBeLessThan(0.0025)
})

it('keeps the foot where it was while the hand is not seen for less than half a second', () => {
  const mind = touching()
  const before = { ...mind.carriage.touch.foot }
  mind.palm = null
  live(mind, TOUCH.lost - 0.05)
  expect(mind.carriage.touch.phase).toBe('resting')
  expect(Math.hypot(mind.carriage.touch.foot.x - before.x, mind.carriage.touch.foot.y - before.y, mind.carriage.touch.foot.z - before.z)).toBeLessThan(0.003)
  // It comes back a little elsewhere.
  mind.palm = palm(0.03)
  live(mind, 0.5)
  expect(mind.carriage.touch.phase).toBe('resting')
  expect(off(mind, mind.palm)).toBeLessThan(0.004)
  mind.palm = null
  live(mind, 2)
  expect(mind.carriage.touch.phase).toBe('waiting')
  expect(mind.resting).toBe(0)
})

it('draws back from a hand that is pulled away, waits, and tries again', () => {
  const mind = touching()
  live(mind, 0.35, t => { mind.palm = palm(0.1 * t / 0.35, -0.28 * t / 0.35, 0.3 * t / 0.35) })
  expect(mind.carriage.touch.phase).toBe('drawing-back')
  expect(mind.resting).toBe(0)
  mind.palm = palm()
  live(mind, 1.6)
  expect(mind.carriage.touch.phase).toBe('waiting')
  live(mind, 9)
  expect(mind.carriage.touch.phase).toBe('resting')
})

it('goes on by herself when nothing is held out: a hand if there is one, else the lamp', () => {
  const alone = onTheStand()
  live(alone, 19)
  expect(alone.carriage.touch.phase).toBe('waiting')
  live(alone, 22)
  expect(alone.arrived).toBe(true)
  const shy = onTheStand()
  shy.palm = { ...palm(), open: 0 }
  live(shy, 19)
  expect(shy.resting).toBe(0)
  live(shy, 9)
  expect(shy.resting).toBeGreaterThan(1)
})

it('changes from any act to any other at any time without a jump', () => {
  const random = seeded()
  const acts: Act[] = ['stump', 'to-rim', 'offer', 'restless', 'stay', 'away']
  const mind = new Mind(seeded())
  live(mind, 1)
  const read = (): number[] => {
    const c = mind.carriage
    return [c.root.x, c.root.y - c.sink, c.root.z, c.pitch, c.bank, c.twist, c.leanX, c.leanZ, c.slideX, c.slideZ, ...c.beat, ...c.drag, c.raise, c.tuck, mind.yaw, mind.pitch, ...mind.open, ...c.feet.flatMap(f => [f.x, f.y, f.z])]
  }
  let before = read()
  let from: Act = 'stump'
  for (let n = 0; n < 160; n++) {
    const act = acts[Math.floor(random() * acts.length)] as Act
    mind.act(act)
    mind.palm = random() < 0.6 ? palm(random() * 0.1) : null
    mind.moon = random()
    const wasFar = mind.root.y > 7
    live(mind, random() * 5 + 0.2, () => {
      const now = read()
      now.forEach((v, i) => {
        // On the way out she is as quick as she must be to get small.
        const most = i < 3 ? (mind.root.y > 4 || wasFar ? 0.5 : 0.06) : i >= 20 ? 0.12 : 0.16
        if (Math.abs(v - (before[i] as number)) > most) throw new Error(`${from} -> ${act}: value ${i} jumps ${before[i]} -> ${v}`)
      })
      before = now
    })
    from = act
    if (!mind.carriage.visible) { mind.act('stump'); from = 'stump'; before = read() }
  }
})

it('gone is not drawn, and she can come again', () => {
  const mind = onTheStand()
  mind.act('gone')
  live(mind, 0.1)
  expect(mind.carriage.visible).toBe(false)
  mind.act('to-rim')
  expect(mind.carriage.visible).toBe(true)
  live(mind, 9)
  expect(mind.arrived).toBe(true)
})

it('stays when the roof is open: she looks long, then sits down; and does not wait for ever for a moon', () => {
  const mind = onTheStand()
  mind.act('stay')
  live(mind, 4, t => { mind.moon = Math.min(1, t / 3) })
  expect(mind.pitch).toBeLessThan(-0.5)
  expect(mind.arrived).toBe(false)
  live(mind, 9)
  expect(mind.arrived).toBe(true)
  expect(mind.pitch).toBeGreaterThan(-0.3)
  const dark = onTheStand()
  dark.act('stay')
  live(dark, 24)
  expect(dark.arrived).toBe(true)
})

it('a leg reaches what it can without stretching, and stands as modelled when nothing moves', () => {
  for (const rest of LEGS) {
    const leg = new Leg(rest)
    leg.solve(new Matrix4(), rest[3].clone(), leg.instep.clone())
    expect(leg.knee.distanceTo(rest[1])).toBeLessThan(1e-4)
    for (const bone of leg.bones) expect(rest[2].clone().applyMatrix4(bone).distanceTo(rest[2])).toBeLessThan(1e-4)
    leg.solve(new Matrix4(), new Vector3(3, 1, 3), leg.instep.clone())
    expect(leg.hip.distanceTo(leg.knee)).toBeCloseTo(rest[0].distanceTo(rest[1]), 5)
    expect(leg.knee.distanceTo(leg.ankle)).toBeCloseTo(rest[1].distanceTo(rest[2]), 5)
  }
})
