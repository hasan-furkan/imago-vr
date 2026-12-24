import { Thrift } from '../view/thrift'
import { AXES, WHEEL } from '../roof/roof'
import { readFileSync } from 'node:fs'
import { Vector3, type BufferAttribute } from 'three'
import { beforeAll, expect, it, vi } from 'vitest'
import { Mind, type Act, type Senses } from '../core/mind'
import { LEGS, REACHING } from './leg'
import { RING } from './places'

/**
 * Do her wings cut through anything? The shader that bends them (view/mothShaders.ts, `wing`) is done once more here in
 * numbers, on the same tables, and every act is run through.
 */
const half = (h: number): number => {
  const e = h >> 10 & 31
  const f = h & 1023
  return (h & 32768 ? -1 : 1) * (e === 0 ? f / 1024 * 2 ** -14 : (1 + f / 1024) * 2 ** (e - 15))
}
let poses: Float32Array
let sheet: { u: number; v: number; hind: number; side: number }[]
let view: { update(mind: Mind): void }
let bones: { elements: number[] }[]

beforeAll(async () => {
  vi.stubGlobal('location', { search: '' })
  const file = readFileSync('public/moth.bin')
  vi.stubGlobal('fetch', async () => new Response(file))
  const { Pack } = await import('../view/pack')
  const { MothView } = await import('../view/moth')
  const { shared } = await import('../view/light')
  const pack = await Pack.load('/moth.bin')
  view = new MothView(pack, null as never, null as never, new Thrift())
  bones = shared.uBones.value
  poses = Float32Array.from(pack.block('poses').data, half)
  const at = pack.mesh('sheetLow').getAttribute('at') as BufferAttribute
  sheet = Array.from({ length: at.count }, (_, i) => ({ u: at.getX(i), v: at.getY(i), hind: at.getZ(i), side: at.getW(i) }))
})

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
function read(u: number, v: number, p: number, k: number): number {
  const x = u * 63
  const y = v * 31
  const z = Math.min(1, Math.max(0, p)) * 16
  let sum = 0
  for (let c = 0; c < 8; c++) {
    const i = Math.min(63, Math.floor(x) + (c & 1))
    const j = Math.floor(y) + (c >> 1 & 1)
    const l = Math.min(16, Math.floor(z) + (c >> 2))
    const w = (c & 1 ? x % 1 : 1 - x % 1) * (c & 2 ? y % 1 : 1 - y % 1) * (c & 4 ? z % 1 : 1 - z % 1)
    if (w > 0) sum += w * (poses[(l * 64 * 64 + j * 64 + i) * 4 + k] as number)
  }
  return sum
}
/** In the frame she was modelled in, before the body moves it. */
function wingPoint(mind: Mind, { u, v, hind, side }: (typeof sheet)[number], to: Vector3): Vector3 {
  const i = side > 0 ? 0 : 1
  const { beat, drag, raise } = mind.carriage
  const p = mind.open[i] - mind.lag[i] * u * u * 1.6 - 0.012 * hind
  const row = (v * 31 + hind * 32) / 31
  to.set(read(u, row, p, 0), read(u, row, p, 1), read(u, row, p, 2))
  const oy = 1.79 - 0.06 * hind
  to.x -= 0.1
  to.y -= oy
  to.z += 0.07
  const r = to.length()
  const firm = 0.3 + 0.7 * smooth(0, 0.34, r)
  const a = beat[i] * firm - drag[i] * smooth(0.15, 1.9, r) * (1 + 0.35 * v)
  const b = raise * firm
  const x = to.x * Math.cos(a) - to.z * Math.sin(a)
  const z = to.x * Math.sin(a) + to.z * Math.cos(a)
  return to.set((x + 0.1) * side, to.y * Math.cos(b) - z * Math.sin(b) + oy, to.y * Math.sin(b) + z * Math.cos(b) - 0.07)
}

