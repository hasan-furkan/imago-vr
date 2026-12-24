import type { Hand } from '../core/grab'
import { clamp, ease, smoothstep, wander } from '../core/noise'

/**
 * The iron wheel and the roof it opens. Numbers only: hands in, angles out. Places are in the frame of the house.
 * A ratchet drives the roof, so both directions open it and nothing ever closes it again.
 */
export const WHEEL = {
  x: -0.355, y: 1.42, z: 2.06,
  /** Turned towards the visitor's chest, and tilted a little up to the eyes (radians). */
  yaw: 1.05, tilt: 0.18,
  radius: 0.135,
  /** From a hand to the rim, or to anything inside it (m). A fist beside the rim is enough. */
  reach: 0.13,
  /** A hand that turns it may leave the circle by so much: nobody feels the rim. */
  leaves: 0.27,
  /** A hand that lies loosely round the iron holds it, too: only a clearly open one does not. */
  closes: 0.3, opens: 0.16, sure: 0.25, stays: 0.12,
  /** So near to its middle (m) a hand has to do with the wheel, and is not held out to her; one in which her foot lies already, only nearer. */
  beside: 0.25, touched: 0.19,
  /** A hand that is not seen still turns it for so long (s). */
  lost: 0.5,
  /** From closed to open (radians): one and a half turns. */
  whole: 3 * Math.PI,
  teeth: 20,
} as const
const TOOTH = 2 * Math.PI / WHEEL.teeth
/** So far it must be turned back before the other direction counts: more than it slips back by itself. */
const BACKLASH = TOOTH * 1.15
/** When it calls: so long (s), and so far to each side (radians): a hand's breadth along the rim. */
const CALL = { lasts: 2.6, far: 0.27, beats: 1.15 } as const
/** The roof is heavy: at most this much of the whole in a second. */
const FASTEST = 0.21
/** Before its time rust holds it: it gives a little (radians at a full pull) and springs back. */
const RUST = { stiff: 75 } as const
/** Open, it can be turned back so far (radians), and the roof comes down by so much of the whole. */
const BACK = { far: 0.95, closes: 0.075 } as const

interface Vector { x: number; y: number; z: number }
const normal: Vector = { x: Math.sin(WHEEL.yaw) * Math.cos(WHEEL.tilt), y: Math.sin(WHEEL.tilt), z: Math.cos(WHEEL.yaw) * Math.cos(WHEEL.tilt) }
const right: Vector = { x: Math.cos(WHEEL.yaw), y: 0, z: -Math.sin(WHEEL.yaw) }
const above: Vector = { x: normal.y * right.z - normal.z * right.y, y: normal.z * right.x - normal.x * right.z, z: normal.x * right.y - normal.y * right.x }
/** The wheel's own directions in the house: to the right, up, and towards the visitor. */
export const AXES = { right, above, normal } as const

const dot = (a: Vector, x: number, y: number, z: number): number => a.x * x + a.y * y + a.z * z
const wrap = (a: number): number => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI

/** One hand and the wheel. */
class Grip {
  held = false
  /** Where the hand is round the wheel, and what it wants the wheel's angle to be. */
  around = 0
  wants = 0
  private speed = 0
  private unseen = 0
  private open = 0
  private stay = 0
  private fist = true

