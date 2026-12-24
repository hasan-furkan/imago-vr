import type { Stand } from './places'

export interface Knot extends Stand { t: number }
const KEYS = ['x', 'y', 'z', 'yaw'] as const
export type Moving = Record<'x' | 'y' | 'z' | 'yaw', number>

/** A smooth way through places at given times. It begins with the speed she has, so it can begin anywhere, also in the air. */
export class Flight {
  t = 0
  readonly at: Moving = { x: 0, y: 0, z: 0, yaw: 0 }
  readonly speed: Moving = { x: 0, y: 0, z: 0, yaw: 0 }
  private readonly slopes: Moving[]

  /** `last`: the speed at the end. */
  constructor(readonly knots: readonly Knot[], first: Moving, last: Moving) {
    this.slopes = knots.map((k, i) => {
      const a = knots[i - 1]
      const b = knots[i + 1]
      const slope: Moving = { x: 0, y: 0, z: 0, yaw: 0 }
      for (const key of KEYS) {
        if (!a) slope[key] = first[key]
        else if (!b) slope[key] = last[key]
        else {
          const before = (k[key] - a[key]) / (k.t - a.t)
          const after = (b[key] - k[key]) / (b.t - k.t)
          slope[key] = (before * (b.t - k.t) + after * (k.t - a.t)) / (b.t - a.t)
        }
      }
      return slope
    })
    this.advance(0)
  }

  get length(): number { return (this.knots[this.knots.length - 1] as Knot).t }
  get done(): boolean { return this.t >= this.length }

  /** After the end she goes on as she was going, faster and faster: far away this is only how she grows small. */
  advance(dt: number): void {
    this.t += dt
    const { knots, slopes, at, speed } = this
    const past = Math.max(0, this.t - this.length)
    const over = past + past * past * 0.9
    const t = Math.min(this.t, this.length)
    let i = 0
    while (i < knots.length - 2 && t > (knots[i + 1] as Knot).t) i++
    const a = knots[i] as Knot
    const b = knots[i + 1] as Knot
    const h = b.t - a.t
    const u = (t - a.t) / h
    for (const key of KEYS) {
      const m = (slopes[i] as Moving)[key] * h
      const n = (slopes[i + 1] as Moving)[key] * h
      const d = b[key] - a[key]
      at[key] = a[key] + u * (m + u * (3 * d - 2 * m - n + u * (m + n - 2 * d)))
      speed[key] = (m + u * (2 * (3 * d - 2 * m - n) + 3 * u * (m + n - 2 * d))) / h
      at[key] += speed[key] * over
    }
  }
}