it('the wheel is clear of the lamp and of the stand', () => {
  const lamp = Math.hypot(WHEEL.x - 0.33, WHEEL.z - 1.69) - WHEEL.radius - 0.07
  const stand = Math.hypot(WHEEL.x - AXES.normal.x * 0.26 - RING.x, WHEEL.z - AXES.normal.z * 0.26 - RING.z) - RING.radius
  expect(lamp).toBeGreaterThan(0.2)
  expect(stand).toBeGreaterThan(0.1)
  expect(toWheel(new Vector3(RING.x, RING.y, RING.z + RING.radius))).toBeGreaterThan(0.1)
  if (process.env.TELL) console.log('wheel', lamp, stand)
})

const VISITOR = { x: 0, y: 1.62, z: 2.25 }
const LAMP = { x: 0.44, y: 1.76, z: 1.62 }
const inside = (p: Vector3, c: readonly number[], r: readonly number[]): number =>
  Math.hypot((p.x - (c[0] as number)) / (r[0] as number), (p.y - (c[1] as number)) / (r[1] as number), (p.z - (c[2] as number)) / (r[2] as number))

/** From a point to the rim of the wheel, or to the post behind it. */
const toWheel = (p: Vector3): number => {
  const { normal: n } = AXES
  const [x, y, z] = [p.x - WHEEL.x, p.y - WHEEL.y, p.z - WHEEL.z]
  const w = x * n.x + y * n.y + z * n.z
  const rim = Math.hypot(Math.max(0, Math.hypot(x - n.x * w, y - n.y * w, z - n.z * w) - WHEEL.radius), w)
  return Math.min(rim, Math.hypot(x + n.x * 0.26, Math.max(0, y - 0.16), z + n.z * 0.26))
}

interface Found { eyes: number; faceEyes: number; hung: number; low: number; ring: number; rim: number; body: number; lamp: number; crossed: number; feelers: number; apart: number; wheel: number }
function run(mind: Mind, seconds: number, senses: Senses, watch = true): Found {
  const found: Found = { eyes: 9, faceEyes: 9, hung: 9, low: 9, ring: 9, rim: 9, body: 9, lamp: 9, crossed: 0, feelers: 9, apart: 9, wheel: 9 }
  const p = new Vector3()
  const least = (key: keyof Found, value: number): void => { if (value < found[key]) found[key] = value }
  for (let i = 0; i < seconds * 72; i++) {
    mind.update(1 / 72, senses)
    if (!watch || i % 6) continue
    view.update(mind)
    const move = (b: number): Vector3 => p.applyMatrix4(bones[b] as never)
    for (const [b, x, y, z] of [[2, 0, 1.985, 0.23], [2, 0.106, 1.99, 0.24], [2, -0.106, 1.99, 0.24], [1, 0, 1.7, 0.27], [5, -0.58, 2.48, 0.29], [8, 0.58, 2.48, 0.29], [4, -0.35, 2.43, 0.27], [7, 0.35, 2.43, 0.27]] as const) {
      p.set(x, y, z)
      least('faceEyes', move(b).distanceTo(senses.visitor as Vector3))
    }
    const feelers = ([[4, -0.35, 2.43, 0.27], [5, -0.48, 2.47, 0.28], [5, -0.58, 2.48, 0.29], [7, 0.35, 2.43, 0.27], [8, 0.48, 2.47, 0.28], [8, 0.58, 2.48, 0.29]] as const).map(([b, x, y, z]) => new Vector3(x, y, z).applyMatrix4(bones[b] as never))
    // Left and right at the same height: their feathers are up to 0.12 m long, so under 0.24 they could cross.
    for (const k of [0, 1, 2]) least('apart', (feelers[k] as Vector3).distanceTo(feelers[k + 3] as Vector3))
    for (const place of sheet) {
      wingPoint(mind, place, p)
      if (place.u > 0.3) {
        least('body', inside(p, [0, 1.665, 0], [0.205, 0.275, 0.18]))
        least('body', inside(p, [0, 1.985, 0.085], [0.128, 0.118, 0.122]))
        least('body', inside(p, [0, 1.28, -0.12], [0.15, 0.16, 0.2]))
        if (p.x * place.side < 0) found.crossed = Math.max(found.crossed, -p.x * place.side)
      }
      move(1)
      for (const f of feelers) least('feelers', f.distanceTo(p))
      least('wheel', toWheel(p))
      least('eyes', p.distanceTo(senses.visitor as Vector3))
      least('low', p.y)
      least('lamp', Math.hypot(p.x - LAMP.x, Math.max(0, LAMP.y - 0.34 - p.y, p.y - LAMP.y), p.z - LAMP.z))
      least('hung', Math.hypot(p.x - 0.33, Math.max(0, 1 - p.y, p.y - 1.35), p.z - 1.69))
      const r = Math.hypot(p.x, p.z)
      if (r > 1.6 && r < 1.96) least('rim', p.y - 0.205)
      least('ring', Math.hypot(Math.hypot(p.x - RING.x, p.z - RING.z) - RING.radius, p.y - RING.y))
    }
  }
  return found
}
function awake(eyes = 1.62): [Mind, Senses] {
  let n = 5
  const mind = new Mind(() => (n = n * 16807 % 2147483647) / 2147483647)
  const senses: Senses = { lamp: { ...LAMP, y: LAMP.y - 0.23 }, lift: 0.9, speed: 0, held: true, visitor: { ...VISITOR, y: eyes } }
  run(mind, 20, senses, false)
  return [mind, senses]
}
const told = (name: string, f: Found): void => { if (process.env.TELL) console.log(name, JSON.stringify(f, (_, v: unknown) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)) }

