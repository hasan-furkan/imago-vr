import { Vector3, Vector4, type Matrix4 } from 'three'
import { JOINT_STRIDE, WRIST, at } from '../core/joints'
import { clamp, ease } from '../core/noise'
import { Body, type Part } from './body'
import type { WingAt, Winged } from './wingAt'

/** One hand of the visitor that is free: its joints, or only a place (a controller). */
export interface Bare { joints: ArrayLike<number> | null; x: number; y: number; z: number }
export type BareHands = readonly [Bare | null, Bare | null]

/** What a hand feels of her in this picture. */
export interface Contact {
  /** Is there a hand, and is it in her fur or on her eye? */
  seen: boolean
  part: Part | null
  side: number
  /** Where, and out of her there. */
  readonly at: Vector3
  readonly normal: Vector3
  /** How fast the hand moves, and how fast it came towards her (m/s). */
  speed: number
  towards: number
  /** For so long it has been slow (s). */
  slowFor: number
  /** From the skin of the hand to hers (m); smaller than nothing: it would be inside. */
  gap: number
  /** Which antenna, and which side of the wings, it touches; or null. */
  feeler: 0 | 1 | null
  wing: 0 | 1 | null
  /** Tips of thumb, index and middle finger; a controller has one place for all. */
  readonly tips: readonly [Vector3, Vector3, Vector3]
  readonly palm: Vector3
}
const contact = (): Contact => ({
  seen: false, part: null, side: 1, at: new Vector3(), normal: new Vector3(0, 0, 1), speed: 0, towards: 0, slowFor: 0, gap: 9, feeler: null, wing: null,
  tips: [new Vector3(), new Vector3(), new Vector3()], palm: new Vector3(),
})

export const MEET = {
  /** Under a hand her hair is still so thick: a part of what it was, and at least so much (m). */
  pressed: 0.36, least: 0.009,
  /** So many places press the fur in one picture: five for each hand, the rest is what a stroke leaves behind. */
  places: 16, live: 5,
  /** A stroke leaves a place every so many metres, and it rises again in about so many seconds. */
  every: 0.035, rises: 1.5,
  /** Slower than this it comes as a friend (m/s). */
  slow: 0.45,
  /** Farther from her than this a hand is nobody's business (m). */
  far: 1.6,
} as const

/** Joints that must stay outside her: tips, middles of the fingers, knuckles. The palm is reckoned. */
const OUTSIDE = [4, 9, 14, 19, 24, 7, 12, 17, 22, 6, 11, 16, 21, 2, 0, 5, 20] as const
const TIPS = [4, 9, 14] as const
/** Which joints press the fur, and how wide (m). The first is the palm. */
const PRESS = [[-1, 0.050], [4, 0.024], [8, 0.028], [13, 0.028], [18, 0.030]] as const

const p = new Vector3()
const q = new Vector3()

interface Trace { bone: 1 | 2 | 9; at: Vector3; way: Vector3; left: number }

/**
 * Her body and the visitor's hands: who touches what, where the shown hand has to stay so that it never sinks into her,
 * and where her fur lies down. Done after her bones are known; no picture is needed for it.
 */
export class Meeting {
  readonly body = new Body()
  readonly contacts: readonly [Contact, Contact] = [contact(), contact()]
  /** The shown hand stays away from the measured one by this much (m, house). */
  readonly off: readonly [Vector3, Vector3] = [new Vector3(), new Vector3()]
  /** For the shader: place and size; way of the stroke and strength. The first `count` count. */
  readonly press = Array.from({ length: MEET.places }, () => new Vector4())
  readonly way = Array.from({ length: MEET.places }, () => new Vector4())
  count = 0
  /** Without it no hand can touch a wing. */
  wings: WingAt | null = null
  hands: BareHands = [null, null]
  /** How strongly each hand lies in the fur just now: it comes quickly and goes slowly. */
  private readonly lies: [number, number] = [0, 0]
  private readonly known: [boolean, boolean] = [false, false]
  private readonly before = [new Vector3(), new Vector3()] as const
  private readonly moving = [new Vector3(), new Vector3()] as const
  private readonly traces: Trace[] = []
  private readonly last = [new Vector3(), new Vector3()] as const

