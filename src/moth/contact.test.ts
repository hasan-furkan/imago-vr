import { readFileSync } from 'node:fs'
import { Euler, Quaternion, Vector3, type Matrix4 } from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { poseHand } from '../core/hold'
import { HAND_FLOATS } from '../core/joints'
import { Mind, type Act, type Senses } from '../core/mind'
import { Thrift } from '../view/thrift'
import { ROUNDS } from './body'
import type { Bare } from './meeting'
import { palmOf } from './palm'
import type { Palm } from './touch'

/** What she does when she is touched: her real bones, SYNTHETIC hands. */
let bones: Matrix4[]
let makeView: () => { update(mind: Mind): void }
beforeAll(async () => {
  vi.stubGlobal('location', { search: '' })
  const file = readFileSync('public/moth.bin')
  vi.stubGlobal('fetch', async () => new Response(file))
  const { Pack } = await import('../view/pack')
  const { MothView } = await import('../view/moth')
  bones = (await import('../view/light')).shared.uBones.value
  const pack = await Pack.load('/moth.bin')
  makeView = () => new MothView(pack, null as never, null as never, new Thrift())
})

const HZ = 72
const SENSES: Senses = { lamp: { x: 0.33, y: 1.115, z: 1.69 }, lift: 0, speed: 0, held: false, visitor: { x: 0, y: 1.62, z: 2.25 } }
type Turn = readonly [number, number, number]
/** Fingers up, palm towards her; a palm held up from below. */
const FLAT: Turn = [1.1, 0.3, 0]
class Scene {
  readonly mind: Mind
  readonly view = makeView()
  readonly senses: Senses
  readonly joints = [new Float32Array(HAND_FLOATS), new Float32Array(HAND_FLOATS)] as const
  /** The visitor stands so high (m). */
  constructor(eyes = 1.62) {
    let n = 5
    this.mind = new Mind(() => (n = n * 16807 % 2147483647) / 2147483647)
    this.senses = { ...SENSES, visitor: { ...SENSES.visitor, y: eyes } }
    this.mind.act('to-rim')
    this.run(11)
  }
  hand(side: 0 | 1, tip: Vector3 | null, turn: Turn = FLAT): void {
    const both = [...this.mind.bare] as [Bare | null, Bare | null]
    if (!tip) both[side] = null
    else {
      const j = this.joints[side]
      const at = tip.clone()
      const q = new Quaternion().setFromEuler(new Euler(...turn, 'YXZ'))
      for (let i = 0; i < 2; i++) {
        poseHand(side, at, q, 0.15, j)
        at.add(tip).sub(new Vector3().fromArray(j, 14 * 8))
        if (i === 0) continue
      }
      both[side] = { joints: j, x: at.x, y: at.y, z: at.z }
    }
    this.mind.bare = both
  }
  step(): void { this.mind.update(1 / HZ, this.senses); this.view.update(this.mind) }
  run(seconds: number, each?: (t: number) => void): void {
    for (let i = 0; i < seconds * HZ; i++) { each?.(i / HZ); this.step() }
  }
  /** A place on her as modelled, in the house. */
  on(bone: number, x: number, y: number, z: number): Vector3 { return new Vector3(x, y, z).applyMatrix4(bones[bone] as Matrix4) }
  /** From `out` metres before a place, with `speed`, to it; then `then`. */
  /** The deepest place of the shown hand in her skin (m); smaller than nothing: outside. */
  sunk(side: 0 | 1): number {
    const off = this.mind.meeting.off[side]
    let deep = -9
    for (let j = 0; j < 25; j++) {
      const p = new Vector3().fromArray(this.joints[side], j * 8).add(off)
      for (const round of ROUNDS) {
        const q = p.clone().applyMatrix4((bones[round.bone] as Matrix4).clone().invert()).sub(round.at)
        const a = Math.hypot(q.x / round.r.x, q.y / round.r.y, q.z / round.r.z)
        deep = Math.max(deep, (1 - a) * Math.min(round.r.x, round.r.y, round.r.z))
      }
    }
    return deep
  }
  get face(): number {
    const { visitor } = this.senses
    return Math.min(...([[2, 0, 1.985, 0.23], [2, 0.106, 1.99, 0.24], [2, -0.106, 1.99, 0.24], [5, -0.58, 2.48, 0.29], [8, 0.58, 2.48, 0.29], [4, -0.35, 2.43, 0.27], [7, 0.35, 2.43, 0.27]] as const).map(([b, x, y, z]) => this.on(b, x, y, z).distanceTo(visitor as Vector3)))
  }
}
const soft = (a: number, b: number, t: number): number => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k) }
/** Strokes: comes slowly from 0.35 m away, then goes up and down on the place. */
function stroke(scene: Scene, seconds: number, place: () => Vector3, side: 0 | 1 = 1, each?: (t: number) => void, turn: Turn = FLAT): void {
  const from = place().add(new Vector3(0.05, -0.15, 0.32))
  const to = place()
  scene.run(seconds, t => {
    const at = from.clone().lerp(to, soft(0, 1.6, t))
    at.y += 0.05 * Math.sin((t - 1.6) * 2) * soft(1.6, 2, t)
    scene.hand(side, at, turn)
    each?.(t)
  })
}
const tell = (...a: unknown[]): void => { if (process.env.TELL) console.log(...a.map(x => typeof x === 'number' ? Math.round(x * 1000) / 1000 : x)) }

