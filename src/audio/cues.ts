import { clamp, ease, smoothstep } from '../core/noise'
import { WHEEL } from '../roof/roof'
import type { Made } from './make'

interface Place { x: number; y: number; z: number }
/**
 * What the sound reads from the world. What is undefined is silent.
 */
export interface Heard {
  mind: {
    lag: readonly [number, number]
    root?: Place & { yaw: number }
    palm?: Place | null
    resting?: number
    heart?: number
    /** Her trembling under a hand, 0..1, and where that hand is. */
    purr?: number
    feeling?: { hand: Place }
    /** Optional: goes up by one with every down stroke. Without it her beats in the air are kept by a clock. */
    strokes?: number
  }
  lamp: Place
  roof?: { turned: number; open: number; moon: number; creak: number; leaves: number }
  /** `tugged`: true in the one picture in which the lamp stirs by itself. `flare`: 0..1 with the wick. */
  story?: { tugged?: boolean; flare?: number }
  /** `beats`: true in the picture in which she begins to fan the flame. */
  signs?: { beats: boolean }
  flame?: { alive: number; lie?: number; ended?: string | null }
}

/** Her place at the beginning: all older sounds of her are measured from it. */
export const STUMP = { x: 0, y: 1.13, z: 0 } as const
const ROOF = { x: 0, y: 5.2, z: -0.6 } as const
/** So long the dark is still if nothing flies earlier (s), and so long until the night is heard again. */
export const HUSH = { holds: 4.6, returns: 11 } as const

export type Cue = (name: Made, x: number, y: number, z: number, loud: number) => void

/** Finds in the numbers of the world what must be heard, and when. No audio here. */
export class Cues {
  /** 1: nothing but silence. */
  hush = 0
  /** How loud the wheel complains, the flame flaps, and the wood outside is. */
  groan = 0
  flap = 0
  night = 0
  /** Where her body is, and the part of her wing that is nearest to the right ear. */
  readonly body = { x: 0, y: 1.7, z: 0 }
  readonly wing = { x: 1, y: 1.6, z: 0.3 }
  /** Is she in the air? */
  flies = false
  /** Goes up with every beat of her heart that is felt. */
  beats = 0

  private time = 0
  private readonly was = { x: 0, y: 0, z: 0, yaw: 0 }
  private known = false
  private speed = 0
  private still = 0
  private walked = 0
  private strokes = 0
  private nextStroke = 0
  private resting = 0
  private pulse = false
  private turned = 0
  private lastClank = -9
  private open = 0
  private leaves = 0
  private lastLeaves = -9
  private nextGlass = 0
  private burning = true
  private dark = 0
  private gone = false
  private nextLap = 0
  private lagSide = 0
  private lagMost = 0
  private lastTurn = -9

  constructor(private readonly cue: Cue, private readonly random: () => number = Math.random) {}

  update(dt: number, world: Heard, head: Place): void {
    if (dt <= 0) return
    this.time += dt
    this.fire(dt, world)
    this.her(dt, world, head)
    this.touch(world)
    this.iron(dt, world)
    this.water(world)
    this.invite(world)
  }

  /** The lamp that nobody raised asks for it. */
  private invite({ story, lamp, signs }: Heard): void {
    if (signs?.beats) this.cue('sigh', this.body.x, this.body.y, this.body.z, 1)
    const tugged = story?.tugged ?? false, flare = story?.flare ?? 0
    // From the chain above the handle, not from the wheel in the roof: it is meant for the one who stands there.
    if (tugged && !this.tugged) this.cue('chain', lamp.x, lamp.y + 0.35, lamp.z, 1)
    this.tugged = tugged
    if (flare > 0.12 && !this.flared) { this.flared = true; this.cue('flare', lamp.x, lamp.y - 0.2, lamp.z, 1) }
    else if (flare < 0.05) this.flared = false
  }
  private tugged = false
  private flared = false

  private fire(dt: number, { flame, lamp }: Heard): void {
    if (!flame) return
    const lies = clamp((flame.lie ?? 0) * 1.1 - 0.08) * smoothstep(0, 0.2, flame.alive)
    this.flap += (lies - this.flap) * ease(14, dt)
    if (this.burning && flame.alive <= 0.001) {
      this.burning = false
      this.dark = 0
      this.cue(flame.ended === 'smothered' ? 'smother' : 'puff', lamp.x, lamp.y - 0.2, lamp.z, 1)
    }
    if (this.burning) return
    this.dark += dt
    const returning = this.gone || this.dark > HUSH.holds
    // First the last sound of the flame, then the stillness.
    const goal = this.dark < 0.35 || returning ? 0 : 1
    this.hush = returning ? Math.max(0, this.hush - dt / HUSH.returns) : this.hush + (goal - this.hush) * ease(2.6, dt)
  }