  update(dt: number, bones: readonly Matrix4[], her: Winged): void {
    const { body, contacts, hands } = this
    this.count = 0
    body.pose(bones)
    for (const side of [0, 1] as const) {
      const hand = hands[side]
      const c = contacts[side]
      c.seen = hand !== null
      if (!hand || dt <= 0) {
        if (hand) continue
        c.part = c.feeler = c.wing = null
        c.gap = 9
        c.slowFor = 0
        this.known[side] = false
        this.lies[side] = 0
        this.off[side].multiplyScalar(1 - ease(8, dt))
        continue
      }
      this.palm(hand, c.palm)
      const v = this.moving[side]
      if (this.known[side]) v.lerp(p.subVectors(c.palm, this.before[side]).divideScalar(dt).clampLength(0, 4), ease(22, dt))
      else { v.set(0, 0, 0); this.off[side].set(0, 0, 0); this.last[side].copy(this.joint(hand, 14, q)) }
      this.known[side] = true
      this.before[side].copy(c.palm)
      c.speed = v.length()
      c.slowFor = c.speed < MEET.slow ? c.slowFor + dt : 0
      if (c.palm.distanceTo(body.head) > MEET.far && c.palm.distanceTo(p.setFromMatrixPosition(bones[1] as Matrix4)) > MEET.far * 2) {
        c.part = c.feeler = c.wing = null
        c.gap = 9
        this.off[side].set(0, 0, 0)
        continue
      }
      this.keepOut(dt, side, hand)
      this.touch(dt, side, hand, bones, her)
      this.lie(dt, side, hand, bones)
    }
    this.fade(dt, bones)
  }

  private palm(hand: Bare, to: Vector3): Vector3 {
    const { joints } = hand
    if (!joints) return to.set(hand.x, hand.y, hand.z)
    const w = WRIST * JOINT_STRIDE
    const m = 11 * JOINT_STRIDE
    return to.set(at(joints, w) * 0.38 + at(joints, m) * 0.62, at(joints, w + 1) * 0.38 + at(joints, m + 1) * 0.62, at(joints, w + 2) * 0.38 + at(joints, m + 2) * 0.62)
  }
  private joint(hand: Bare, j: number, to: Vector3): Vector3 {
    if (j < 0 || !hand.joints) return this.palm(hand, to)
    return to.set(at(hand.joints, j * JOINT_STRIDE), at(hand.joints, j * JOINT_STRIDE + 1), at(hand.joints, j * JOINT_STRIDE + 2))
  }
  private thick(hand: Bare, j: number): number { return !hand.joints ? 0.024 : j < 0 ? 0.015 : clamp(at(hand.joints, j * JOINT_STRIDE + 7), 0.005, 0.014) }

  /**
   * The shown hand goes after the measured one, but not through her. It is led from where it was: so it stays on the side
   * that it came from, and never springs, even if the real hand goes right through where she seems to be.
   */
  private keepOut(dt: number, side: 0 | 1, hand: Bare): void {
    const { body } = this
    const off = this.off[side]
    // Back to the real hand soon, but far away from it no faster than a hand goes.
    const length = off.length()
    if (length > 0) off.multiplyScalar(1 - Math.min(ease(14, dt), (0.6 + 0.5 * this.contacts[side].speed) * dt / length))
    const all: readonly number[] = hand.joints ? [-1, ...OUTSIDE] : [-1]
    for (let pass = 0; pass < 14; pass++) {
      let deepest = 0
      for (const j of all) {
        this.joint(hand, j, p).add(off)
        const deep = this.thick(hand, j) + held(body, p)
        if (deep > deepest) { deepest = deep; q.copy(body.normal) }
      }
      if (deepest < 1e-4) break
      off.addScaledVector(q, deepest)
    }
  }

  /** So long a finger has been on her eye (s). */
  private readonly poking: [number, number] = [0, 0]