for (const eyes of [1.16, 1.5, 1.62, 1.8]) describe(`eyes at ${eyes} m`, () => {
  it('is at ease under a slow hand at breast, neck, brow and cheek, and goes back', () => {
    for (const [name, bone, x, y, z] of [['breast', 1, 0.03, 1.66, 0.22], ['neck', 1, 0.05, 1.86, 0.20], ['brow', 2, 0.0, 2.07, 0.18], ['cheek', 2, 0.10, 1.90, 0.19]] as const) {
      const s = new Scene(eyes)
      const { feeling, antennae } = s.mind
      const before = { raise: antennae[0].raise, head: s.on(2, 0, 1.985, 0.085) }
      let sunk = -9
      let face = 9
      const parts = new Set<string>()
      stroke(s, 8, () => s.on(bone, x, y, z), 1, () => { sunk = Math.max(sunk, s.sunk(1)); face = Math.min(face, s.face); const p = s.mind.meeting.contacts[1].part; if (p) parts.add(p) }, name === 'brow' ? [0.15, 0.3, 0] : FLAT)
      const palm = s.mind.meeting.contacts[1].at
      const nearer = before.head.distanceTo(palm) - s.on(2, 0, 1.985, 0.085).distanceTo(palm)
      tell(eyes, name, 'calm', feeling.calm, 'nuzzle', feeling.nuzzle, 'nearer', nearer, 'antenna', antennae[0].raise - before.raise, 'sunk', sunk, 'face', face, [...parts].join())
      expect.soft(feeling.calm, name).toBeGreaterThan(0.8)
      expect.soft(feeling.purr, name).toBeGreaterThan(0.7)
      expect.soft(feeling.nuzzle, name).toBeGreaterThan(0.6)
      expect.soft(feeling.felt[1], name).toBeGreaterThan(0.6)
      expect.soft(feeling.felt[0], name).toBeLessThan(0.01)
      expect.soft(sunk, name).toBeLessThan(0.004)
      expect.soft(face, name).toBeGreaterThan(0.35)
      s.hand(1, null)
      s.run(6)
      expect.soft(feeling.calm, name).toBeLessThan(0.05)
      expect.soft(Math.hypot(feeling.leanX, feeling.leanZ), name).toBeLessThan(0.004)
      expect.soft(s.mind.meeting.count, name).toBe(0)
    }
  })
})

it('first holds still, then breathes more slowly and more deeply', () => {
  const s = new Scene()
  let most = 0
  let still = 0
  stroke(s, 16, () => s.on(1, 0.03, 1.66, 0.22), 1, t => { still = Math.max(still, s.mind.feeling.still); if (t > 6) most = Math.max(most, s.mind.breath) })
  expect(still).toBeGreaterThan(0.6)
  expect(most).toBeGreaterThan(1.5)
})

