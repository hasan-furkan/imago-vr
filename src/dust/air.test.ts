import { expect, test } from 'vitest'
import { AirDust } from './air'

test('nothing is drawn before she passed, and nothing after the dust has settled', () => {
  const air = new AirDust(() => 0.5)
  for (let i = 0; i < 100; i++) air.update(1 / 72, null)
  expect(air.there).toBe(false)
  for (let i = 0; i < 72; i++) air.update(1 / 72, { x: 0, y: 1, z: 1 })
  expect(air.there).toBe(true)
  for (let i = 0; i < 72 * 15; i++) air.update(1 / 72, null)
  expect(air.there).toBe(false)
})
