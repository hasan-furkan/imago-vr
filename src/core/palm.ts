import type { Hand, Place } from './grab'
import { palmOf as skinOf } from '../moth/palm'
import type { HandSide } from './joints'
import { clamp, ease, smoothstep } from './noise'

/** A palm that is held out: its middle, where it faces, and how much it is open and calm (0..1). */
export interface Palm extends Place { open: number; nx: number; ny: number; nz: number; side: HandSide }

/** The skin in the middle of the palm, and the way it faces, as she measures it. `open` stays what `Palms` made of it. */
export function palmOf(joints: ArrayLike<number>, side: HandSide, out: Palm): Palm {
  const { open } = out
  skinOf(joints, side, out)
  out.open = open
  return out
}
export const newPalm = (side: HandSide): Palm => ({ x: 0, y: 0, z: 0, open: 0, nx: 0, ny: 1, nz: 0, side })

export const PALM = {
  /** A hand that is not seen keeps its palm for so long (s). */
  lost: 0.5,
  /** Faster than this it is waved about, not held out (m/s). */
  calm: 0.22, waved: 0.6,
} as const

/** Which open palm is held out to her; if none is, the nearest hand with `open` near 0, which she may touch in the end. Fingers may be a little bent, as a relaxed hand is. */
export class Palms {
  readonly both: readonly [Palm, Palm] = [newPalm(0), newPalm(1)]
  private readonly before: [Place, Place] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]
  private readonly speed: [number, number] = [0, 0]
  private readonly missing: [number, number] = [9, 9]
  private chosen: HandSide | null = null

  /** `both` hold what was measured; `hands` tell whether it was, and how closed they are. `busy`: that hand has the lamp. `elsewhere`: it is at the wheel. */
  update(dt: number, hands: readonly [Hand, Hand], busy: HandSide | null, eye: Place, her: Place, elsewhere: readonly [boolean, boolean] = [false, false]): Palm | null {
    for (const side of [0, 1] as const) {
      const palm = this.both[side]
      const hand = hands[side]
      const old = this.before[side]
      if (!hand.seen) {
        this.missing[side] += dt
        if (this.missing[side] > PALM.lost) palm.open *= 1 - ease(9, dt)
        continue
      }
      const again = this.missing[side] > 0
      this.missing[side] = 0
      const moved = Math.hypot(palm.x - old.x, palm.y - old.y, palm.z - old.z) / Math.max(dt, 1e-3)
      old.x = palm.x
      old.y = palm.y
      old.z = palm.z
      // Found again somewhere else: that is not speed.
      if (!again) this.speed[side] += (Math.min(moved, 3) - this.speed[side]) * ease(9, dt)
      const dx = her.x - palm.x
      const dy = her.y - palm.y
      const dz = her.z - palm.z
      const towards = (palm.nx * dx + palm.ny * dy + palm.nz * dz) / (Math.hypot(dx, dy, dz) || 1)
      const faces = Math.max(smoothstep(0.25, 0.6, palm.ny), smoothstep(0.15, 0.42, towards))
      const out = smoothstep(0.16, 0.26, Math.hypot(palm.x - eye.x, palm.z - eye.z)) * smoothstep(-0.95, -0.8, palm.y - eye.y)
      const goal = busy === side || elsewhere[side] ? 0 : (1 - smoothstep(0.38, 0.6, hand.tight)) * (1 - smoothstep(PALM.calm, PALM.waved, this.speed[side])) * faces * out
      palm.open += (goal - palm.open) * ease(goal > palm.open ? 5 : 7, dt)
    }
    const [left, right] = this.both
    const far = (p: Palm): number => Math.hypot(p.x - her.x, p.y - her.y, p.z - her.z) - (this.chosen === p.side ? 0.12 : 0)
    // While the hand she knows is out of sight there is none: she waits for it by herself.
    if (this.chosen !== null && this.missing[this.chosen] > 0 && this.missing[this.chosen] <= PALM.lost) return null
    const free = [left, right].filter(p => busy !== p.side && !elsewhere[p.side] && this.missing[p.side] === 0).sort((a, b) => far(a) - far(b))
    const best = free.find(p => p.open > 0.08) ?? free[0] ?? null
    this.chosen = best?.side ?? null
    return best
  }
}

/** How much a hand closes the flame in, 0..1: the palm is near it and faces it. */
export function cupOf(palm: Palm, flame: Place): number {
  const dx = flame.x - palm.x
  const dy = flame.y - palm.y
  const dz = flame.z - palm.z
  const far = Math.hypot(dx, dy, dz)
  return (1 - smoothstep(0.11, 0.18, far)) * smoothstep(0, 0.35, (palm.nx * dx + palm.ny * dy + palm.nz * dz) / (far || 1))
}
/** The same for a controller, which has no palm. */
export const nearFlame = (p: Place, flame: Place): number => clamp(1 - smoothstep(0.09, 0.16, Math.hypot(p.x - flame.x, p.y - flame.y, p.z - flame.z)))