it('flies to the stand and lives there without cutting through herself, the ring, the rim, the water or the visitor', () => {
  const [mind, senses] = awake()
  told('stump', run(mind, 1, senses))
  const acts: [Act, number][] = [['to-rim', 9], ['offer', 12], ['restless', 9], ['stay', 14], ['stump', 8]]
  for (const [act, seconds] of acts) {
    if (act === 'offer') mind.palm = { x: -0.24, y: 1.06, z: 1.79, open: 1 }
    else mind.palm = null
    if (act === 'stay') mind.moon = 1
    mind.act(act)
    if (act === 'stay') run(mind, 8, senses, false)
    if (act === 'stay') mind.fan()
    const f = run(mind, seconds, senses)
    told(act, f)
    expect.soft(f.faceEyes, `${act}: face to face`).toBeGreaterThan(0.42)
    expect.soft(f.eyes, `${act}: wings to eyes`).toBeGreaterThan(0.6)
    expect.soft(f.low, `${act}: above the water, or no lower than on the stump`).toBeGreaterThan(act === 'to-rim' || act === 'stump' ? -0.075 : 0.2)
    expect.soft(f.rim, `${act}: above the rim`).toBeGreaterThan(0.01)
    expect.soft(f.ring, `${act}: beside the ring`).toBeGreaterThan(0.03)
    expect.soft(f.body, `${act}: outside her body`).toBeGreaterThan(1)
    expect.soft(f.lamp, `${act}: beside the lamp`).toBeGreaterThan(0.09)
    expect.soft(f.hung, `${act}: beside the lamp where it hangs`).toBeGreaterThan(0.12)
    expect.soft(f.feelers, `${act}: antennae free of the wings`).toBeGreaterThan(0.05)
    expect.soft(f.apart, `${act}: antennae apart`).toBeGreaterThan(0.35)
    expect.soft(f.wheel, `${act}: beside the wheel`).toBeGreaterThan(0.2)
    expect.soft(f.crossed, `${act}: wings apart`).toBeLessThan(0.02)
  }
})

it('leaves past the right side of the face, near but never through it', () => {
  const [mind, senses] = awake()
  mind.act('to-rim')
  run(mind, 9, senses, false)
  mind.act('away')
  const f = run(mind, 9, senses)
  told('away', f)
  expect.soft(f.faceEyes).toBeGreaterThan(0.35)
  expect.soft(f.eyes).toBeGreaterThan(0.3)
  expect.soft(f.eyes).toBeLessThan(0.75)
  expect.soft(f.low).toBeGreaterThan(0.01)
  expect.soft(f.rim).toBeGreaterThan(0)
  expect.soft(f.ring).toBeGreaterThan(0.02)
  expect.soft(f.body).toBeGreaterThan(1)
})