  private her(dt: number, { mind }: Heard, head: Place): void {
    const { root } = mind
    if (!root) return
    const { was, body } = this
    if (!this.known) { this.known = true; Object.assign(was, root) }
    const dx = root.x - was.x, dy = root.y - was.y, dz = root.z - was.z
    let turn = root.yaw - was.yaw
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI
    was.x = root.x; was.y = root.y; was.z = root.z; was.yaw = root.yaw
    const way = Math.hypot(dx, dy, dz)
    this.speed += (Math.min(12, way / dt) - this.speed) * ease(14, dt)
    body.x = root.x; body.y = root.y + 0.6; body.z = root.z
    // The wing reaches this far; in the house, her way out leads past the visitor's right.
    const ex = head.x + 0.32 - body.x, ey = head.y - body.y, ez = head.z - 0.02 - body.z
    const reach = Math.min(1, 1.3 / (Math.hypot(ex, ey, ez) || 1))
    const { wing } = this
    wing.x = body.x + ex * reach; wing.y = body.y + ey * reach; wing.z = body.z + ez * reach

    const far = Math.hypot(body.x - head.x, body.y - head.y, body.z - head.z)
    if (!this.flies && this.speed > 0.5) {
      this.flies = true
      this.still = 0
      if (!this.burning) this.gone = true
      this.nextStroke = this.time
      this.strokes = mind.strokes ?? 0
    } else if (this.flies) {
      this.still = this.speed < 0.16 ? this.still + dt : 0
      // Far away she hangs before the moon; that is not a landing.
      if (this.still > 0.07 && far < 4.5) {
        this.flies = false
        this.walked = 0
        this.cue('land', root.x, root.y, root.z, 1)
      }
    }
    if (this.flies) { this.stroke(mind, far); return }
    this.walked += Math.hypot(dx, dz) + Math.abs(turn) * 0.3
    if (this.walked > 0.12) {
      this.walked = 0
      this.cue('step', root.x + (this.random() - 0.5) * 0.2, root.y, root.z + 0.1, 0.5 + 0.5 * this.random())
    }
    this.flits(mind)
  }

  private stroke({ strokes }: Heard['mind'], far: number): void {
    const { body } = this
    const near = far < 3.4
    if (strokes === undefined ? this.time < this.nextStroke || this.burning && this.nextStroke !== this.time && this.speed < 0.7 : strokes <= this.strokes && this.nextStroke !== this.time) return
    this.strokes = strokes ?? 0
    // She carries her size slowly; small and far away she seems to beat faster.
    this.nextStroke = this.time + (this.burning ? 1.25 : near ? 0.95 : 0.62) * (0.94 + 0.12 * this.random())
    this.cue(this.burning ? 'beat' : near ? 'great' : 'far', body.x, body.y, body.z, 1)
  }

  /** Small beats without leaving the ground: the wings turn round quickly. */
  private flits({ lag }: Heard['mind']): void {
    const l = (lag[0] + lag[1]) / 2, side = Math.sign(l)
    if (side !== 0 && side !== this.lagSide) {
      const quick = this.time - this.lastTurn < 0.45
      if (quick && this.lagMost > 0.02) this.cue('flit', this.body.x, this.body.y, this.body.z, clamp(this.lagMost * 9, 0.25, 1))
      this.lagSide = side
      this.lagMost = 0
      this.lastTurn = this.time
    }
    this.lagMost = Math.max(this.lagMost, Math.abs(l))
  }

  private touch({ mind }: Heard): void {
    const { palm, resting = 0, heart = 0 } = mind
    const at = palm ?? this.last
    if (palm) { this.last.x = palm.x; this.last.y = palm.y; this.last.z = palm.z }
    if (resting > 0 && this.resting === 0) this.cue('palm', at.x, at.y, at.z, 1)
    else if (resting === 0 && this.resting > 0.5) this.cue('palm', at.x, at.y, at.z, 0.4)
    this.resting = resting
    if (!this.pulse && heart > 0.5) {
      this.pulse = true
      // It is not there at once: one notices it.
      const felt = smoothstep(0.2, 2.2, resting)
      if (felt > 0) { this.beats++; this.cue('heart', at.x, at.y, at.z, felt) }
    } else if (heart < 0.3) this.pulse = false
  }
  private readonly last = { x: 0, y: 1.1, z: 1.9 }

  private iron(dt: number, { roof }: Heard): void {
    if (!roof) return
    const opening = clamp((roof.open - this.open) / dt * 6)
    this.groan += (clamp(roof.creak) - this.groan) * ease(roof.creak > this.groan ? 10 : 5, dt)
    if (Math.abs(roof.turned - this.turned) > 0.125 && this.time - this.lastClank > 0.62 + 0.3 * this.random()) {
      this.turned = roof.turned
      this.lastClank = this.time
      this.cue('clank', WHEEL.x, WHEEL.y, WHEEL.z, 0.6 + 0.4 * this.random())
    }
    if (this.open < 0.01 && roof.open >= 0.01 || this.open < 0.45 && roof.open >= 0.45 || this.open < 0.995 && roof.open >= 0.995) this.cue('shift', ROOF.x, ROOF.y, ROOF.z, 1)
    if (opening > 0.02 && this.time > this.nextGlass) {
      this.nextGlass = this.time + 0.5 + 1.8 * this.random()
      this.cue('glass', (this.random() - 0.5) * 4, ROOF.y - this.random(), ROOF.z + (this.random() - 0.5) * 3, 0.4 + 0.6 * this.random())
    }
    if (roof.leaves - this.leaves > 0.16 && this.time - this.lastLeaves > 0.9) {
      this.leaves = roof.leaves
      this.lastLeaves = this.time
      const side = this.random() < 0.5 ? -1 : 1
      this.cue('leaves', side * (1 + 1.6 * this.random()), ROOF.y - 0.6, ROOF.z + 1.6 * (this.random() - 0.5), 0.6 + 0.4 * this.random())
    }
    this.open = roof.open
    this.night = smoothstep(0, 1, Math.max(roof.open, roof.moon))
  }

  /** The pool is heard when everything else has become quiet. */
  private water({ roof }: Heard): void {
    const calm = this.night * (this.burning ? 0.55 : 1 - this.hush)
    if (!roof || calm < 0.3 || this.time < this.nextLap) return
    this.nextLap = this.time + 2.6 + 4.5 * this.random()
    const a = (this.random() - 0.5) * 3.4
    this.cue('lap', Math.sin(a) * 1.5, 0.1, Math.cos(a) * 1.5, calm * (0.5 + 0.5 * this.random()))
  }
}
