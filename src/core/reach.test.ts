// Can she reach a palm that is held out at ease?
import { expect, it } from 'vitest'
import { Mind } from '../parts'
import type { Senses } from './mind'
import type { Place } from './grab'

const dt = 1 / 60
const REST = { x: 0.33, y: 1.1, z: 1.69 }
/** Wakes her, lets her come and offer; the seconds until her foot has lain on something for 0.3 s, or -1. */
function touched(eyes: number, palm: Place | null, seconds: number): number {
  let n = 5
  const mind = new Mind(() => (n = n * 16807 % 2147483647) / 2147483647)
  const visitor = { x: 0, y: eyes, z: 2.25 }
  const low: Senses = { lamp: REST, lift: 0, speed: 0, held: false, visitor }
  for (let t = 0; t < 40 && mind.step !== 'open'; t += dt) mind.update(dt, { ...low, lift: 1, held: true })
  mind.act('to-rim')
  for (let t = 0; t < 14 && !mind.arrived; t += dt) mind.update(dt, low)
  mind.act('offer')
  for (let t = 0; t < seconds; t += dt) {
    mind.palm = palm ? { ...palm, open: 1, nx: 0, ny: 1, nz: 0, side: palm.x < 0 ? 0 : 1 } : null
    mind.update(dt, low)
    if (mind.resting > 0.3) return t
  }
  return -1
}
// Eyes in the house: whoever sits is lifted to 1.50 (core/placing.ts).
for (const [who, eyes] of [['sitting', 1.5], ['standing', 1.62], ['tall', 1.72]] as const) {
  for (const [hand, side] of [['left', -1], ['right', 1]] as const) {
    it(`${who}: the ${hand} palm held out at ease is reached`, () => {
      const arm = 0.45
      const down = 0.3
      const flat = Math.sqrt(arm * arm - down * down)
      for (const degrees of [-40, -20, 0]) {
        const a = degrees * Math.PI / 180
        const palm = { x: 0.19 * side + flat * Math.sin(a), y: eyes - 0.25 - down, z: 2.33 - flat * Math.cos(a) }
        expect(touched(eyes, palm, 12), `${degrees} degrees`).toBeGreaterThan(0)
      }
    })
  }
}
it('with no hand at all she lays her foot on the lamp', () => { expect(touched(1.62, null, 40)).toBeGreaterThan(0) })
it('a palm held out where she cannot reach it does not keep her waiting: she takes the lamp', () => {
  const far = { x: 0.41, y: 1.88, z: 1.69 }
  const t = touched(1.62, far, 40)
  expect(t).toBeGreaterThan(20)
  expect(t).toBeLessThan(30)
})