it('never lets a hand sink in or spring, even if the real one goes right through her', () => {
  for (const to of [[1, 0, 1.70, -0.5], [2, 0, 1.98, -0.4], [1, -0.4, 1.6, 0.0]] as [number, number, number, number][]) {
    const s = new Scene()
    const from = s.on(1, 0.1, 1.70, 0.60)
    const end = s.on(...to)
    let sunk = -9
    let quickest = 0
    let real = 0
    const last = new Vector3()
    const was = new Vector3()
    s.run(4, t => {
      const at = from.clone().lerp(end, soft(0.2, 1.8, t) - soft(2.4, 3.8, t))
      s.hand(1, at)
      const shown = new Vector3().fromArray(s.joints[1], 14 * 8).add(s.mind.meeting.off[1])
      if (t > 0.1) { quickest = Math.max(quickest, shown.distanceTo(last) * HZ); real = Math.max(real, at.distanceTo(was) * HZ); sunk = Math.max(sunk, s.sunk(1)) }
      last.copy(shown)
      was.copy(at)
    })
    tell('through', to.join(), 'sunk', sunk, 'quickest', quickest, 'real', real, 'back', s.mind.feeling.leanZ)
    // The picture before was measured with the hand of this one: that is the little that is allowed.
    expect.soft(sunk).toBeLessThan(0.02)
    expect.soft(quickest).toBeLessThan(real * 2.6)
  }
})

it('draws back from a hand that strikes, waits, and comes again', () => {
  const s = new Scene()
  const place = s.on(1, 0.03, 1.70, 0.20)
  const from = place.clone().add(new Vector3(0.1, 0, 0.5))
  const { feeling } = s.mind
  let most = 0
  let back = 0
  let trust = 0
  s.run(9, t => {
    const at = from.clone().lerp(place, soft(0, 0.28, t) - 0.5 * soft(0.5, 1.4, t) + 0.5 * soft(5, 7, t))
    s.hand(1, at)
    most = Math.max(most, feeling.recoil)
    back = Math.min(back, feeling.leanZ)
    if (t > 1 && t < 2.2) trust = Math.max(trust, feeling.calm, feeling.invite)
  })
  tell('hit', 'recoil', most, 'back', back, 'fright', s.mind.fright, 'calm again', feeling.calm, 'trust too early', trust)
  expect(most).toBeGreaterThan(0.8)
  expect(back).toBeLessThan(-0.06)
  expect(trust).toBeLessThan(0.1)
  expect(feeling.calm).toBeGreaterThan(0.6)
  expect(s.mind.fright).toBeLessThan(0.05)
})

it('takes her eye away gently and is not afraid for long', () => {
  const s = new Scene()
  const { feeling } = s.mind
  let most = 0
  const place = s.on(2, 0.106, 1.99, 0.262)
  const from = place.clone().add(new Vector3(0.05, -0.05, 0.3))
  s.run(4, t => { s.hand(1, from.clone().lerp(place, soft(0, 1.4, t))); most = Math.max(most, feeling.shy) })
  tell('eye', most, feeling.leanZ, s.mind.yaw)
  expect(most).toBeGreaterThan(0.7)
  expect(s.mind.fright).toBe(0)
  s.hand(1, null)
  s.run(3)
  expect(feeling.shy).toBeLessThan(0.05)
})

it('curls an antenna away from a finger, and it comes back to feel it', () => {
  for (const a of [0, 1] as const) {
    const s = new Scene()
    const { feeling } = s.mind
    const sign = a ? 1 : -1
    const tip = (): Vector3 => s.on(4 + a * 3, sign * 0.40, 2.43, 0.255)
    const start = tip()
    const from = start.clone().add(new Vector3(0, -0.1, 0.3))
    let most = 0
    let gone = 0
    let again = 9
    let back = 0
    s.run(6, t => {
      // Reached for, it moves: the finger follows the antenna itself.
      s.hand(1, t < 1.4 ? from.clone().lerp(tip(), soft(0, 1.4, t)) : start.copy(back === 0 && s.mind.feeling.curl[a] < 0.05 ? tip() : start))
      most = Math.max(most, feeling.curl[a])
      if (feeling.curl[a] > 0.8 && back === 0) back = t
      if (back > 0) {
        const d = s.mind.meeting.body.toFeeler(a, s.mind.meeting.contacts[1].tips[1])
        if (t < back + 0.6) gone = Math.max(gone, d)
        else again = Math.min(again, d)
      }
    })
    tell('antenna', a, 'curl', most, 'away', gone, 'again', again)
    expect.soft(most).toBeGreaterThan(0.8)
    expect.soft(gone).toBeGreaterThan(0.10)
    // From the shaft: its feathers reach 0.12 m.
    expect.soft(again).toBeLessThan(0.09)
  }
})

