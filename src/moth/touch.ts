import { clamp, ease, smoothstep } from '../core/noise'
import { Limb } from './limb'
import { put, type Place } from './places'

/** The skin in the middle of a palm. `open`: 1 flat and offered, 0 a fist or turned away. */
export interface Palm extends Place {
  open: number
  /** Out of the palm (length 1). Without it the palm is taken to lie flat. */
  nx?: number; ny?: number; nz?: number
  /** 0 the visitor's left hand, 1 the right. */
  side?: 0 | 1
}
export type Phase = 'waiting' | 'looking' | 'hesitating' | 'reaching' | 'resting' | 'drawing-back'

export const TOUCH = {
  /** A palm that is open and slower than this (m/s) for so long (s) is an offer. */
  calm: 0.28, calmFor: 0.5,
  open: 0.5,
  /** One that is turned up as clearly as this (its normal's height) asks for the foot: then she looks and hesitates only so long (s). */
  up: 0.5, soon: { calmFor: 0.2, looks: 0.25, hesitates: 0.4 },
  /** Faster than this it is pulled away. */
  flees: 0.85,
  /** So long an unseen hand is still believed to be where it was (s). */
  lost: 0.5,
  /** From the hip to the claws of a leg that is almost straight (m). */
  leg: 0.475,
  /** So far her body can come over her standing feet, and so far it can crouch (m). */
  comes: 0.31, crouches: 0.14,
  /** After she drew back (s). */
  waits: 2,
  /** Nothing happened for so long: she does it by herself (s). */
  patience: 20,
} as const

export interface World {
  palm: Palm | null
  lamp: Place
  /** Where the hip of the left or right foreleg would be with the body straight over the feet, where it is now, and where its foot stands. */
  hip: (side: 0 | 1) => Place
  now: (side: 0 | 1) => Place
  home: (side: 0 | 1) => Place
}

/** One foot laid on a palm: numbers only. */
export class Touch {
  phase: Phase = 'waiting'
  /** How long the foot has lain there (s). */
  resting = 0
  side: 0 | 1 = 1
  /** Where the claws are. */
  readonly foot: Place = { x: 0, y: 0, z: 0 }
  /** What she wants to touch: it follows the hand, without its tremble. */
  readonly aim: Place = { x: 0, y: 0, z: 0 }
  /** Out of what she touches; it turns with the hand. */
  readonly normal: Place = { x: 0, y: 1, z: 0 }
  /** 0 the foot stands, 1 it lies on what she touches. */
  get share(): number { return this.way.value }
  /** Since anything came of it (s). */
  idle = 0
  /** Short, after a hand that fled: 1 falling to 0. */
  flinch = 0
  /** She began by herself: nobody has to hold the hand open. */
  private own = false
  /** What the leg lacks to the place it should be at (m), and for how long it has while it rested (s). */
  private short = 0
  private tooFar = 0
  /** The palm is turned up, so she comes at once; and it is held where she cannot reach it: she stretches towards it. */
  soon = false
  asks = false
  /** Why she drew back the last time, for the log. */
  why: 'fled' | 'closed' | 'far' | 'lost' | 'story' | '' = ''
  /** She is after the lamp, not a hand. */
  lamp = false

  private readonly way = new Limb(0, 3, 1)
  private readonly seen: Place = { x: 0, y: 0, z: 0 }
  private known = false
  private missing = Infinity
  private speed = 0
  private open = 0
  private up = 1
  private offered = false
  /** From her hip to the hand (m), and how fast that grows (m/s). */
  private away = 0
  private leaves = 0
  private calmFor = 0
  /** How long this phase has lasted (s). */
  since = 0
  private pause = 0
  private readonly spot: Place = { x: 0, y: 0, z: 0 }

  private go(phase: Phase): void {
    this.phase = phase
    this.since = 0
  }

  /** `may`: she stands and this is what she is here for. */
  update(dt: number, may: boolean, world: World): void {
    if (dt <= 0) return
    this.since += dt
    this.idle = may && this.phase !== 'resting' ? this.idle + dt : 0
    this.flinch *= 1 - ease(1.6, dt)
    this.watch(dt, world.palm)
    // A quick hand that comes towards her does not flee.
    const from = world.hip(this.side)
    const away = Math.hypot(this.seen.x - from.x, this.seen.y - from.y, this.seen.z - from.z)
    this.leaves += ((away - this.away) / dt - this.leaves) * ease(9, dt)
    this.away = away
    const target = this.reachable(this.choose(world), world.hip)
    this.follow(dt, target)
    this.tilt(dt, this.lamp ? null : world.palm)
    this.decide(dt, may, target !== null, world)
    this.move(dt, world)
  }

