import { expect, it } from 'vitest'
import { STRAIN, Strain } from './strain'

const good = 1 / 72
const live = (dts: (i: number) => number, seconds = 60): number => {
  const strain = new Strain()
  for (let i = 0; i < seconds * 72; i++) if (strain.frame(dts(i))) return i
  return -1
}

it('leaves a headset alone that keeps up, with a long picture now and then and an uneven beginning', () => {
  expect(live(i => i < 200 ? 0.03 : good)).toBe(-1)
  expect(live(i => i % 40 === 0 ? 0.05 : good)).toBe(-1)
  expect(live(i => i % 500 === 499 ? 3 : good)).toBe(-1)
  expect(live(i => good * (i % 2 ? 1.15 : 0.85))).toBe(-1)
})
it('notices within a few seconds that every fourth picture is late, and says it once', () => {
  const found = live(i => i > 1000 && i % 4 === 0 ? good * 2 : good)
  expect(found).toBeGreaterThan(1000)
  expect(found).toBeLessThan(1000 + STRAIN.window)
  const strain = new Strain()
  let times = 0
  for (let i = 0; i < 4000; i++) if (strain.frame(good * 2)) times++
  expect(times).toBe(1)
})
