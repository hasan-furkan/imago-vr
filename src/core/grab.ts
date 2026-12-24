import { palmLength, gripOf } from './hold'
import { FINGER_BASES, INDEX_TIP, JOINT_STRIDE, THUMB_TIP, TIPS, WRIST, at, distanceBetween, type HandSide } from './joints'
import { LAMP } from './lamp'
import { clamp, ease, smoothstep } from './noise'

export interface Place { x: number; y: number; z: number }
export interface Hand extends Place {
  seen: boolean
  /** 0 clearly open, 1 closed. */
  tight: number
  /** The hollow of the palm: where a held thing lies. It does not move when only the fingers do. */
  palm: Place
  /** The line through the hollow of a fist, from the little finger's side or towards it. */
  axis: Place
  /** It is closing the flame in: it does not want to carry the lamp. */
  cups?: boolean
  /** Only because the glass is between thumb and finger: a lamp that swings there makes that, too. */
  round?: boolean
}
export const emptyHand = (): Hand => ({ seen: false, tight: 0, x: 0, y: 0, z: 0, palm: { x: 0, y: 0, z: 0 }, axis: { x: 1, y: 0, z: 0 } })

export const GRAB = {
  /** From a hand to the lamp or its chain (m). Generous: nobody should have to aim in the dark. */
  reach: 0.15,
  /** So far up the chain it can be taken (m). */
  chain: 0.42,
  closes: 0.55,
  /**
   * To take is something that a hand does, not something that happens to it: it closes, by at least so much, within
   * moments. A resting or half closed hand takes nothing, wherever the lamp swings.
   */
  closing: 0.25, forgets: 0.15,
  /** After a let-go the lamp is free: for that hand until it was so far away (m), or was open for so long (s) and closes anew. */
  away: 0.3, open: 0.35, anew: 0.6,
  /** Only a hand that is clearly open lets go, and only if it stays open for a moment (s). A relaxed hand holds on. */
  opens: 0.2, sure: 0.3,
  /** In a throw the hand is quick and opens only for a moment (m/s, s). */
  quick: 0.9, throws: 0.07,
  /** A fist that arrives closed at a lamp that hangs still takes it if it stays (s): alone, and out of another hand. */
  stays: 0.3, staysToTake: 0.45, still: 0.35,
  /** The lamp comes into the palm no faster than this (m/s): faster would startle her. */
  settles: 0.95,
  /** A fist round the chain sits so far above the handle (m). */
  above: 0.052,
  /** So near to the handle it is the handle that is taken, however the hand is turned (m). */
  handle: 0.085,
  radius: 0.066,
} as const

/** From a place to the lamp, handle to foot. */
export function toLamp(p: Place, lamp: Place): number {
  const y = clamp(p.y, lamp.y - LAMP.foot, lamp.y + 0.06)
  return Math.hypot(p.x - lamp.x, p.y - y, p.z - lamp.z)
}
/** The same with the chain above it. */
function toAny(p: Place, lamp: Place): number {
  const y = clamp(p.y, lamp.y, lamp.y + GRAB.chain)
  return Math.min(toLamp(p, lamp), Math.hypot(p.x - lamp.x, p.y - y, p.z - lamp.z) + 0.02)
}

const knuckles: Place = { x: 0, y: 0, z: 0 }
const tip: Place = { x: 0, y: 0, z: 0 }
const read = (joints: ArrayLike<number>, j: number, to: Place): Place => {
  to.x = at(joints, j * JOINT_STRIDE)
  to.y = at(joints, j * JOINT_STRIDE + 1)
  to.z = at(joints, j * JOINT_STRIDE + 2)
  return to
}
const between = (joints: ArrayLike<number>, a: number, b: number): number => distanceBetween(joints, a * JOINT_STRIDE, joints, b * JOINT_STRIDE)