  private watch(dt: number, palm: Palm | null): void {
    const { seen } = this
    if (!palm) {
      this.missing += dt
      if (this.missing > TOUCH.lost) { this.known = false; this.calmFor = 0 }
      return
    }
    const far = Math.hypot(palm.x - seen.x, palm.y - seen.y, palm.z - seen.z)
    const gone = this.missing + dt
    if (this.known) this.speed += (far / Math.min(gone, 1) - this.speed) * ease(9, Math.min(gone, 0.2))
    else this.speed = 0
    this.known = true
    this.missing = 0
    this.open = palm.open
    this.up = palm.ny ?? 1
    put(seen, palm.x, palm.y, palm.z)
    // One quick picture between calm ones does not make it all begin anew.
    this.calmFor = clamp(this.calmFor + (this.speed < TOUCH.calm && this.open > TOUCH.open ? dt : -3 * dt), 0, 1.1)
  }

  /** A palm, and after a long while any hand, or the glass of the lamp. She changes her mind only with the foot at home. */
  private choose({ lamp, hip }: World): Place | null {
    const alone = this.idle > TOUCH.patience
    // For a palm that is held out where she cannot reach it she waits only so long, and she does not leave the lamp for it.
    const offered = this.offered = this.known && this.open > TOUCH.open && (!(alone || this.lamp) || this.within(this.seen, hip))
    const home = this.share < 0.02
    const wish = offered || (alone && this.known && this.within(this.seen, hip)) ? 'palm' : alone || (this.lamp && !home) ? 'lamp' : null
    if (home) this.lamp = wish === 'lamp'
    else if (this.lamp && wish === 'palm' && this.calmFor > 1 && this.phase !== 'drawing-back') {
      // Somebody holds out a hand after all: that is what she wanted.
      this.pause = 0.6
      this.go('drawing-back')
    }
    if (this.lamp) return this.glass(lamp, hip)
    return this.known && (wish === 'palm' || !home) ? this.seen : null
  }
  /** As far towards a palm that is turned up, but too far away, as she can go. */
  private reachable(target: Place | null, hip: World['hip']): Place | null {
    this.asks = target !== null && !this.lamp && this.offered && this.up > TOUCH.up - 0.15 && this.phase !== 'resting' && !this.within(target, hip)
    if (!target || !this.asks) return target
    const from = hip(this.side)
    const { spot } = this
    let [near, far] = [0, 1]
    for (let i = 0; i < 9; i++) {
      const k = (near + far) / 2
      put(spot, from.x + (target.x - from.x) * k, from.y + (target.y - from.y) * k, from.z + (target.z - from.z) * k)
      if (this.within(spot, hip, -0.02)) near = k
      else far = k
    }
    return put(spot, from.x + (target.x - from.x) * near, from.y + (target.y - from.y) * near, from.z + (target.z - from.z) * near)
  }
  private glass(lamp: Place, hip: World['hip']): Place {
    const from = hip(this.side)
    const dx = from.x - lamp.x
    const dz = from.z - lamp.z
    const l = Math.hypot(dx, dz) || 1
    // `lamp` is the flame; she touches the glass a little above it.
    return put(this.spot, lamp.x + dx / l * 0.075, lamp.y + 0.03, lamp.z + dz / l * 0.075)
  }
  private within(p: Place, hip: World['hip'], more = 0): boolean {
    const from = hip(this.side)
    const over = Math.max(0, Math.hypot(p.x - from.x, p.z - from.z) - TOUCH.comes)
    const under = p.y > from.y ? p.y - from.y : Math.max(0, from.y - p.y - TOUCH.crouches)
    return Math.hypot(over, under) < TOUCH.leg + more
  }

  private follow(dt: number, target: Place | null): void {
    if (!target) return
    const { aim } = this
    // Nothing is out there yet: she may look at another place at once.
    if (this.share < 0.004 && Math.abs(this.way.speed) < 0.01) { put(aim, target.x, target.y, target.z); return }
    // Slow hands are followed calmly, without their tremble; quicker ones more closely, so that the foot never slides.
    const dx = target.x - aim.x
    const dy = target.y - aim.y
    const dz = target.z - aim.z
    const far = Math.hypot(dx, dy, dz)
    const k = Math.min(ease(11 + 70 * Math.min(this.speed, 1.2), dt), far > 0 ? 1.3 * dt / far : 1)
    aim.x += dx * k
    aim.y += dy * k
    aim.z += dz * k
  }

  private tilt(dt: number, palm: Palm | null): void {
    const { normal } = this
    if (!palm && !this.lamp) return
    const k = ease(9, dt)
    // The foot lies on a tilted hand, but never hangs under it.
    const x = normal.x + ((palm?.nx ?? 0) - normal.x) * k
    const y = Math.max(0.25, normal.y + ((palm?.ny ?? 1) - normal.y) * k)
    const z = normal.z + ((palm?.nz ?? 0) - normal.z) * k
    const l = Math.hypot(x, y, z)
    put(normal, x / l, y / l, z / l)
  }

