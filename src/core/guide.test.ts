import { expect, it } from 'vitest'
import { Guide, type Need } from './guide'

const run = (guide: Guide, seconds: number, seen: boolean): Need | null => {
  let need: Need | null = null
  for (let t = 0; t < seconds; t += 1 / 72) need = guide.update(1 / 72, seen)
  return need
}

it('says nothing to somebody whose hands are seen, also when they are lost later', () => {
  const guide = new Guide(true)
  expect(run(guide, 3, false)).toBe(null)
  expect(run(guide, 1, true)).toBe(null)
  expect(run(guide, 60, false)).toBe(null)
})

it('asks for hands when none come, until one does', () => {
  const guide = new Guide(true)
  expect(run(guide, 5, false)).toBe('show-hands')
  expect(run(guide, 0.1, true)).toBe(null)
})

it('without hand tracking it says so, and how the controllers hold things', () => {
  const guide = new Guide(false)
  expect(run(guide, 2, false)).toBe('pick-up')
  expect(run(guide, 1, true)).toBe('trigger')
  expect(run(guide, 9, true)).toBe(null)
})
