import { expect, it } from 'vitest'
import { HangingLamp, LAMP } from './lamp'

const dt = 1 / 72

it('hangs still when nobody touches it', () => {
  const lamp = new HangingLamp()
  for (let i = 0; i < 500; i++) lamp.hang(dt)
  expect(lamp.x).toBeCloseTo(LAMP.top.x, 5)
  expect(lamp.y).toBeCloseTo(LAMP.rest, 5)
  expect(lamp.lift).toBeCloseTo(0, 5)
})

it('swings back under the wheel when it is let go, past the middle, and comes to rest', () => {
  const lamp = new HangingLamp()
  for (let i = 0; i < 144; i++) lamp.carry(dt, 0.75, 1.8, 1.7)
  expect(lamp.lift).toBeGreaterThan(0.95)
  let least = Infinity
  for (let i = 0; i < 72 * 3; i++) { lamp.hang(dt); least = Math.min(least, lamp.x) }
  expect(least).toBeLessThan(LAMP.top.x - 0.1)
  for (let i = 0; i < 72 * 30; i++) lamp.hang(dt)
  expect(Math.abs(lamp.x - LAMP.top.x)).toBeLessThan(0.01)
  expect(Math.abs(lamp.y - LAMP.rest)).toBeLessThan(0.01)
})