/** Where a bare hand would hold something, and how closed it is by its own size: a pinch, a fist, or fingers round the glass. */
export function readHand(joints: ArrayLike<number>, side: HandSide, lamp: Place, out: Hand): void {
  const size = palmLength(joints)
  const pinch = 1 - clamp((between(joints, THUMB_TIP, INDEX_TIP) / size - 0.25) / 0.45)
  let far = 0
  for (const j of TIPS) if (j !== THUMB_TIP) far += between(joints, WRIST, j) / 4 / size
  const curl = clamp((1.72 - far) / 0.6)
  read(joints, FINGER_BASES[1] + 1, knuckles)
  read(joints, FINGER_BASES[1], tip)
  knuckles.x = (knuckles.x + tip.x) / 2
  knuckles.y = (knuckles.y + tip.y) / 2
  knuckles.z = (knuckles.z + tip.z) / 2
  read(joints, THUMB_TIP, out)
  const thumb = toLamp(out, lamp)
  read(joints, INDEX_TIP, tip)
  // Only the glass is thick enough to reach round, with the thumb on one side and the finger on the other.
  const apart = (out.x - lamp.x) * (tip.x - lamp.x) + (out.z - lamp.z) * (tip.z - lamp.z) < 0
  const round = apart && knuckles.y < lamp.y - 0.12 && Math.max(thumb, toLamp(tip, lamp)) < GRAB.radius + 0.032 && toLamp(knuckles, lamp) < GRAB.radius + 0.055 ? 1 : 0
  out.x = knuckles.x * 0.4 + (out.x + tip.x) * 0.3
  out.y = knuckles.y * 0.4 + (out.y + tip.y) * 0.3
  out.z = knuckles.z * 0.4 + (out.z + tip.z) * 0.3
  out.tight = Math.max(pinch, curl, round)
  out.round = round > Math.max(pinch, curl)
  gripOf(joints, side, out.palm, out.axis)
  out.seen = true
}

