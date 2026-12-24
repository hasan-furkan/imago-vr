import type { Matrix4, Vector3 } from 'three'
import { clamp, smoothstep } from '../core/noise'

/** What of her decides where a wing is. */
export interface Winged {
  open: readonly [number, number]
  lag: readonly [number, number]
  carriage: { beat: readonly [number, number]; drag: readonly [number, number]; raise: number }
}
const half = (h: number): number => {
  const e = h >> 10 & 31
  const f = h & 1023
  return (h & 32768 ? -1 : 1) * (e === 0 ? f / 1024 * 2 ** -14 : (1 + f / 1024) * 2 ** (e - 15))
}

/** Where a place on a wing is: the shader that bends them (view/mothShaders.ts, `wing`) once more in numbers. */
export class WingAt {
  private readonly poses: Float32Array
  constructor(poses: ArrayLike<number>) { this.poses = Float32Array.from(poses, half) }

  private read(u: number, v: number, p: number, k: number): number {
    const x = u * 63
    const y = v * 31
    const z = clamp(p) * 16
    let sum = 0
    for (let c = 0; c < 8; c++) {
      const w = (c & 1 ? x % 1 : 1 - x % 1) * (c & 2 ? y % 1 : 1 - y % 1) * (c & 4 ? z % 1 : 1 - z % 1)
      if (w > 0) sum += w * (this.poses[(Math.min(16, Math.floor(z) + (c >> 2)) * 64 * 64 + (Math.floor(y) + (c >> 1 & 1)) * 64 + Math.min(63, Math.floor(x) + (c & 1))) * 4 + k] as number)
    }
    return sum
  }

  /** `u` from the shoulder outwards, `v` across; `side` 1 her right wing, -1 her left. In the frame she was modelled in. */
  place(her: Winged, u: number, v: number, hind: 0 | 1, side: 1 | -1, to: Vector3): Vector3 {
    const i = side > 0 ? 0 : 1
    const { beat, drag, raise } = her.carriage
    const p = her.open[i] - her.lag[i] * u * u * 1.6 - 0.012 * hind
    const row = (v * 31 + hind * 32) / 31
    const oy = 1.79 - 0.06 * hind
    to.set(this.read(u, row, p, 0) - 0.1, this.read(u, row, p, 1) - oy, this.read(u, row, p, 2) + 0.07)
    const r = to.length()
    const firm = 0.3 + 0.7 * smoothstep(0, 0.34, r)
    const a = beat[i] * firm - drag[i] * smoothstep(0.15, 1.9, r) * (1 + 0.35 * v)
    const b = raise * firm
    const x = to.x * Math.cos(a) - to.z * Math.sin(a)
    const z = to.x * Math.sin(a) + to.z * Math.cos(a)
    return to.set((x + 0.1) * side, to.y * Math.cos(b) - z * Math.sin(b) + oy, to.y * Math.sin(b) + z * Math.cos(b) - 0.07)
  }

  /** From a place in the house to the wings of one side (m): a coarse look first, then a closer one. */
  distance(her: Winged, body: Matrix4, side: 1 | -1, p: Vector3, scratch: Vector3): number {
    let least = 9
    for (const hind of [0, 1] as const) {
      let best = 9
      let bu = 0
      let bv = 0
      const look = (u: number, v: number): void => {
        const d = this.place(her, u, v, hind, side, scratch).applyMatrix4(body).distanceTo(p)
        if (d < best) { best = d; bu = u; bv = v }
      }
      for (let u = 0.12; u < 1; u += 0.176) for (const v of [0.08, 0.5, 0.92]) look(u, v)
      if (best < 0.45) for (let step = 0.12; step > 0.01; step /= 2) {
        const [u, v] = [bu, bv]
        for (const du of [-step, 0, step]) for (const dv of [-2 * step, 0, 2 * step]) if (du || dv) look(clamp(u + du), clamp(v + dv))
      }
      least = Math.min(least, best)
    }
    return least
  }
}
