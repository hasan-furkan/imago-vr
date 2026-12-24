import { expect, test } from 'vitest'
import { Flame } from './flame'

const DT = 1 / 72
/** Runs until it is out or `seconds` are over; returns when it went out. */
function run(flame: Flame, seconds: number, blow = 0, cupped = 0, draught = 0): number | null {
  for (let t = 0; t < seconds; t += DT) {
    flame.update(DT, blow, cupped, draught)
    if (flame.ended) return t
  }
  return null
}

test('nothing done at all: it burns', () => {
  const flame = new Flame()
  expect(run(flame, 300)).toBeNull()
  expect(flame.alive).toBeGreaterThan(0.98)
  expect(flame.lie).toBe(0)
})
test('a real blow lays it down and puts it out in about half a second', () => {
  const flame = new Flame()
  run(flame, 0.2, 1)
  expect(flame.lie).toBeGreaterThan(0.6)
  const more = run(flame, 2, 1)
  expect(more).toBeGreaterThan(0.2)
  expect(more).toBeLessThan(0.45)
  expect(flame).toMatchObject({ alive: 0, ended: 'blown' })
})
test('too weak or too short a blow bends it, and it stands up again', () => {
  const flame = new Flame()
  expect(run(flame, 20, 0.25)).toBeNull()
  expect(flame.lie).toBeGreaterThan(0.15)
  expect(run(flame, 0.35, 1)).toBeNull()
  expect(flame.alive).toBeLessThan(0.9)
  run(flame, 1.5)
  expect(flame.alive).toBeGreaterThan(0.95)
  expect(flame.lie).toBeLessThan(0.05)
})
test('before its time a real blow lays it down and leaves next to nothing of it, and it comes back by itself', () => {
  const flame = new Flame()
  const blow = (seconds: number, b: number): void => { for (let t = 0; t < seconds; t += DT) flame.update(DT, b, 0, 0, 0, 0, false) }
  blow(0.2, 1)
  expect(flame.lie).toBeGreaterThan(0.6)
  blow(3, 1)
  expect(flame.ended).toBeNull()
  expect(flame.alive).toBeLessThan(0.25)
  expect(flame.alive).toBeGreaterThan(0.02)
  blow(1.3, 0)
  expect(flame.alive).toBeGreaterThan(0.95)
  expect(flame.lie).toBeLessThan(0.05)
})
test('two short blows with a breath between them do it as well', () => {
  const flame = new Flame()
  expect(run(flame, 0.35, 1)).toBeNull()
  expect(run(flame, 0.15)).toBeNull()
  expect(run(flame, 0.35, 1)).not.toBeNull()
})
test('a beat of her wings nearly puts it out, and never does; near a face it leans away', () => {
  const flame = new Flame()
  let [least, most] = [1, 0]
  for (let t = 0; t < 6; t += DT) {
    flame.update(DT, 0, 0, 0, t > 1 && t < 1.8 ? 1 : 0)
    least = Math.min(least, flame.alive)
    most = Math.max(most, flame.lie)
  }
  expect(least).toBeLessThan(0.35)
  expect(most).toBeGreaterThan(0.7)
  expect(flame).toMatchObject({ ended: null })
  expect(flame.alive).toBeGreaterThan(0.97)
  for (let t = 0; t < 2; t += DT) { flame.update(DT, 0, 0, 0, 0, 0.36); flame.from(DT, 1, 0) }
  expect(flame.lie).toBeGreaterThan(0.3)
  expect(flame.way.x).toBeGreaterThan(0.99)
})
test('a closed hand takes its air in about a second; a hand withdrawn or lost gives it back', () => {
  const flame = new Flame()
  expect(run(flame, 0.7, 0, 1)).toBeNull()
  expect(run(flame, 1, 0, 0)).toBeNull()
  expect(flame.alive).toBeGreaterThan(0.95)
  const out = run(flame, 3, 0, 1)
  expect(out).toBeGreaterThan(0.85)
  expect(out).toBeLessThan(1.2)
  expect(flame.ended).toBe('smothered')
  expect(run(new Flame(), 60, 0, 0.3)).toBeNull()
})
test('a draught lowers it slowly until it dies', () => {
  const flame = new Flame()
  run(flame, 4, 0, 0, 1)
  expect(flame.alive).toBeGreaterThan(0.3)
  expect(flame.alive).toBeLessThan(0.85)
  const more = run(flame, 20, 0, 0, 1)
  expect(more).toBeGreaterThan(2)
  expect(more).toBeLessThan(9)
  expect(flame.ended).toBe('draught')
})
test('once out it stays out; the smoke comes, thins and is gone', () => {
  const flame = new Flame()
  run(flame, 2, 1)
  let most = 0
  for (let t = 0; t < 12; t += DT) { flame.update(DT, 0, 0, 0); most = Math.max(most, flame.smoke) }
  expect(most).toBeGreaterThan(0.95)
  expect(flame).toMatchObject({ alive: 0, smoke: 0, ember: 0 })
})
test('any picture rate gives the same', () => {
  for (const dt of [1 / 120, 1 / 36, 0.05]) {
    const flame = new Flame()
    let t = 0
    while (!flame.ended && t < 3) { flame.update(dt, 1, 0, 0); t += dt }
    expect(t).toBeGreaterThan(0.44)
    expect(t).toBeLessThan(0.62)
  }
})
