import { readFileSync } from 'node:fs'
import { Euler, Quaternion, Vector3, type Matrix4 } from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { emptyHand, readHand } from '../core/grab'
import { poseHand } from '../core/hold'
import { HAND_FLOATS } from '../core/joints'
import { HangingLamp } from '../core/lamp'
import { Mind } from '../core/mind'
import { Palms, palmOf } from '../core/palm'
import { Thrift } from '../view/thrift'

/** A palm held out to her: her real bones, SYNTHETIC hands, measured and judged as in a visit. */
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

type Turn = readonly [number, number, number]
/** Turned up, the fingers towards her and a little raised; and flat on her, the palm towards her. */
const UP: Turn = [0.45, 0.45, Math.PI]
const ON_HER: Turn = [1.1, 0.3, 0]
interface Hand { side?: 0 | 1; turn?: Turn; from: number; to?: number; seconds?: number; eyes?: number; seen?: (t: number) => boolean; before?: number; at: (t: number, breast: Vector3) => Vector3 }
interface Told { lands: number; rests: number; phases: string[]; pushed: number; asks: boolean; slides: number; far: number; share: number; lean: number }

/** `at`: the tip of the middle finger, `t` seconds after `from`; `from` counts from the moment her feet are down. */
function meet({ side = 0, turn = UP, from, to = 99, seconds = 8, eyes = 1.5, seen = () => true, at }: Hand): Told {
  let n = 5
  const mind = new Mind(() => (n = n * 16807 % 2147483647) / 2147483647)
  const view = makeView()
  const lamp = new HangingLamp()
  const palms = new Palms()
  const visitor = { x: 0, y: eyes, z: 2.25 }
  const joints = new Float32Array(HAND_FLOATS)
  const hands: [ReturnType<typeof emptyHand>, ReturnType<typeof emptyHand>] = [emptyHand(), emptyHand()]
  const q = new Quaternion().setFromEuler(new Euler(...turn, 'YXZ'))
  const told: Told = { lands: -1, rests: -1, phases: [], pushed: 0, asks: false, slides: 0, far: 0, share: 0, lean: 0 }
  mind.act('to-rim')
  let breast: Vector3 | null = null
  let still = 0
  for (let t = 0; told.lands < 0 || t < told.lands + from + seconds; t += 1 / 72) {
    if (told.lands < 0 && mind.carriage.beside && !mind.carriage.flying && t > 2) { told.lands = t; still = mind.carriage.slideZ }
    if (mind.arrived) mind.act('offer')
    const since = told.lands < 0 ? -1 : t - told.lands - from
    hands[side].seen = false
    mind.bare = [null, null]
    if (since >= 0 && since < to && seen(since)) {
      breast ??= new Vector3(0, 1.62, 0.23).applyMatrix4(bones[1] as Matrix4)
      const tip = at(since, breast.clone())
      const hollow = tip.clone()
      for (let i = 0; i < 2; i++) { poseHand(side, hollow, q, 0.1, joints); if (i === 0) hollow.add(tip).sub(new Vector3().fromArray(joints, 14 * 8)) }
      readHand(joints, side, lamp, hands[side])
      hands[side].seen = true
      palmOf(joints, side, palms.both[side])
      const bare = { joints, x: hollow.x, y: hollow.y, z: hollow.z }
      mind.bare = side ? [null, bare] : [bare, null]
    }
    mind.palm = palms.update(1 / 72, hands, null, visitor, { x: mind.root.x, y: mind.root.y + 0.55, z: mind.root.z })
    mind.update(1 / 72, { lamp: { x: 0.33, y: 1.1, z: 1.69 }, lift: 0, speed: 0, held: false, visitor })
    view.update(mind)
    const { touch } = mind.carriage
    if (told.phases.at(-1) !== touch.phase) told.phases.push(touch.phase)
    if (told.rests < 0 && touch.phase === 'resting') told.rests = since
    if (since > 0) {
      told.pushed = Math.max(told.pushed, mind.meeting.off[side].length())
      told.asks ||= touch.asks
      told.share = Math.max(told.share, touch.share)
      told.lean = Math.max(told.lean, Math.hypot(mind.carriage.slideX, mind.carriage.slideZ - still))
      if (touch.phase === 'resting' && touch.resting > 0.2) {
        const palm = palms.both[side], off = mind.meeting.off[side]
        told.far = Math.max(told.far, Math.hypot(touch.foot.x - palm.x - off.x, touch.foot.y - palm.y - off.y, touch.foot.z - palm.z - off.z))
      }
    }
  }
  return told
}
/** Out of her breast towards the visitor (m). */
const before = (p: Vector3, out: number, up = 0, aside = 0): Vector3 => p.add(new Vector3(0.5 * out + aside, up, 0.86 * out))