  private decide(dt: number, may: boolean, target: boolean, { hip, home }: World): void {
    const { phase, since } = this
    const alone = this.idle > TOUCH.patience || this.lamp
    const out = phase === 'hesitating' || phase === 'reaching' || phase === 'resting'
    const near = target && this.within(this.aim, hip, phase === 'resting' ? 0.03 : out && this.soon ? 0.08 : 0)
    const calm = near && (this.lamp || alone || this.calmFor > (this.up > TOUCH.up ? TOUCH.soon.calmFor : TOUCH.calmFor))
    const fled = !this.lamp && this.known && this.missing === 0 && this.speed > TOUCH.flees && (phase === 'resting' || this.leaves > 0)
    // A hand that is moved looks as if it were not held out: until her foot lies on it, it may still come nearer.
    const comes = (phase === 'hesitating' || phase === 'reaching') && this.speed > TOUCH.calm
    this.tooFar = phase === 'resting' && this.short > 0.03 ? this.tooFar + dt : 0
    if (out && (!may || this.tooFar > 0.3 || !target || !near || fled || (!this.lamp && !alone && !this.own && this.open < 0.25 && !comes))) {
      this.why = !may ? 'story' : fled ? 'fled' : !target ? 'lost' : !near || this.tooFar > 0.3 ? 'far' : 'closed'
      if (fled) this.flinch = 1
      this.pause = fled ? TOUCH.waits : 0.9
      this.go('drawing-back')
      return
    }
    switch (phase) {
      case 'waiting':
        this.pause -= dt
        if (may && calm && this.pause <= 0) {
          if (this.share < 0.02) {
            const a = home(0)
            const ax = Math.hypot(a.x - this.aim.x, a.z - this.aim.z)
            const b = home(1)
            this.side = ax < Math.hypot(b.x - this.aim.x, b.z - this.aim.z) - 0.04 ? 0 : 1
          }
          this.own = alone
          this.soon = !alone && !this.lamp && this.up > TOUCH.up
          this.go('looking')
        }
        break
      case 'looking':
        if (!may || !calm) this.go('waiting')
        else if (since > (this.soon ? TOUCH.soon.looks : 1.1)) this.go('hesitating')
        break
      case 'hesitating':
        if (since > (this.soon ? TOUCH.soon.hesitates : 1.9) && calm && !this.asks) this.go('reaching')
        break
      case 'reaching':
        if (this.asks) this.go('hesitating')
        else if (this.share > 0.985 && this.short < 0.004) { this.resting = 0; this.go('resting') }
        break
      case 'resting':
        this.resting += dt
        break
      case 'drawing-back':
        if (this.share < 0.06) this.go('waiting')
        break
    }
    if (this.phase !== 'resting') this.resting = 0
  }

  private move(dt: number, { home, now }: World): void {
    const { phase, since, aim, foot, way } = this
    // Lifted, almost there, a little back again: then she dares.
    const goal = phase === 'resting' ? 1.0 : phase === 'reaching' ? 1.02 : phase === 'hesitating' ? this.asks ? 0.86 + 0.07 * Math.sin(since * 3.2) : this.soon ? 0.6 : 0.56 - 0.22 * smoothstep(0.95, 1.5, since) : 0
    const stiff = phase === 'drawing-back' ? (this.flinch > 0.2 ? 8 : 4) : phase === 'reaching' ? (this.soon ? 6.5 : 3.1) : phase === 'resting' ? 6 : this.soon ? 5.5 : 3.4
    way.follow(goal, dt, stiff)
    const s = clamp(way.value)
    const from = home(this.side)
    // Over a low arc, and down on the palm from above.
    const arc = 0.30 * s * (1 - s)
    put(foot, from.x + (aim.x - from.x) * s, from.y + (aim.y - from.y) * s + arc, from.z + (aim.z - from.z) * s)
    // The body brings the leg there; the leg itself never stretches, and waits above the palm until it can.
    const hip = now(this.side)
    const far = Math.hypot(foot.x - hip.x, foot.y - hip.y, foot.z - hip.z)
    this.short = Math.max(0, far - TOUCH.leg)
    if (this.short > 0 && s > 0.05) {
      const k = TOUCH.leg / far
      const by = smoothstep(0.05, 0.3, s)
      put(foot, foot.x + (hip.x + (foot.x - hip.x) * k - foot.x) * by, foot.y + (hip.y + (foot.y - hip.y) * k - foot.y) * by, foot.z + (hip.z + (foot.z - hip.z) * k - foot.z) * by)
    }
  }
}