/** A palm held out without effort: the elbow bent, 0.45 m from the shoulder and 0.30 m below it. */
const relaxed = (eyes: number, side: 0 | 1): { x: number; y: number; z: number } => ({ x: side === 0 ? -0.17 : 0.17, y: eyes - 0.28 - 0.30, z: 2.30 - Math.sqrt(0.45 ** 2 - 0.30 ** 2) })
/** Where the skin of the claws really is, from the bones that are drawn. */
function claws(mind: Mind): Vector3 {
  view.update(mind)
  const leg = REACHING[mind.carriage.touch.side]
  return (LEGS[leg] as (typeof LEGS)[number])[3].clone().applyMatrix4(bones[12 + leg * 3] as never)
}

for (const eyes of [1.5, 1.62, 1.8]) for (const side of [0, 1] as const) {
  it(`comes to a relaxed ${side ? 'right' : 'left'} palm, eyes at ${eyes} m, slowly and not into the face`, () => {
    const [mind, senses] = awake(eyes)
    mind.act('to-rim')
    run(mind, 9, senses, false)
    const waiting = mind.carriage.slideZ
    mind.act('offer')
    const at = relaxed(eyes, side)
    mind.palm = { ...at, open: 1, nx: 0, ny: 1, nz: 0, side }
    let quickest = 0
    let last = [mind.carriage.slideX, mind.carriage.slideZ]
    const p = new Vector3()
    let speed = 0
    const f: Found[] = []
    for (let i = 0; i < 13 * 12; i++) {
      f.push(run(mind, 1 / 12, senses))
      const now = [mind.carriage.slideX, mind.carriage.slideZ]
      speed = Math.hypot((now[0] as number) - (last[0] as number), (now[1] as number) - (last[1] as number)) * 12
      quickest = Math.max(quickest, speed)
      last = now
    }
    const least = (key: keyof Found): number => Math.min(...f.map(x => x[key]))
    if (process.env.TELL) console.log(`palm ${side} ${eyes}`, JSON.stringify({ resting: mind.resting, face: least('faceEyes'), hung: least('hung'), apart: least('apart'), feelers: least('feelers'), low: least('low'), ring: least('ring'), quickest, gap: claws(mind).distanceTo(p.set(at.x, at.y, at.z)), nearer: Math.hypot(mind.carriage.slideX, mind.carriage.slideZ - waiting) }))
    expect.soft(mind.resting).toBeGreaterThan(3)
    // 6 mm: the last joint is laid on the skin, not into it.
    expect.soft(claws(mind).distanceTo(p.set(at.x, at.y, at.z))).toBeLessThan(0.012)
    expect.soft(least('faceEyes')).toBeGreaterThan(0.35)
    expect.soft(least('hung')).toBeGreaterThan(0.12)
    expect.soft(least('low')).toBeGreaterThan(0.2)
    expect.soft(least('apart')).toBeGreaterThan(0.35)
    expect.soft(least('feelers')).toBeGreaterThan(0.05)
    expect.soft(quickest).toBeLessThan(0.32)
    mind.act('restless')
    run(mind, 4, senses, false)
    expect.soft(mind.carriage.slideZ).toBeCloseTo(waiting, 1)
  })
}

it('touches the lamp where it hangs, by herself, when no hand is offered for 20 s', () => {
  for (const eyes of [1.5, 1.62, 1.8]) {
    const [mind, senses] = awake(eyes)
    // The world gives the place of the flame, not of the handle.
    senses.lamp = { x: 0.33, y: 1.35 - 0.235, z: 1.69 }
    senses.held = false
    mind.act('to-rim')
    run(mind, 9, senses, false)
    mind.act('offer')
    run(mind, 19, senses, false)
    expect(mind.resting).toBe(0)
    const f = run(mind, 9, senses)
    const p = claws(mind)
    if (process.env.TELL) console.log(`alone ${eyes}`, JSON.stringify({ ...f, resting: mind.resting }))
    expect.soft(mind.resting).toBeGreaterThan(1)
    expect.soft(Math.hypot(p.x - 0.33, p.z - 1.69)).toBeLessThan(0.09)
    expect.soft(Math.abs(p.y - 1.145)).toBeLessThan(0.02)
    expect.soft(f.faceEyes).toBeGreaterThan(0.35)
    expect.soft(f.hung).toBeGreaterThan(0.12)
  }
})