  /** Returns true in the picture in which the wheel is taken. */
  update(dt: number, hand: Hand | null | undefined, angle: number): boolean {
    if (!hand?.seen) {
      this.stay = 0
      if (!this.held) return false
      this.unseen += dt
      // It goes on for a moment as it was going.
      this.speed *= 1 - ease(3, dt)
      this.around += this.speed * dt
      this.wants += this.speed * dt
      if (this.unseen > WHEEL.lost) this.held = false
      return false
    }
    const x = hand.palm.x - WHEEL.x
    const y = hand.palm.y - WHEEL.y
    const z = hand.palm.z - WHEEL.z
    const u = dot(right, x, y, z)
    const v = dot(above, x, y, z)
    const w = dot(normal, x, y, z)
    const far = Math.hypot(u, v)
    // The hollow of the hand, or what thumb and finger do: whichever is nearer to the iron.
    const off = Math.min(Math.hypot(Math.max(0, far - WHEEL.radius), w), toWheel(hand))
    if (!this.held) {
      if (hand.tight < WHEEL.closes || off > WHEEL.reach) {
        this.fist = hand.tight >= WHEEL.closes
        this.stay = 0
        return false
      }
      this.stay += dt
      if (this.fist && this.stay < WHEEL.stays) return false
      this.held = true
      this.around = Math.atan2(v, u)
      this.wants = angle
      this.speed = this.unseen = this.open = 0
      return true
    }
    this.open = hand.tight < WHEEL.opens ? this.open + dt : 0
    if (this.open > WHEEL.sure || off > WHEEL.leaves) {
      this.held = false
      this.fist = true
      this.stay = 0
      return false
    }
    // Near the hub a small tremble would be a large angle.
    const by = clamp(wrap(Math.atan2(v, u) - this.around), -1.3, 1.3) * smoothstep(0.02, 0.09, far)
    this.around = wrap(this.around + by)
    this.wants += by
    if (dt > 0 && this.unseen === 0) this.speed += (clamp(by / dt, -6, 6) - this.speed) * ease(12, dt)
    this.unseen = 0
    return false
  }
}

/** Where a hand is shown that holds the rim: a point on it, and the direction of the iron there. */
export interface RimHold { x: number; y: number; z: number; alongX: number; alongY: number; alongZ: number }

/** From a hand to the rim, or to anything inside it (m). */
export function toWheel(p: Vector): number {
  const x = p.x - WHEEL.x
  const y = p.y - WHEEL.y
  const z = p.z - WHEEL.z
  return Math.hypot(Math.max(0, Math.hypot(dot(right, x, y, z), dot(above, x, y, z)) - WHEEL.radius), dot(normal, x, y, z))
}

/** Is a palm here at the wheel, and so not offered? A hand's length under it, where one holds it out to her, it is. */
export const atWheel = (p: Vector, touched = false): boolean => Math.hypot(p.x - WHEEL.x, p.y - WHEEL.y, p.z - WHEEL.z) < (touched ? WHEEL.touched : WHEEL.beside)

export class Roof {
  /** The wheel's angle as it is seen (radians). */
  turned = 0
  /** 0 closed, 1 open. */
  open = 0
  /** How much moonlight comes in, 0..1. Exactly 0 while the roof is closed. */
  moon = 0
  /** Of the iron, 0..1, for the sound. */
  creak = 0
  /** How thick the leaves fall at this moment, 0..1, for the sound. */
  leaves = 0
  /** How fast the roof moves, in parts of the whole per second. */
  speed = 0
  /** When it calls it strains to and fro against the ratchet: added to `turned` where the wheel is shown (radians). */
  sway = 0
  /** Once in every call a gleam goes round the wet rim: 0..1 its way, -1 none. */
  gleam = -1
  /** How often it has called. */
  calls = 0
  private calling = Infinity
  private swing = 0
  /** How the wheel trembles when it creaks by itself, 0..1. */
  jolt = 0
  private readonly grips = [new Grip(), new Grip()] as const
  private spin = 0
  /** How far the wheel has driven the roof (radians). */
  private driven = 0
  private way: 1 | -1 = 1
  private furthest = 0
  private given = 0
  private tooth = 0
  private click = 0
  private time = 0
  private rusted = false
  /** How long hands have worked at it (s); forgotten slowly when they are gone. */
  worked = 0
  private whole = false
  /** Turned back when it was open: 0..1 of what it allows. */
  back = 0