describe('a palm turned up gets her foot', () => {
  it('held out early: right after she landed, the tips in her fur, sinking a little, for hardly more than a second', () => {
    const told = meet({ from: 0.85, to: 1.35, at: (t, p) => before(p, 0, -0.1 * Math.min(t, 1.2)) })
    expect(told.phases).toContain('reaching')
    // Whoever keeps it there has the foot in time.
    const kept = meet({ from: 0.85, at: (t, p) => before(p, 0, -0.1 * Math.min(t, 1.2)) })
    expect(kept.rests).toBeGreaterThan(1)
    expect(kept.rests).toBeLessThan(2.2)
    expect(kept.phases).not.toContain('drawing-back')
  })

  for (const [name, out, up] of [['tips in her fur', 0, 0], ['tips deep in it', -0.03, -0.02], ['before her breast', 0.08, 0], ['under her breast', 0.02, -0.2], ['an arm away', 0.22, -0.08]] as const) {
    it(`${name}: either hand, sitting and standing, in about two seconds, and it stays`, () => {
      for (const side of [0, 1] as const) for (const eyes of [1.5, 1.62]) {
        // It trembles as a hand does.
        const told = meet({ side, eyes, from: 2.5, turn: side ? [0.45, 0.1, Math.PI] : UP, at: (t, p) => before(p, out + 0.004 * Math.sin(t * 9), up + 0.004 * Math.sin(t * 7)) })
        if (process.env.TELL) console.log(name, side, eyes, told)
        expect.soft(told.rests, `${side} ${eyes}`).toBeGreaterThan(0.8)
        expect.soft(told.rests, `${side} ${eyes}`).toBeLessThan(2.4)
        expect.soft(told.phases, `${side} ${eyes}`).not.toContain('drawing-back')
        // The foot lies on the hand that is seen, and she does not push that away.
        expect.soft(told.far, `${side} ${eyes}`).toBeLessThan(0.012)
        expect.soft(told.pushed, `${side} ${eyes}`).toBeLessThan(0.06)
      }
    })
  }

  it('also when the hand is lost for a moment, or was there before she came', () => {
    const lost = meet({ from: 2.5, at: (_, p) => before(p, 0.05), seen: t => t < 0.7 || t > 0.95 })
    expect(lost.rests).toBeGreaterThan(0)
    expect(lost.rests).toBeLessThan(2.8)
    const early = meet({ from: 0, at: (_, p) => before(p, 0.05) })
    expect(early.rests).toBeLessThan(2.4)
  })

  it('out of reach she stretches towards it, and takes it when it comes nearer', () => {
    const far = (t: number, p: Vector3): Vector3 => {
      const k = 1 - Math.min(1, Math.max(0, (t - 4) / 1))
      return before(p, 0.2 + 0.3 * k, -0.1 - 0.3 * k, 0.05 + 0.5 * k)
    }
    const told = meet({ from: 2.5, to: 3.9, seconds: 3.9, at: far })
    expect(told.asks).toBe(true)
    expect(told.rests).toBe(-1)
    expect(told.share).toBeGreaterThan(0.6)
    expect(told.lean).toBeGreaterThan(0.12)
    const near = meet({ from: 2.5, at: far })
    if (process.env.TELL) console.log('nearer', near)
    expect(near.rests).toBeGreaterThan(4)
    expect(near.rests).toBeLessThan(6.5)
  })
})

describe('stroking stays stroking', () => {
  const none = (told: Told, share = 0.02): void => { expect.soft(told.rests).toBe(-1); expect.soft(told.share).toBeLessThan(share) }
  it('a hand that lies on her with the palm towards her, still or moving', () => {
    for (const side of [0, 1] as const) for (const wide of [0, 0.05, 0.09]) for (const quick of [1, 2, 3]) {
      none(meet({ side, from: 2.5, seconds: 10, turn: ON_HER, at: (t, p) => before(p, 0.3 * Math.max(0, 1 - t), wide * Math.sin(t * quick)) }))
    }
  })
  it('a hand that moves in her fur with the palm turned up, as under a chin', () => {
    for (const quick of [2, 3, 4]) none(meet({ from: 2.5, seconds: 10, at: (t, p) => before(p, 0, 0.06 * Math.sin(t * quick)) }), 0.98)
  })
})
