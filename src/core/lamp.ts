import { clamp, ease } from './noise'

/**
 * A lamp on a chain that runs over a wheel in the roof to a counterweight: whoever takes the lamp can carry it
 * up, and the chain stays taut. Let go, it swings under the wheel and sinks slowly to where it hung.
 */
export const LAMP = {
  /** The wheel in the roof. */
  top: { x: 0.33, y: 6.2, z: 1.69 },
  /** Where the handle is when nobody has touched it. */
  rest: 1.35,
  /** From the handle down to the flame, and to the foot. */
  flame: 0.235, foot: 0.342,
  /** As far above `rest` as an arm holds it easily. */
  raised: 0.47,
  /** A hand that is not seen still holds for so long (s). */
  lost: 3.2,
} as const

const GRAVITY = 9.81
/** The fastest it leaves a hand (m/s): it swings out about 1.3 m. */
const THROW = 2

interface Room { x: number; z: number; r: number }
/** If the place is inside the room: the way out, else null. */
function outside(room: Room, x: number, z: number): { x: number; z: number } | null {
  const dx = x - room.x
  const dz = z - room.z
  const d = Math.hypot(dx, dz)
  if (d >= room.r) return null
  // Exactly in the middle: towards the visitor.
  return d < 1e-4 ? { x: 0, z: 1 } : { x: dx / d, z: dz / d }
}

export class HangingLamp {
  /** The handle. */
  x: number = LAMP.top.x
  y: number = LAMP.rest
  z: number = LAMP.top.z
  vx = 0
  vy = 0
  vz = 0
  held = false
  /** Of the hand, smoothed (m/s). */
  speed = 0
  /** How the lamp hangs from the handle: radians to the side and towards the visitor. */
  swingX = 0
  swingZ = 0
  /** How it is turned round the chain (radians). */
  twist = 0
  /** Where she stands: the lamp goes round her, carried or swinging. `r` is 0 while she is out of its way. */
  readonly clear = { x: 0, z: 0, r: 0 }
  /** The same for the iron wheel, and for the hand that turns it. */
  readonly iron = { x: 0, z: 0, r: 0 }
  /** The visitor's body: swinging, it goes past them, not through them. */
  readonly body = { x: 0, z: 0, r: 0 }
  private swingVX = 0
  private swingVZ = 0
  private px = 0
  private pz = 0
  private ax = 0
  private az = 0

  get lift(): number { return clamp((this.y - LAMP.rest) / LAMP.raised, -0.5, 1.4) }

  /** The hand is at (x, y, z). */
  carry(dt: number, x: number, y: number, z: number): void {
    if (dt <= 0) return
    // A measured hand trembles; the lamp has weight.
    const k = ease(42, dt)
    let nx = this.x + (x - this.x) * k
    const ny = this.y + (y - this.y) * k
    let nz = this.z + (z - this.z) * k
    // More than once: where the two meet, the way out of one can lead into the other. She comes last: she counts most.
    for (let i = 0; i < 12; i++) {
      const room = i % 2 ? this.clear : this.iron
      const out = outside(room, nx, nz)
      if (out) { nx = room.x + out.x * room.r; nz = room.z + out.z * room.r }
    }
    const e = ease(14, dt)
    const wasX = this.vx
    const wasZ = this.vz
    this.vx += ((nx - this.x) / dt - this.vx) * e
    this.vy += ((ny - this.y) / dt - this.vy) * e
    this.vz += ((nz - this.z) / dt - this.vz) * e
    this.ax = (this.vx - wasX) / dt
    this.az = (this.vz - wasZ) / dt
    this.x = nx
    this.y = ny
    this.z = nz
    this.held = true
    this.speed = Math.hypot(this.vx, this.vy, this.vz)
    this.dangle(dt)
  }

  /** The hand lets it go with this speed, which was the hand's own: thrown, it swings out. */
  throw(v: { x: number; y: number; z: number }): void {
    this.hang(1e-6)
    // Wide, but not through the glass of the house.
    const wide = Math.hypot(v.x, v.z)
    const k = wide > THROW ? THROW / wide : 1
    this.vx = v.x * k
    this.vz = v.z * k
    this.vy = clamp(v.y, -1.2, 1.2)
  }

  /** Nobody holds it. */
  hang(dt: number): void {
    if (dt <= 0) return
    if (this.held) {
      this.held = false
      this.px = this.x - LAMP.top.x
      this.pz = this.z - LAMP.top.z
    }
    const steps = Math.max(1, Math.ceil(dt * 240))
    const h = dt / steps
    for (let i = 0; i < steps; i++) {
      const pull = GRAVITY / Math.max(1, LAMP.top.y - this.y)
      const ax = -pull * this.px - 0.42 * this.vx
      const az = -pull * this.pz - 0.42 * this.vz
      this.vx += ax * h
      this.vz += az * h
      this.px += this.vx * h
      this.pz += this.vz * h
      this.ax = ax
      this.az = az
      for (const room of [this.body, this.iron, this.clear]) {
        const out = outside(room, LAMP.top.x + this.px, LAMP.top.z + this.pz)
        if (!out) continue
        // It slides along her, it does not bounce.
        this.px = room.x + out.x * room.r - LAMP.top.x
        this.pz = room.z + out.z * room.r - LAMP.top.z
        const inward = Math.min(0, this.vx * out.x + this.vz * out.z)
        this.vx -= inward * out.x
        this.vz -= inward * out.z
      }
      // The counterweight almost holds it: it sinks like something heavy on a wheel that turns with difficulty.
      this.vy += ((LAMP.rest - this.y) * 0.9 - this.vy * 2.1) * h
      this.y += this.vy * h
    }
    this.x = LAMP.top.x + this.px
    this.z = LAMP.top.z + this.pz
    this.speed = Math.hypot(this.vx, this.vy, this.vz)
    this.dangle(dt)
  }

  /** The chain slips in its wheel: the lamp dips a little and swings towards `to`. */
  tug(to: { x: number; z: number }): void {
    if (this.held) return
    const dx = to.x - this.x
    const dz = to.z - this.z
    const d = Math.hypot(dx, dz) || 1
    this.nudge(dx / d * 0.22, dz / d * 0.22)
    this.vy -= 0.16
  }

  /** Something bumps into it. */
  nudge(vx: number, vz: number): void {
    this.vx = clamp(this.vx + vx, -1.2, 1.2)
    this.vz = clamp(this.vz + vz, -1.2, 1.2)
  }

  /** The body of the lamp swings under its own handle. */
  private dangle(dt: number): void {
    const steps = Math.max(1, Math.ceil(dt * 240))
    const h = dt / steps
    const ax = clamp(this.ax, -25, 25)
    const az = clamp(this.az, -25, 25)
    for (let i = 0; i < steps; i++) {
      this.swingVX += (-GRAVITY / 0.25 * Math.sin(this.swingX) - ax / 0.25 * 0.5 - 1.9 * this.swingVX) * h
      this.swingVZ += (-GRAVITY / 0.25 * Math.sin(this.swingZ) - az / 0.25 * 0.5 - 1.9 * this.swingVZ) * h
      this.swingX = clamp(this.swingX + this.swingVX * h, -0.9, 0.9)
      this.swingZ = clamp(this.swingZ + this.swingVZ * h, -0.9, 0.9)
    }
  }
}