  private touch(dt: number, side: 0 | 1, hand: Bare, bones: readonly Matrix4[], her: Winged): void {
    const { body } = this
    const c = this.contacts[side]
    const was = c.part
    c.gap = 9
    let best = 9
    let part: Part = 'breast'
    let fur = 0
    let poked = false
    let covered = false
    for (const j of hand.joints ? [-1, 4, 9, 14, 19, 24, 11] : [-1]) {
      this.joint(hand, j, p).add(this.off[side])
      const far = body.nearest(p) - this.thick(hand, j)
      c.gap = Math.min(c.gap, far)
      // How deep in the hair: the eye has none, so there it is the skin itself.
      const deep = far - body.fur * 0.55
      if (body.part === 'eye') {
        if (deep > (was === 'eye' ? 0.012 : 0.002)) continue
        // Only a finger that points at it is meant for the eye; a hand that lies flat on her face covers it as well.
        if (j === 9 || j === 14 || !hand.joints) poked = true
        else covered = true
        if (best > 0) { c.side = body.side; c.at.copy(p); c.normal.copy(body.normal) }
        continue
      }
      if (deep < best) { best = deep; part = body.part; fur = body.fur; c.side = body.side; c.at.copy(p); c.normal.copy(body.normal) }
    }
    const lies = best < (was ? fur * 0.3 + 0.006 : 0.002)
    this.poking[side] = poked && !lies ? this.poking[side] + dt : 0
    // A stroke that slips over her eye goes on as a stroke.
    if (poked && !lies && was && was !== 'eye' && this.poking[side] < 0.35) { poked = false; covered = true }
    c.part = lies ? part : poked ? 'eye' : covered ? 'cheek' : null
    c.towards = -this.moving[side].dot(c.normal)
    TIPS.forEach((j, i) => { this.joint(hand, j, c.tips[i as 0 | 1 | 2]).add(this.off[side]) })
    const old = c.feeler
    c.feeler = null
    let near = 9
    // A hand on her brow is beside the roots of both: that is no touch of an antenna.
    if (!c.part) for (const s of [0, 1] as const) for (const tip of [...c.tips, c.palm]) {
      const d = body.toFeeler(s, tip)
      if (d < near && d < (old === s ? 0.06 : 0.042)) { near = d; c.feeler = s }
    }
    c.wing = null
    if (!this.wings || c.part) return
    // Her right wing is 0, as in all numbers about wings.
    for (const s of [0, 1] as const) for (const tip of [c.tips[1], c.palm]) {
      if (this.wings.distance(her, bones[1] as Matrix4, s === 0 ? 1 : -1, tip, p) < 0.03) c.wing = s
    }
  }

  /** The hair under the hand, and what a stroke leaves. */
  private lie(dt: number, side: 0 | 1, hand: Bare, bones: readonly Matrix4[]): void {
    const c = this.contacts[side]
    const wide = c.gap < 0.13
    this.lies[side] += ((wide ? 1 : 0) - this.lies[side]) * ease(wide ? 14 : 5, dt)
    const strength = this.lies[side]
    if (strength < 0.02) return
    const v = this.moving[side]
    const pace = Math.min(1, c.speed / 0.25)
    for (const [j, size] of hand.joints ? PRESS : [PRESS[0]]) {
      this.joint(hand, j, p).add(this.off[side])
      this.add(p, size, v, pace, strength)
    }
    // The way of one finger, not of whichever touches most just now.
    const lies = c.tips[2]
    if (!c.part || c.part === 'eye') { this.last[side].copy(lies); return }
    if (lies.distanceTo(this.last[side]) < MEET.every) return
    const bone = c.part === 'brow' || c.part === 'cheek' ? 2 : 1
    const back = q.setFromMatrixPosition(bones[bone] as Matrix4)
    const trace = this.traces.length < MEET.places - 2 * MEET.live ? { bone, at: new Vector3(), way: new Vector3(), left: 1 } as Trace : this.traces.shift() as Trace
    trace.bone = bone
    trace.left = 1
    trace.way.subVectors(lies, this.last[side]).normalize()
    // Fixed to her, as she breathes and leans.
    turnBack(trace.way, bones[bone] as Matrix4)
    trace.at.copy(this.last[side]).sub(back)
    turnBack(trace.at, bones[bone] as Matrix4)
    this.traces.push(trace)
    this.last[side].copy(lies)
  }

  private fade(dt: number, bones: readonly Matrix4[]): void {
    for (const t of this.traces) t.left -= dt / (MEET.rises * 1.6)
    while (this.traces[0] && this.traces[0].left <= 0) this.traces.shift()
    for (const t of this.traces) {
      const bone = bones[t.bone] as Matrix4
      p.copy(t.at).applyMatrix4(bone)
      q.copy(t.way).transformDirection(bone)
      const left = Math.max(0, t.left)
      this.add(p, 0.046, q, 2, 0.9 * left * left * (3 - 2 * left))
    }
  }
  private add(place: Vector3, size: number, way: Vector3, pace: number, strength: number): void {
    if (this.count >= MEET.places) return
    this.press[this.count]?.set(place.x, place.y, place.z, size)
    const l = way.length() || 1
    this.way[this.count]?.set(way.x / l * pace, way.y / l * pace, way.z / l * pace, strength)
    this.count++
  }
}

/** How far a place may be from her: hair stays under a hand, the eye has none. */
function held(body: Body, place: Vector3): number {
  const far = body.nearest(place)
  return (body.part === 'eye' ? 0.001 : Math.max(MEET.least, body.fur * MEET.pressed)) - far
}

/** Turns a direction of the house into the frame of a bone. */
function turnBack(d: Vector3, bone: Matrix4): void {
  const e = bone.elements
  d.set(d.x * e[0] + d.y * e[1] + d.z * e[2], d.x * e[4] + d.y * e[5] + d.z * e[6], d.x * e[8] + d.y * e[9] + d.z * e[10])
}