it('closes a foot round a finger, goes with it a little, and lets go', () => {
  for (const foot of [0, 1, 2, 3] as const) {
    const s = new Scene()
    const { feet } = s.mind.carriage
    const at = feet[foot] as Vector3
    const stands = new Vector3(at.x, at.y, at.z)
    s.run(3, t => { s.hand(1, stands.clone().add(new Vector3(0, 0.012 - 0.3 * (1 - soft(0, 1, t)) + 0.03 * soft(1.5, 2.5, t), 0.15 * (1 - soft(0, 1, t)))), [0.2, 0.2, 0]) })
    const finger = s.mind.meeting.contacts[1].tips[2]
    tell('foot', foot, s.mind.feeling.grip[foot], finger.distanceTo(at))
    expect.soft(s.mind.feeling.grip[foot]).toBeGreaterThan(0.9)
    expect.soft(finger.distanceTo(at)).toBeLessThan(0.02)
    s.hand(1, null)
    s.run(2.5)
    expect.soft(s.mind.feeling.grip[foot]).toBeLessThan(0.02)
    expect.soft(stands.distanceTo(feet[foot] as Vector3)).toBeLessThan(0.004)
  }
})

it('shivers where a wing is touched, and its dust stays on that hand only', async () => {
  const { WingAt } = await import('./wingAt')
  const s = new Scene()
  const { wings } = s.mind.meeting
  expect(wings).toBeInstanceOf(WingAt)
  const p = (): Vector3 => (wings as InstanceType<typeof WingAt>).place(s.mind, 0.4, 0.3, 0, -1, new Vector3()).applyMatrix4(bones[1] as Matrix4)
  s.run(4, t => { s.hand(1, p().add(new Vector3(0.02 * Math.sin(t * 5), 0, 0.3 * (1 - soft(0, 1, t))))) })
  tell('wing', s.mind.feeling.shiver, s.mind.shiver, s.mind.feeling.dusted.join())
  expect(s.mind.feeling.shiver).toBeGreaterThan(0.4)
  expect(s.mind.feeling.dusted[1]).toBeGreaterThan(0.2)
  expect(s.mind.feeling.dusted[0]).toBe(0)
  s.hand(1, null)
  s.run(4)
  expect(s.mind.feeling.shiver).toBeLessThan(0.02)
  expect(s.mind.feeling.dusted[1]).toBeGreaterThan(0.2)
})

it('shows that she may be touched: brow and antenna come to a slow hand, not to a quick one', () => {
  const s = new Scene()
  const brow = s.on(2, 0, 2.06, 0.2)
  const place = brow.clone().add(new Vector3(0.10, -0.12, 0.26))
  const from = place.clone().add(new Vector3(0.1, -0.35, 0.15))
  const before = brow.distanceTo(place)
  const feeler = Math.min(s.mind.meeting.body.toFeeler(0, place), s.mind.meeting.body.toFeeler(1, place))
  let least = 9
  s.run(5, t => { s.hand(1, from.clone().lerp(place, soft(0, 1.8, t))); least = Math.min(least, s.face) })
  const { body } = s.mind.meeting
  const now = Math.min(body.toFeeler(0, place), body.toFeeler(1, place))
  tell('invite', s.mind.feeling.invite, 'brow', before - s.on(2, 0, 2.06, 0.2).distanceTo(place), 'antenna', feeler, now, 'face', least)
  expect(s.mind.feeling.invite).toBeGreaterThan(0.5)
  expect(before - s.on(2, 0, 2.06, 0.2).distanceTo(place)).toBeGreaterThan(0.03)
  expect(feeler - now).toBeGreaterThan(0.12)
  expect(least).toBeGreaterThan(0.35)
  const other = new Scene()
  other.run(1, t => { other.hand(1, place.clone().add(new Vector3(0.12 * Math.sin(t * 9), 0, 0))) })
  expect(other.mind.feeling.invite).toBeLessThan(0.15)
})

