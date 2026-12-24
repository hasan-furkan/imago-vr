import { expect, it } from 'vitest'
import { Diary, type Moment } from './diary'

const dt = 1 / 72
const NOTHING: Moment = { step: 'lamp', blow: 0, palm: false, resting: 0, onLamp: false, turns: false, toWheel: 90 }

it('answers what a trial asks: how long, the palm and the foot, the wheel, every breath, and how each step ran', () => {
  const told: [string, Record<string, unknown>][] = []
  const diary = new Diary((event, data) => { told.push([event, data]) })
  const live = (seconds: number, now: (t: number) => Partial<Moment>, passed = dt): void => { for (let t = 0; t < seconds; t += passed) diary.update(passed, { ...NOTHING, ...now(t) }) }
  live(5, () => ({}))
  live(10, t => ({ step: 'hand', palm: t > 3, resting: t > 6 ? t - 6 : 0 }))
  live(12, t => ({ step: 'wheel', resting: t < 0.5 ? 9 : 0, toWheel: t > 4 ? 10 : 60, turns: t > 7 }))
  diary.update(30, { ...NOTHING, step: 'wheel' })
  // Two breaths; the short dip in the second does not part it.
  live(8, t => ({ step: 'dark', blow: t > 1 && t < 2 ? 0.4 : t > 4 && t < 6 ? (t > 5 && t < 5.1 ? 0 : 0.9) : 0 }), 1 / 36)
  diary.finish()
  const done = (step: string): Record<string, unknown> => told.find(([e, d]) => e === 'step-done' && d.step === step)?.[1] ?? {}
  expect(done('lamp')).toMatchObject({ seconds: 5, blows: 0 })
  expect(done('hand')).toMatchObject({ palmOffered: 3, footLanded: 6 })
  expect(told.filter(([e]) => e === 'foot-landed')).toHaveLength(1)
  expect(done('wheel')).toMatchObject({ seconds: 12, wheelSeen: 4, wheelTaken: 7, pictures: { pauses: 1 } })
  expect(done('dark')).toMatchObject({ blows: 2, strongestBlow: 0.9, pictures: { fps: 36, latePercent: 100 } })
  expect(told.filter(([e]) => e === 'blow').map(([, d]) => d.strongest)).toEqual([0.4, 0.9])
  expect(told.at(-1)).toMatchObject(['visit', { blows: 2, steps: { lamp: 5, hand: 10, wheel: 12, dark: 8 } }])
})
it('does not take the lamp for a palm', () => {
  const told: Record<string, unknown>[] = []
  const diary = new Diary((event, data) => { if (event !== 'visit') told.push({ event, ...data }) })
  for (let t = 0; t < 5; t += dt) diary.update(dt, { ...NOTHING, step: 'hand', resting: t > 2 ? t - 2 : 0, onLamp: true })
  diary.finish()
  expect(told).toMatchObject([{ event: 'foot-landed', on: 'lamp' }, { event: 'step-done', footOnLamp: 2 }])
  expect(told[1]).not.toHaveProperty('footLanded')
})
