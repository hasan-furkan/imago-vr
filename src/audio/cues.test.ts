import { expect, test } from 'vitest'
import { Cues, type Heard } from './cues'
import { NAMES, RATE, made, seeded, variants, type Made } from './make'
import { HeartPulse } from './pulse'

const HEAD = { x: 0, y: 1.62, z: 2.25 }
const DT = 1 / 72
interface World extends Heard { mind: Heard['mind'] & { lag: [number, number] } }
const world = (): World => ({ mind: { lag: [0, 0] }, lamp: { x: 0.3, y: 1.3, z: 1.7 } })
function listen(): { cues: Cues; told: Made[]; run: (w: Heard, seconds: number, change?: (t: number) => void) => void } {
  const told: Made[] = []
  const cues = new Cues(name => { told.push(name) }, seeded(3))
  return { cues, told, run(w, seconds, change) { for (let t = 0; t < seconds; t += DT) { change?.(t); cues.update(DT, w, HEAD) } } }
}

test('the older world without the new parts stays silent', () => {
  const { cues, told, run } = listen()
  run(world(), 60)
  expect(told).toEqual([])
  expect(cues).toMatchObject({ hush: 0, groan: 0, night: 0, flap: 0 })
})
test('she leaves with one beat, lands, takes a step, and is quiet while she stands', () => {
  const { told, run } = listen()
  const w = world()
  const root = w.mind.root = { x: 0, y: 1.13, z: 0, yaw: 0 }
  run(w, 1)
  expect(told).toEqual([])
  run(w, 1.2, t => { root.z = 1.5 * Math.min(1, t / 1.1) })
  run(w, 1)
  expect(told).toEqual(['beat', 'land'])
  run(w, 0.5, t => { root.x = 0.15 * Math.min(1, t / 0.45) })
  expect(told).toEqual(['beat', 'land', 'step'])
  run(w, 20)
  expect(told).toHaveLength(3)
})
test('a foot on the palm, then her heart; a hand withdrawn or lost ends it', () => {
  const { cues, told, run } = listen()
  const w = world()
  let clock = 0
  const beating = (): void => { clock += DT; w.mind.heart = clock % 1 < 0.2 ? 1 : 0 }
  run(w, 5, beating)
  expect(told).toEqual([])
  w.mind.palm = { x: 0, y: 1.1, z: 1.9 }
  run(w, 5, t => { beating(); w.mind.resting = t + DT })
  expect(told[0]).toBe('palm')
  expect(cues.beats).toBeGreaterThan(3)
  const before = cues.beats
  w.mind.palm = null
  w.mind.resting = 0
  run(w, 5, beating)
  expect(cues.beats).toBe(before)
  expect(told.at(-1)).toBe('palm')
})
test('the wheel catches, but never like a rattle, whatever its unit is', () => {
  for (const much of [1, 40]) {
    const { told, run } = listen()
    const w = world()
    const roof = w.roof = { turned: 0, open: 0, moon: 0, creak: 0.7, leaves: 0 }
    run(w, 10, t => { roof.turned = much * t / 10; roof.open = roof.moon = roof.leaves = t / 10 })
    const count = (name: Made): number => told.filter(n => n === name).length
    expect(count('clank')).toBeGreaterThan(3)
    expect(count('clank')).toBeLessThan(17)
    expect(count('leaves')).toBeGreaterThan(2)
    expect(count('shift')).toBeGreaterThan(1)
  }
})
test('the flame goes out: stillness, then the great wings on the right side, then small ones far away', () => {
  const { cues, told, run } = listen()
  const w = world()
  const root = w.mind.root = { x: -0.15, y: 0.42, z: 1.5, yaw: 0 }
  const flame = w.flame = { alive: 1, lie: 0, ended: null as string | null }
  run(w, 1)
  flame.alive = 0
  flame.ended = 'blown'
  run(w, 3.5)
  expect(told).toEqual(['puff'])
  expect(cues.hush).toBeGreaterThan(0.97)
  let near = 9
  run(w, 6, t => {
    root.y = 0.42 + 0.35 * t * t; root.x = Math.min(0.5, -0.15 + t * 0.4)
    near = Math.min(near, Math.hypot(cues.wing.x - HEAD.x, cues.wing.y - HEAD.y, cues.wing.z - HEAD.z))
  })
  expect(near).toBeGreaterThan(0.25)
  expect(near).toBeLessThan(0.5)
  expect(told).toContain('great')
  expect(told.at(-1)).toBe('far')
  run(w, 12)
  expect(cues.hush).toBe(0)
  expect(told).not.toContain('land')
})
test('a lamp that nobody raises creaks once for every time it stirs, and the wick breathes once', () => {
  const { told, run } = listen()
  const w = world()
  const story = w.story = { tugged: false as boolean, flare: 0 }
  run(w, 5)
  expect(told).toEqual([])
  for (let n = 1; n <= 3; n++) {
    story.tugged = true
    run(w, DT / 2)
    story.tugged = false
    run(w, 3, t => { story.flare = Math.sin(Math.PI * Math.min(1, t / 2)) })
    expect(told).toHaveLength(n * 2)
  }
  expect(told.slice(0, 2)).toEqual(['chain', 'flare'])
})
test('nothing flies: after a few seconds the night is heard again', () => {
  const { cues, run } = listen()
  const w = world()
  w.flame = { alive: 0, ended: 'draught' }
  run(w, 20)
  expect(cues.hush).toBe(0)
})
test('every sound is made, begins and ends without a click, and does not start like a shot', () => {
  for (const name of NAMES) for (let i = 0; i < variants(name); i++) {
    const x = made(name, i)
    let most = 0
    for (const v of x) most = Math.max(most, Math.abs(v))
    expect(most).toBeCloseTo(1, 2)
    if (['groan', 'flap', 'wood', 'purr'].includes(name)) continue
    expect(Math.abs(x[0] as number)).toBeLessThan(0.02)
    expect(Math.abs(x.at(-1) as number)).toBeLessThan(0.02)
    expect(x.length / RATE).toBeLessThan(4)
  }
})
test('the controllers get two weak pulses for each beat, and none without a foot on the palm', () => {
  const pulse = new HeartPulse()
  const given: number[] = []
  for (let t = 0; t < 3; t += DT) { const s = pulse.update(DT, Math.floor(t + 0.5), 3); if (s) given.push(s) }
  expect(given).toHaveLength(6)
  expect(Math.max(...given)).toBeLessThan(0.3)
  expect(new HeartPulse().update(DT, 1, 0)).toBe(0)
})