  /** The hand is on the wheel: 0 left, 1 right. */
  holds(side: 0 | 1): boolean { return this.grips[side].held }
  get held(): boolean { return this.grips[0].held || this.grips[1].held }
  /** Where the fist of this side is shown on the rim, or null. */
  rim(side: 0 | 1, to: RimHold): RimHold | null {
    const grip = this.grips[side]
    if (!grip.held) return null
    // The iron does not run through a fist: the hand is shown where the wheel is, even when the real one is ahead.
    const a = grip.around + (this.turned - grip.wants) + this.sway
    const [c, s] = [Math.cos(a), Math.sin(a)]
    to.x = WHEEL.x + (right.x * c + above.x * s) * WHEEL.radius
    to.y = WHEEL.y + (right.y * c + above.y * s) * WHEEL.radius
    to.z = WHEEL.z + (right.z * c + above.z * s) * WHEEL.radius
    to.alongX = above.x * c - right.x * s
    to.alongY = above.y * c - right.y * s
    to.alongZ = above.z * c - right.z * s
    return to
  }

  /**
   * It creaks and gives way by itself: `amount` is the part of the whole opening that it lets go, 0..1.
   * With 0 it only calls, to be found: it swings to and fro, creaks and gleams, and the roof stays as it is.
   */
  nudge(amount: number): void {
    this.jolt = 1
    if (amount <= 0 && !this.held && this.calling > CALL.lasts) {
      this.calling = 0
      this.calls++
    }
    this.given = Math.min(WHEEL.whole, this.given + Math.max(0, amount) * WHEEL.whole)
  }

  /** `hands`: left and right; a hand that carries something else is left out as null. `turns`: before that rust holds it. */
  update(dt: number, hands: readonly (Hand | null)[], turns = true): void {
    if (dt <= 0) return
    this.time += dt
    this.rusted = !turns && this.driven === 0
    for (const side of [0, 1] as const) if (this.grips[side].update(dt, hands[side], this.turned)) this.click = Math.max(this.click, 0.35)
    this.wheel(dt)
    const pulls = this.grips.some(g => g.held && Math.abs(g.wants - this.turned) > 0.04)
    this.worked = pulls || (this.held && Math.abs(this.spin) > 0.15) ? this.worked + dt : Math.max(0, this.worked - dt * 0.35)
    this.call(dt)
    this.lift(dt)
    this.sing(dt)
  }

  private wheel(dt: number): void {
    const steps = Math.max(1, Math.ceil(dt * 240))
    const h = dt / steps
    const { grips } = this
    const done = this.driven >= WHEEL.whole
    // Old iron: it does not turn evenly.
    const rough = 1 + 0.55 * wander(this.turned * 3.1, 61) + 0.25 * wander(this.turned * 11, 62)
    for (let i = 0; i < steps; i++) {
      let force = 0
      let hold = false
      for (const grip of grips) {
        if (!grip.held) continue
        hold = true
        // A hand that is much faster than the wheel slides along the rim.
        grip.wants = this.turned + clamp(grip.wants - this.turned, -0.55, 0.55)
        force += clamp((grip.wants - this.turned) * 95, -30, 30)
      }
      if (!hold && this.given > 0 && !done) force = this.way * 13 * (0.75 + 0.5 * rough * smoothstep(-0.4, 0.5, wander(this.time * 1.7, 63)))
      else if (this.rusted && !hold) force = clamp(-this.turned * 60, -9, 9)
      else if (done && !hold) force = clamp((this.furthest - this.turned) * 45, -7, 7)
      else if (!hold) {
        // Let go, it slips back until the ratchet catches.
        const caught = this.way * Math.floor(this.way * this.turned / TOOTH + 0.02) * TOOTH
        force = clamp((caught - this.turned) * 60, -6, 6)
        if (Math.abs(caught - this.turned) < 0.004) { this.spin *= 1 - ease(30, h); force = 0 }
      }
      if (hold && this.rusted) force -= this.turned * RUST.stiff
      const past = (this.turned - this.furthest) * this.way
      if (done && past > 0) force -= (this.turned - this.furthest) * 160
      else if (done && past < -BACK.far) force -= (this.turned - this.furthest + this.way * BACK.far) * 160
      force -= this.spin * 7.5
      const drag = 1.6 * rough * h
      this.spin += force * h
      this.spin = Math.abs(this.spin) <= drag ? 0 : this.spin - Math.sign(this.spin) * drag
      const by = this.spin * h
      this.turned += by
      if (!hold) this.given = Math.max(0, this.given - Math.abs(by))
      const ahead = (this.turned - this.furthest) * this.way
      if (this.rusted) continue
      if (ahead > 0 && !done) {
        this.furthest = this.turned
        this.driven = Math.min(WHEEL.whole, this.driven + ahead)
      } else if (ahead < (this.driven === 0 ? -0.05 : -BACKLASH) && !done) {
        this.way = this.way === 1 ? -1 : 1
        this.furthest = this.turned
      }
    }
    if (done) this.given = 0
    this.back = done ? clamp((this.furthest - this.turned) * this.way / BACK.far) : 0
    const tooth = Math.floor(this.turned / TOOTH)
    if (tooth !== this.tooth) {
      this.tooth = tooth
      this.click = Math.max(this.click, clamp(Math.abs(this.spin) / 1.5) * 0.55)
      this.spin *= 0.9
    }
  }