it('is exactly as before when nobody touches her, and forgets a hand that is lost in the middle of a stroke', () => {
  const s = new Scene()
  s.hand(0, new Vector3(-0.5, 0.9, 2.6))
  const far = new Scene()
  for (const x of [s, far]) { x.mind.act('restless'); x.run(4) }
  expect(s.mind.yaw).toBe(far.mind.yaw)
  expect(s.mind.carriage.leanX).toBe(far.mind.carriage.leanX)
  s.hand(0, null)
  stroke(s, 5, () => s.on(1, 0.03, 1.66, 0.22))
  s.hand(1, null)
  // Shorter than a flicker of the tracking: still the same touch.
  s.run(0.3)
  expect(s.mind.feeling.touched).toBe(true)
  s.run(6)
  expect(s.mind.feeling.touched).toBe(false)
  expect(s.mind.feeling.purr).toBeLessThan(0.02)
})

describe('the story', () => {
  const palm = (): Palm => ({ x: -0.17, y: 1.04, z: 1.96, open: 1, nx: 0, ny: 1, nz: 0, side: 0 })
  it('goes on as soon under a hand as without one', () => {
    for (const act of ['restless', 'stay'] as const) {
      const times = [false, true].map(touched => {
        const s = new Scene()
        s.mind.moon = act === 'stay' ? 1 : 0
        const place = s.on(1, 0.03, 1.66, 0.22)
        s.mind.act(act)
        let when = 0
        s.run(16, t => { if (touched) s.hand(1, place.clone().add(new Vector3(0, 0.05 * Math.sin(t * 2), 0.02))); if (!when && t > 0.1 && s.mind.arrived) when = t })
        return when
      })
      expect(times[0]).toBeGreaterThan(1)
      expect(times[1]).toBe(times[0])
    }
  })
  it('still lays the foot on an offered palm while the other hand strokes her', () => {
    const s = new Scene()
    const place = s.on(1, 0.10, 1.66, 0.22)
    s.mind.act('offer')
    s.mind.palm = palm()
    s.run(14, t => { s.hand(1, place.clone().add(new Vector3(0.02, 0.05 * Math.sin(t * 2), 0.03))) })
    tell('both', s.mind.resting, s.mind.feeling.calm)
    expect(s.mind.resting).toBeGreaterThan(3)
    expect(s.mind.feeling.calm).toBeGreaterThan(0.8)
  })
  it('lays the foot on the very hand that is seen, at every height', () => {
    for (const eyes of [1.16, 1.5, 1.62, 1.8]) {
      const s = new Scene(eyes)
      s.mind.act('offer')
      const at = palm()
      at.y = Math.max(0.86, eyes - 0.58)
      s.run(14, t => {
        // Palm up, its middle at the place.
        s.hand(0, new Vector3(at.x, at.y, at.z - 0.09), [0, 0, Math.PI])
        s.mind.palm = t > 0.2 ? { ...at } : null
      })
      tell('own hand', eyes, s.mind.resting, s.mind.meeting.contacts[0].part ?? '-', s.mind.feeling.grip.join())
      expect.soft(s.mind.resting).toBeGreaterThan(3)
      expect.soft(s.mind.feeling.recoil).toBe(0)
    }
  })
  it('lets a controller stroke her that was held out before', () => {
    const s = new Scene()
    s.mind.act('offer')
    const from = new Vector3(-0.17, 1.10, 1.96)
    s.run(12, t => {
      const to = s.on(1, 0.05, 1.66, 0.21)
      const p = from.clone().lerp(to, soft(3, 4.5, t))
      p.y += 0.03 * Math.sin(t * 2.5) * soft(4.5, 5, t)
      s.mind.palm = { ...palm(), x: p.x, y: p.y + 0.04, z: p.z, side: 1 }
      s.mind.bare = [null, { joints: null, x: p.x, y: p.y, z: p.z }]
    })
    tell('controller', s.mind.feeling.calm, s.mind.feeling.felt[1], s.mind.carriage.touch.share)
    expect(s.mind.feeling.calm).toBeGreaterThan(0.8)
    expect(s.mind.feeling.felt[1]).toBeGreaterThan(0.6)
    expect(s.mind.carriage.touch.share).toBeLessThan(0.05)
  })
  it('does not take a palm that lies on her breast for an offer', () => {
    const s = new Scene()
    s.mind.act('offer')
    const place = s.on(1, 0.03, 1.66, 0.22)
    s.run(8, t => { s.hand(1, place.clone().add(new Vector3(0, 0, 0.02))); if (t > 0.3) s.mind.palm = { ...palmOf(s.joints[1], 1, palm()), open: 1 } })
    expect(s.mind.carriage.touch.share).toBeLessThan(0.05)
    expect(s.mind.feeling.calm).toBeGreaterThan(0.8)
  })
  it('begins the offer anew after she was restless, with the roof open', () => {
    const s = new Scene()
    s.mind.moon = 1
    s.mind.act('offer')
    s.mind.palm = palm()
    s.run(14)
    expect(s.mind.arrived).toBe(true)
    s.mind.palm = null
    s.mind.act('restless')
    s.run(8)
    s.mind.act('offer')
    expect(s.mind.arrived).toBe(false)
    expect(s.mind.resting).toBe(0)
    s.mind.palm = palm()
    s.run(4)
    expect(s.mind.arrived).toBe(false)
    s.run(10)
    expect(s.mind.arrived).toBe(true)
    s.mind.act('stay')
    s.run(1)
    expect(s.mind.resting).toBe(0)
  })
  it('takes the foot back calmly when the palm is gone in the middle of a reach', () => {
    const s = new Scene()
    s.mind.act('offer')
    s.mind.palm = palm()
    for (let i = 0; i < 9 * HZ && s.mind.carriage.touch.phase !== 'reaching'; i++) s.step()
    s.run(0.4)
    s.mind.palm = null
    let quickest = 0
    const last = { ...s.mind.carriage.touch.foot }
    s.run(4, () => { const { foot } = s.mind.carriage.touch; quickest = Math.max(quickest, Math.hypot(foot.x - last.x, foot.y - last.y, foot.z - last.z) * HZ); Object.assign(last, foot) })
    expect(quickest).toBeLessThan(1.2)
    expect(s.mind.carriage.touch.share).toBeLessThan(0.02)
  })
  it('looks where she is told on the stand, softly, and back', () => {
    for (const act of ['offer', 'restless', 'stay'] as Act[]) {
      const s = new Scene()
      s.mind.act(act)
      s.run(3)
      const goal = new Vector3(0.33, 1.115, 1.69)
      s.mind.look = goal
      const miss = (): number => s.on(2, 0, 1.985, 1.085).sub(s.on(2, 0, 1.985, 0.085)).angleTo(goal.clone().sub(s.on(2, 0, 1.985, 0.085)))
      const before = miss()
      let quickest = 0
      let yaw = s.mind.yaw
      s.run(3, () => { quickest = Math.max(quickest, Math.abs(s.mind.yaw - yaw) * HZ); yaw = s.mind.yaw })
      tell('look', act, before, miss(), quickest)
      expect.soft(miss()).toBeLessThan(0.45)
      expect.soft(quickest).toBeLessThan(1.6)
      s.mind.look = null
    }
  })
  it('fans the lamp once', () => {
    const s = new Scene()
    s.mind.moon = 1
    s.mind.act('stay')
    s.run(9)
    s.mind.fan()
    let most = 0
    let when = 0
    let gust = 0
    let airy = 0
    s.run(2.5, t => {
      const v = (s.mind.carriage.drag[0] + s.mind.carriage.drag[1]) / 2 / 0.135
      if (v > most) { most = v; when = t }
      if (s.mind.gust > gust) { gust = s.mind.gust; airy = t }
    })
    tell('fan', 'speed', most, 'at', when, 'gust', gust, 'at', airy)
    expect(gust).toBeGreaterThan(0.3)
    expect(Math.abs(airy - 0.45)).toBeLessThan(0.06)
    expect(Math.abs(when - airy)).toBeLessThan(0.05)
  })
})
