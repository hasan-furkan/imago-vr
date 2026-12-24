import { clamp, ease, smoothstep, wander } from '../core/noise'

export const FLAME = {
  /** A full blow puts it out after so long (s). */
  blown: 0.5,
  /** A blow below this only bends it. */
  weak: 0.3,
  /** Before its time a blow takes so much of what it needs: next to nothing is left, and it comes back. */
  spared: 0.93,
  /** After a blow that was too short it stands up again in so long (s). */
  recovers: 0.9,
  /** So closed a hand takes its air, and so long it lives then (s). */
  closed: 0.45, smothered: 1,
  /** With a full draught it lives for so long (s). */
  draught: 7,
  /** The thread of smoke (s). */
  smokes: 9,
} as const

export type Ending = 'blown' | 'smothered' | 'draught'

/** The flame of the lamp: numbers only. Once out it stays out. */
export class Flame {
  /** 1 burning, 0 out. How high it stands and how much light it gives. */
  alive = 1
  /** 0 upright, 1 lying flat away from the breath. */
  lie = 0
  /** -1..1, quick: how it throws itself about. */
  flutter = 0
  /** After the end: the thread of smoke, rising to 1 and thinning to 0. */
  smoke = 0
  /** What is left glowing on the wick. */
  ember = 0
  ended: Ending | null = null
  /** Since it went out (s). */
  since = 0
  /** The way the air goes that bends it, in the house (length 1). */
  readonly way = { x: 0, z: -1 }
  private time = 0
  private wind = 0
  private air = 1
  private wax = 1

  /** `gust`: a beat of her wings, which nearly puts it out and never does. `shy`: how much it leans away from a face. `may`: a breath may put it out now. */
  update(dt: number, blow: number, cupped: number, draught: number, gust = 0, shy = 0, may = true): void {
    this.time += dt
    if (this.ended) { this.after(dt); return }
    const b = clamp(blow), hand = clamp(cupped), pull = clamp(draught)
    // Half a second of a real blow; a softer one takes longer; a breath that is too weak never does it.
    if (b > FLAME.weak) this.wind += dt / FLAME.blown * smoothstep(FLAME.weak - 0.12, 0.85, b)
    else this.wind -= dt / FLAME.recovers
    if (hand > FLAME.closed) this.air -= dt / FLAME.smothered * smoothstep(FLAME.closed - 0.2, 0.9, hand)
    else this.air += dt / 0.8
    // The draught comes in pulls, and between them the flame tries once more.
    if (pull > 0.02) this.wax -= dt / FLAME.draught * pull * (1 + 0.8 * wander(this.time * 0.9, 61))
    else this.wax += dt / 3
    this.wind = clamp(this.wind, 0, may ? 1 : FLAME.spared)
    this.air = clamp(this.air)
    this.wax = clamp(this.wax)
    const lie = clamp(Math.max(b * 0.95, gust * 0.85, shy, pull * (0.22 + 0.16 * wander(this.time * 1.7, 62))))
    this.lie += (lie - this.lie) * ease(lie > this.lie ? 16 : 6, dt)
    const unrest = clamp(b * 0.9 + 0.35 * pull + 0.5 * (1 - this.wax) + 0.3 * (1 - this.air) + 0.7 * gust + 0.4 * shy)
    this.flutter = unrest * clamp(wander(this.time * 13, 63) * 1.4, -1, 1)
    // It shrinks slowly at first and goes at the end.
    const left = (x: number): number => 1 - (1 - x) ** 2.2
    const height = left(1 - this.wind) * left(this.air) * (0.16 + 0.84 * this.wax) * (1 - 0.8 * gust) * (1 + 0.10 * this.flutter * unrest)
    this.alive += (clamp(height, 0.02, 1) - this.alive) * ease(22, dt)
    if (this.wind >= 1) this.end('blown')
    else if (this.air <= 0) this.end('smothered')
    else if (this.wax <= 0) this.end('draught')
  }

  /** Air from there bends it away from there. */
  from(dt: number, x: number, z: number): void {
    const l = Math.hypot(x, z) || 1
    const { way } = this
    const k = ease(this.lie < 0.05 ? 60 : 10, dt)
    way.x += (x / l - way.x) * k
    way.z += (z / l - way.z) * k
    const n = Math.hypot(way.x, way.z)
    if (n > 0.05) { way.x /= n; way.z /= n } else { way.x = x / l; way.z = z / l }
  }

  private end(how: Ending): void {
    this.ended = how
    this.since = 0
    this.alive = 0
    this.flutter = 0
    this.ember = how === 'smothered' ? 0.5 : 1
  }

  private after(dt: number): void {
    this.since += dt
    this.lie *= 1 - ease(3, dt)
    this.ember *= 1 - ease(this.ended === 'smothered' ? 1.6 : 1.1, dt)
    if (this.ember < 0.004) this.ember = 0
    const t = this.since
    this.smoke = smoothstep(0.1, 0.9, t) * (1 - smoothstep(FLAME.smokes * 0.35, FLAME.smokes, t))
  }
}