  private call(dt: number): void {
    this.calling += dt
    const t = this.calling
    const before = this.sway
    // A hand that takes it ends the call.
    const goal = this.held || t >= CALL.lasts ? 0 : CALL.far * Math.sin(t * CALL.beats * 2 * Math.PI) * smoothstep(0, 0.25, t) * smoothstep(CALL.lasts, CALL.lasts * 0.45, t)
    this.sway = Math.abs(goal - this.sway) < 1e-4 ? goal : this.sway + (goal - this.sway) * ease(this.held ? 12 : 40, dt)
    this.swing = Math.abs(this.sway - before) / dt
    this.gleam = !this.held && t > 0.25 && t < 1.85 ? (t - 0.25) / 1.6 : -1
  }

  private lift(dt: number): void {
    // The last bit goes by its own weight.
    const goal = this.driven > WHEEL.whole * 0.96 ? 1 : this.driven / WHEEL.whole
    const want = Math.min(FASTEST, (goal - this.open) * 2.4 + (goal > this.open ? 0.004 : 0))
    this.speed += (want - this.speed) * ease(5, dt)
    const before = this.open
    this.whole ||= this.open === 1
    if (this.whole) {
      // Turned back, it comes down by a hand's breadth, and no further: she needs it open.
      const wants = 1 - BACK.closes * smoothstep(0.15, 1, this.back)
      this.speed = clamp((wants - this.open) * 3, -0.07, Math.max(0.07, this.speed))
      this.open = clamp(this.open + this.speed * dt)
      if (this.back <= 0.15 && this.open > 0.9995) { this.open = 1; this.speed = 0 }
    } else {
      this.open = clamp(Math.min(goal, this.open + Math.max(0, this.speed) * dt), before)
      if (this.open === goal) this.speed = 0
    }
    this.moon = smoothstep(0.015, 0.97, this.open)
    this.leaves = clamp(this.leaves + (this.open - before) * 2.6 - this.leaves * dt / 2.6)
  }

  private sing(dt: number): void {
    this.click *= 1 - ease(11, dt)
    this.jolt = Math.max(0, this.jolt - dt / 1.1)
    const turning = smoothstep(0.05, 2.2, Math.abs(this.spin) + this.swing) * (0.55 + 0.45 * wander(this.time * 5, 64))
    const own = this.jolt * smoothstep(-0.7, 0.4, wander(this.time * 7, 65)) * 0.8
    const roof = smoothstep(0, 0.16, Math.abs(this.speed)) * 0.35
    // Iron that is pulled at and does not come: it complains the more.
    let pull = 0
    for (const g of this.grips) if (g.held) pull = Math.max(pull, Math.abs(g.wants - this.turned))
    const rust = this.rusted ? smoothstep(0.03, 0.35, pull) * (0.45 + 0.4 * wander(this.time * 6, 66)) : 0
    const goal = clamp(Math.max(turning, own, roof, rust) + this.click)
    this.creak += (goal - this.creak) * ease(goal > this.creak ? 30 : 9, dt)
    if (this.creak < 0.001) this.creak = 0
  }
}