/** Which hand has the lamp. The place its handle is carried to is `target`. */
export class Grab {
  side: 0 | 1 | null = null
  readonly target: Place = { x: 0, y: 0, z: 0 }
  why: 'opened' | 'lost' | 'other hand' | null = null
  /** 0: the handle lies across the palm. 1: the fist stands upright, so it closes round the chain just above the handle. */
  chain = 0
  /** How far above the handle the hand is (m). */
  high = 0
  /** Which way the handle is turned by the hand (radians round the vertical). */
  twist = 0
  /** What is left of the way from where the lamp was to the palm. */
  private readonly rest: Place = { x: 0, y: 0, z: 0 }
  /** Since this hand let the lamp go: it has not been away, and for how long it has been open. */
  private readonly near: [boolean, boolean] = [false, false]
  private readonly openFor: [number, number] = [0, 0]
  /** The most open that each hand was in the last moments. */
  private readonly low: [number, number] = [1, 1]
  /** A fist: it came to the lamp, not the lamp to it; and how long it has been there. */
  private readonly came: [boolean, boolean] = [false, false]
  private readonly stay: [number, number] = [0, 0]
  private readonly gap: [number, number] = [9, 9]
  private readonly was: [number, number] = [9, 9]
  private readonly before: [Place, Place] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]
  private readonly lampBefore: Place = { x: 0, y: 0, z: 0 }
  private lampSpeed = 0
  /** Of the hand that has the lamp (m/s), and what it was when its fingers began to open: a throw keeps it. */
  readonly thrown: Place = { x: 0, y: 0, z: 0 }
  private readonly pace: Place = { x: 0, y: 0, z: 0 }
  private quick = 0
  private upright = false
  private unseen = 0
  private open = 0

  /** Returns true while the lamp is held. */
  update(dt: number, hands: readonly [Hand, Hand], lamp: Place): boolean {
    const { lampBefore } = this
    const moved = Math.hypot(lamp.x - lampBefore.x, lamp.y - lampBefore.y, lamp.z - lampBefore.z) / Math.max(dt, 1e-3)
    this.lampSpeed += (Math.min(moved, 4) - this.lampSpeed) * ease(18, dt)
    for (const side of [0, 1] as const) {
      const hand = hands[side]
      if (side === this.side) continue
      if (!hand.seen) {
        this.stay[side] = 0
        // A hand is often not seen in the very moment in which it closes: a short gap is bridged.
        this.gap[side] += dt
        if (this.gap[side] > 0.5) { this.low[side] = 1; this.was[side] = 9 }
        continue
      }
      this.gap[side] = 0
      if (hand.cups) { this.low[side] = 1; this.stay[side] = 0; continue }
      this.free(dt, side, hand, lamp)
    }
    Object.assign(lampBefore, { x: lamp.x, y: lamp.y, z: lamp.z })
    if (this.side === null) return false
    const hand = hands[this.side]
    if (!hand.seen) {
      // Hands get lost, most of all when one looks away from them. What they hold stays where it was.
      this.unseen += dt
      if (this.unseen > LAMP.lost) this.drop('lost')
      return this.side !== null
    }
    this.follow(dt, hand)
    this.open = hand.tight < GRAB.opens ? this.open + dt : 0
    if (this.open > (this.quick > GRAB.quick ? GRAB.throws : GRAB.sure)) { this.drop('opened'); return false }
    const { target, rest } = this
    this.lay(dt, hand)
    const y = hand.palm.y - GRAB.above * this.chain
    if (this.unseen > 0) {
      // Found again, perhaps elsewhere: the lamp goes there, it does not jump.
      rest.x = target.x - hand.palm.x
      rest.y = target.y - y
      rest.z = target.z - hand.palm.z
      this.unseen = 0
    }
    const left = Math.hypot(rest.x, rest.y, rest.z)
    const k = left > 1e-5 ? 1 - Math.min(ease(11, dt), GRAB.settles * dt / left) : 0
    rest.x *= k
    rest.y *= k
    rest.z *= k
    target.x = hand.palm.x + rest.x
    target.y = y + rest.y
    target.z = hand.palm.z + rest.z
    this.high = clamp(hand.palm.y - target.y, 0, GRAB.chain)
    return true
  }

  /** A hand that does not have the lamp: does it take it now? */
  private free(dt: number, side: 0 | 1, hand: Hand, lamp: Place): void {
    const near = Math.min(toAny(hand, lamp), toAny(hand.palm, lamp))
    const before = this.before[side]
    // Who came to whom? Only the hand's own way counts, not the lamp's.
    if (near <= GRAB.reach && this.was[side] > GRAB.reach) {
      // Found again beside the lamp: it is believed to have come.
      const own = this.was[side] === 9 ? 1 : Math.hypot(hand.palm.x - before.x, hand.palm.y - before.y, hand.palm.z - before.z)
      this.came[side] = own > Math.hypot(lamp.x - this.lampBefore.x, lamp.y - this.lampBefore.y, lamp.z - this.lampBefore.z)
    }
    this.was[side] = near
    Object.assign(before, { x: hand.palm.x, y: hand.palm.y, z: hand.palm.z })
    this.openFor[side] = hand.tight < GRAB.open ? this.openFor[side] + dt : hand.tight < GRAB.closes ? 0 : this.openFor[side]
    if (near > GRAB.away) this.near[side] = false
    const tight = hand.round ? 0 : hand.tight
    // Opened anew for long enough: what comes now is meant.
    if (this.near[side] && this.openFor[side] > GRAB.anew) this.near[side] = false
    this.low[side] = Math.min(tight, this.low[side] + GRAB.forgets * dt)
    if (hand.tight <= GRAB.closes || near > GRAB.reach) { this.stay[side] = 0; return }
    if (this.near[side]) return
    if (tight > GRAB.closes && tight > this.low[side] + GRAB.closing) { this.take(side, hand, lamp); return }
    // A fist that was brought here, or fingers round the glass: only where the lamp hangs still, and only if they stay.
    const held = this.side !== null
    this.stay[side] = (this.came[side] || hand.round) && (held || this.lampSpeed < GRAB.still) ? this.stay[side] + dt : 0
    if (this.stay[side] > (held ? GRAB.staysToTake : GRAB.stays)) this.take(side, hand, lamp)
  }

  /** How the hand moves that has it. */
  private follow(dt: number, { palm, tight }: Hand): void {
    const { pace, thrown } = this
    const before = this.before[this.side as 0 | 1]
    const k = ease(28, dt)
    for (const a of ['x', 'y', 'z'] as const) {
      // Found again somewhere else: that is not speed.
      const v = this.unseen > 0 ? 0 : clamp((palm[a] - before[a]) / Math.max(dt, 1e-3), -4, 4)
      pace[a] += (v - pace[a]) * k
      before[a] = palm[a]
    }
    // While the fingers open the hand is already braked: the speed from before counts, and fades slowly.
    const now = Math.hypot(pace.x, pace.y, pace.z)
    this.quick *= Math.exp(-dt * (tight < GRAB.closes ? 1.5 : 7))
    if (now >= this.quick) { this.quick = now; Object.assign(thrown, pace) }
  }

  /** How the handle lies in the hand. Handle or chain: that was decided when it was taken. */
  private lay(dt: number, { axis }: Hand): void {
    const steep = Math.abs(axis.y)
    this.chain += ((this.upright ? 1 : 0) - this.chain) * ease(10, dt)
    if (steep > 0.9) return
    // The handle looks the same from both sides, so it never turns by more than a quarter.
    let by = Math.atan2(-axis.z, axis.x) - this.twist
    by -= Math.round(by / Math.PI) * Math.PI
    this.twist += by * ease(9, dt)
  }

  private take(side: 0 | 1, hand: Hand, lamp: Place): void {
    if (this.side !== null) {
      this.why = 'other hand'
      this.freed(this.side)
    }
    this.side = side
    this.unseen = this.open = this.quick = 0
    Object.assign(this.pace, { x: 0, y: 0, z: 0 })
    Object.assign(this.before[side], { x: hand.palm.x, y: hand.palm.y, z: hand.palm.z })
    // The chain only for a hand that is clearly above the handle.
    this.upright = Math.min(hand.palm.y, Math.max(hand.y, hand.palm.y - 0.04)) - lamp.y > GRAB.handle
    this.chain = this.upright ? 1 : 0
    const y = hand.palm.y - GRAB.above * this.chain
    this.rest.x = lamp.x - hand.palm.x
    this.rest.y = lamp.y - y
    this.rest.z = lamp.z - hand.palm.z
    Object.assign(this.target, { x: lamp.x, y: lamp.y, z: lamp.z })
  }

  private drop(why: 'opened' | 'lost'): void {
    if (this.side !== null) {
      this.freed(this.side)
      // It never let go, it was only not seen: found closed at the lamp, it has it again.
      if (why === 'lost') { this.near[this.side] = false; this.came[this.side] = true; this.was[this.side] = 0 }
      if (why === 'lost' || this.quick < 0.25) Object.assign(this.thrown, { x: 0, y: 0, z: 0 })
    }
    this.side = null
    this.why = why
    this.unseen = 0
  }

  /** From now on the lamp is free for this hand: see GRAB.away. */
  private freed(side: 0 | 1): void {
    this.near[side] = true
    this.openFor[side] = 0
    this.low[side] = 1
    this.stay[side] = 0
    this.came[side] = false
    this.was[side] = 0
  }

  /** How much the fist holds the chain and not the handle, also while the lamp still comes up to it. */
  get onChain(): number { return Math.max(this.chain, smoothstep(0.03, 0.07, this.high)) }
}
