import { Vector3 } from 'three'
import { Carriage, type Act, type Around, type Palm } from '../moth/carriage'
import { Feeling, type Situation } from '../moth/feeling'
import { Limb } from '../moth/limb'
import { Meeting, type BareHands } from '../moth/meeting'
import type { Place, Stand } from '../moth/places'
import { TOUCH } from '../moth/touch'
import { clamp, ease, smoothstep, wander } from './noise'

export type { Act, Palm, BareHands }

/**
 * What she notices, wants and does. It knows nothing of pictures or headsets: numbers in, numbers out.
 * Places are in metres in the frame of the house (y up, z from her towards the visitor).
 */
export interface Senses {
  lamp: { x: number; y: number; z: number }
  /** How far the lamp has been raised: 0 where it hangs, 1 as high as an arm holds it easily. */
  lift: number
  /** How fast it moves (m/s). */
  speed: number
  held: boolean
  visitor: { x: number; y: number; z: number }
}

/** `dip`: forwards and down to something that it feels. `lay`: laid back and to its own side, away from a face and from the other one. */
interface Feeler { raise: number; turn: number; bend: number; lay: number; curl: number; dip: number }
export type Step = 'asleep' | 'waking' | 'shivering' | 'opening' | 'open' | 'drawn-in'

export const RULES = {
  /** So high the light must climb, for so long (s), until she notices. */
  notice: 0.42, noticeFor: 0.7,
  /** From the first twitch until she is awake (s). */
  wakes: 3.2,
  /** So high and so long before she opens. */
  high: 0.72, highFor: 0.9,
  shivers: 1.9,
  /** Seconds of the first opening. */
  opens: 8.5,
  /** Faster than this is rough (m/s). */
  rough: 1.5,
  /** She sees where the lamp was this long ago (s). */
  delay: 0.28,
} as const

/** Where her eyes and shoulders are. */
const HEAD = { x: 0, y: 1.985, z: 0.085 }
const STUMP = 1.13
const HISTORY = 64

/** Added to an antenna that points at the wheel (radians). */
export const FEELS = { raise: -0.75, turn: 0.35 } as const

export class Mind {
  step: Step = 'asleep'
  time = 0
  /** 0 asleep, 1 awake. */
  awake = 0
  fright = 0
  /** Right wings, left wings: 0 closed, 1 open. */
  readonly open: [number, number] = [0, 0]
  /** How far the tips stay behind the shoulders, in parts of the way. */
  readonly lag: [number, number] = [0, 0]
  shiver = 0
  /** -1 breathed out, 1 breathed in. */
  breath = 0
  /** Loudness of the breath, positive in, negative out. */
  air = 0
  yaw = 0
  pitch = 0
  roll = 0
  /** Of the whole body, in metres at the shoulders. */
  leanX = 0
  leanZ = 0
  sink = 0
  /** Left and right antenna: raised (radians), turned to the side, bent back. */
  readonly antennae: readonly [Feeler, Feeler] = [{ raise: 0, turn: 0, bend: 0, lay: 0, curl: 0, dip: 0 }, { raise: 0, turn: 0, bend: 0, lay: 0, curl: 0, dip: 0 }]
  /** Told once for every change of `step`. */
  onStep: ((step: Step) => void) | null = null

  /** The nearest open palm, set before every picture; null: none is seen. `open` 0: a hand that is not offered. */
  palm: Palm | null = null
  /** The visitor's hands that hold nothing, set before every picture; whatever they touch, she feels. */
  bare: BareHands = [null, null]
  /** While it is set and she stands beside the visitor, she looks there instead of where the act looks. */
  look: Place | null = null
  /** Who touches what (worked out with her bones, view/moth.ts), and what that does to her. */
  readonly meeting = new Meeting()
  readonly feeling = new Feeling()
  /** The low warm trembling under a hand, 0..1. */
  get purr(): number { return this.feeling.purr }
  /** One calm beat of the wings towards the lamp while she stands beside the visitor. */
  fan(): void { this.carriage.fan() }
  /** Something stirred the light: her antennae start, and awake she looks at the visitor for a moment. */
  notice(): void {
    this.flick[0] = this.flick[1] = 1
    if (this.awake < 0.5) return
    this.regards = this.time + 2.4
    this.nextRegard = this.regards + 6
    this.fright = Math.max(this.fright, 0.2)
  }
  /** How far the roof is open, 0..1. */
  moon = 0
  /** Where she stands or flies, and how she carries herself there. */
  readonly carriage: Carriage

  private since = 0
  private seenFor = 0
  private highFor = 0
  private phase = 0
  private breathLength = 5.6
  private revealed = false
  private readonly history = new Float32Array(HISTORY * 4)
  private head = 0
  private readonly heading = new Limb(0, 3.4)
  private readonly nod = new Limb(0, 3)
  private readonly tilt = new Limb(0, 2.2)
  private readonly leaningX = new Limb(0, 1.6)
  private readonly leaningZ = new Limb(0, 1.6)
  private readonly wings = [new Limb(0, 2.4, 0.9), new Limb(0, 2.25, 0.9)] as const
  private readonly feelers = [new Limb(0, 5, 0.55), new Limb(0, 4.6, 0.55), new Limb(0, 5.5, 0.5), new Limb(0, 5.2, 0.5)] as const
  private readonly laying = [new Limb(0, 4, 1), new Limb(0, 4, 1)] as const
  private shift = 0
  private drawn = 1
  private shiftGoal = 0
  private nextShift = 4
  private nextFlick = 2
  private readonly flick: [number, number] = [0, 0]
  /** Until when she looks at the visitor instead of the light, and when she does so next. */
  private regards = 0
  private nextRegard = 6
  private wish = 0

  /** `random` is a parameter so that a test or a recording can be repeated. */
  constructor(private readonly random: () => number = Math.random) { this.carriage = new Carriage(random) }

  /** Begins an act from whatever pose she is in. */
  act(act: Act): void {
    this.carriage.begin(act)
    if (act === 'stump' || act === 'gone') return
    // Whoever flies is awake and has shown herself.
    this.wish = 1
    this.revealed = true
    this.go('open')
  }
  /** How long the foot has lain on the palm (s). */
  get resting(): number { return this.carriage.touch.resting }
  /** Her pulse while it lies there, 0..1. */
  get heart(): number { return this.carriage.heart }
  get arrived(): boolean { return this.carriage.arrived }
  get root(): Readonly<Stand> { return this.carriage.root }
  /** Air that her flight and her small beats move, 0..1. */
  get gust(): number { return this.carriage.gust }

  private go(step: Step): void {
    if (step === this.step) return
    this.step = step
    this.since = 0
    this.onStep?.(step)
  }

  update(dt: number, senses: Senses): void {
    this.time += dt
    this.since += dt
    this.remember(senses)
    this.feel(dt, senses)
    this.sense(dt, senses)
    this.decide(dt, senses)
    this.breathe(dt)
    this.around.visitor = senses.visitor
    this.around.lamp = senses.lamp
    this.around.palm = this.offered()
    this.around.look = this.look
    this.around.moon = this.moon
    this.around.open = Math.min(this.open[0], this.open[1])
    this.around.fright = this.fright
    this.around.breath = this.breath
    this.carriage.update(dt, this.around)
    this.turnHead(dt, senses)
    this.moveWings(dt, senses)
    this.moveAntennae(dt, senses)
  }

  private readonly around: Around = { visitor: HEAD, lamp: HEAD, palm: null, moon: 0, open: 0, fright: 0, breath: 0, felt: this.feeling, look: null }
  private readonly situation: Situation = { may: false, given: null, bound: 0, yaw: 0, visitor: HEAD, feet: [] }

  /** What the hands did in the last picture. */
  private sense(dt: number, { visitor }: Senses): void {
    const { carriage, situation, meeting, feeling } = this
    const { touch } = carriage
    meeting.hands = this.bare
    situation.may = carriage.beside
    const side = this.palm?.side
    this.held = this.heldOut(dt)
    situation.given = side !== undefined && this.held && !touch.lamp && touch.phase !== 'waiting' && touch.phase !== 'drawing-back' ? side : null
    situation.bound = clamp(touch.share)
    situation.yaw = carriage.root.yaw + carriage.twist
    situation.visitor = visitor
    situation.feet = carriage.feet
    feeling.update(dt, meeting, situation)
    if (feeling.recoil > 0.3 && situation.may) this.fright = Math.max(this.fright, 0.45 * feeling.recoil)
    // A hand in her fur is no reason to be bored and to take the lamp.
    if (feeling.touched) touch.idle = Math.max(0, touch.idle - dt)
  }

  /** Is the palm held out for her foot? Its finger tips may be in her fur, but it is turned up, and it neither strokes nor lies on her. */
  private heldOut(dt: number): boolean {
    const { palm, meeting, carriage: { touch } } = this
    this.stroked *= 1 - ease(1, dt)
    if (!palm || palm.side === undefined) return true
    const { part, feeler, wing, speed, gap } = meeting.contacts[palm.side]
    const joints = !!meeting.hands[palm.side]?.joints
    const touches = part !== null || feeler !== null || wing !== null
    const strokes = this.toAndFro(dt, palm, gap < 0.08)
    if (touches) this.stroked += speed * dt
    const up = palm.ny ?? 1
    // Under a foot that lies there the hand may drift; if it goes on into her fur it wants to touch her.
    if (touch.phase === 'resting') return !touches || (up > 0.3 && this.stroked < (joints ? 0.15 : 0.04))
    if (strokes) return false
    if (!touches) return true
    // A foot that is on its way does not turn back because her own body came closer.
    if (joints && this.held && (touch.phase === 'hesitating' || touch.phase === 'reaching')) return up > 0.3
    if (!joints || up < TOUCH.up || this.stroked > 0.055) return false
    const { body, off } = meeting
    const far = body.nearest(this.skin.set(palm.x, palm.y, palm.z).add(off[palm.side]))
    const { normal } = body
    return far > 0.045 || (palm.nx ?? 0) * normal.x + up * normal.y + (palm.nz ?? 0) * normal.z > -0.6
  }
  /** A hand close to her that has gone one way and comes back strokes her, and is believed to for a while. */
  private toAndFro(dt: number, { x, y, z }: Place, near: boolean): boolean {
    const { turned, went } = this
    this.rubs = Math.max(0, this.rubs - dt)
    went.set(x, y, z).sub(turned)
    const far = went.length()
    if (far > 0.03) {
      went.divideScalar(far)
      if (near && far < 0.1 && went.dot(this.along) < -0.3) this.rubs = 2.2
      // Farther than that in one picture: it was found again somewhere else.
      if (far < 0.1) this.along.copy(went)
      else this.along.set(0, 0, 0)
      turned.set(x, y, z)
    }
    return this.rubs > 0
  }
  private rubs = 0
  private readonly turned = new Vector3()
  private readonly went = new Vector3()
  private readonly along = new Vector3()
  private held = true
  /** How far a hand has gone in her fur in about the last second (m). */
  private stroked = 0
  private readonly skin = new Vector3()

  /** The palm as it is shown: the hand stays outside of her, and so does the foot on it. */
  private offered(): Palm | null {
    const { palm, meeting, shown } = this
    if (!palm || palm.side === undefined) return palm
    // It began to stroke her: the foot on its way goes home at once.
    const { phase } = this.carriage.touch
    if (!this.held) return phase === 'hesitating' || phase === 'reaching' ? Object.assign(shown, palm, { open: 0 }) : null
    const { x, y, z } = meeting.off[palm.side]
    return Object.assign(shown, palm, { x: palm.x + x, y: palm.y + y, z: palm.z + z })
  }
  private readonly shown: Palm = { x: 0, y: 0, z: 0, open: 0 }

  private remember({ lamp }: Senses): void {
    this.head = (this.head + 1) % HISTORY
    const o = this.head * 4
    this.history[o] = this.time
    this.history[o + 1] = lamp.x
    this.history[o + 2] = lamp.y
    this.history[o + 3] = lamp.z
  }

  /** The place in the history from `delay` seconds ago. */
  private past(delay: number): number {
    let i = this.head
    for (let n = 0; n < HISTORY - 1; n++) {
      const before = (i + HISTORY - 1) % HISTORY
      const t = this.history[before * 4] as number
      if ((this.history[i * 4] as number) <= this.time - delay || t === 0 || t > (this.history[i * 4] as number)) break
      i = before
    }
    return i * 4
  }

  private feel(dt: number, { speed, held }: Senses): void {
    const rough = held ? clamp((speed - RULES.rough) / 1.2) : 0
    if (rough > 0) this.fright = Math.min(1, this.fright + rough * dt * 7)
    else this.fright = Math.max(0, this.fright - dt * (this.fright > 0.6 ? 0.16 : 0.24))
  }

  private decide(dt: number, { lift }: Senses): void {
    const calm = this.fright < 0.35
    if (!this.carriage.atHome) {
      // Away from the stump the light no longer decides.
      this.awake = Math.min(1, this.awake + dt / 1.6)
      return
    }
    this.seenFor = lift > RULES.notice ? this.seenFor + dt : Math.max(0, this.seenFor - dt)
    this.highFor = lift > RULES.high && calm ? this.highFor + dt : 0
    switch (this.step) {
      case 'asleep':
        if (this.seenFor > RULES.noticeFor) this.go('waking')
        break
      case 'waking':
        this.awake = Math.min(1, this.awake + dt / RULES.wakes)
        if (this.awake === 1 && this.highFor > RULES.highFor) this.go('shivering')
        break
      case 'shivering':
        if (!calm) this.go('waking')
        else if (this.since > RULES.shivers) this.go('opening')
        break
      case 'opening':
        this.wish = Math.min(1, this.wish + dt / RULES.opens * (calm ? 1 : -1.5))
        if (this.wish >= 1) { this.revealed = true; this.go('open') }
        else if (this.wish <= 0) { this.wish = 0; this.go('waking') }
        break
      case 'open':
        if (lift < 0.4 || !calm) this.go('drawn-in')
        break
      case 'drawn-in':
        if (lift > 0.55 && this.fright < 0.2 && this.since > 0.8) this.go('open')
        break
    }
  }

  private breathe(dt: number): void {
    const { calm, still } = this.feeling
    // Under a hand slower and deeper; for the first moment she holds it.
    this.phase += dt / this.breathLength / (1 + 0.55 * calm) * (1 - 0.75 * still)
    if (this.phase >= 1) {
      this.phase -= 1
      // No two breaths are alike.
      this.breathLength = (6.4 - 2.2 * this.awake) * (0.86 + 0.3 * this.random()) * (1 - 0.45 * this.fright)
    }
    // In for two fifths of the time, out, then a rest.
    const p = this.phase
    const full = p < 0.4 ? smoothstep(0, 0.4, p) : 1 - smoothstep(0.42, 0.86, p)
    const before = this.breath
    this.breath = (full * 2 - 1) * (1 + 0.7 * calm)
    if (dt > 0) this.air += ((this.breath - before) / dt - this.air) * ease(12, dt)
  }

  private turnHead(dt: number, { visitor }: Senses): void {
    const { awake, time } = this
    if (awake > 0.9 && time > this.nextRegard) {
      this.regards = time + 1.6 + this.random() * 1.8
      this.nextRegard = this.regards + 6 + this.random() * 9
    }
    const { carriage } = this
    const { root, gaze, twist } = carriage
    const atVisitor = gaze === null && time < this.regards && this.fright < 0.3
    const o = this.past(RULES.delay + 0.12 * wander(time * 0.4, 3))
    const x = gaze ? gaze.x : atVisitor ? visitor.x : this.history[o + 1] as number
    const y = gaze ? gaze.y : atVisitor ? visitor.y : this.history[o + 2] as number
    const z = gaze ? gaze.z : atVisitor ? visitor.z : this.history[o + 3] as number
    // As she sees it: from where she stands, along the way she faces.
    const s = Math.sin(root.yaw + twist)
    const c = Math.cos(root.yaw + twist)
    const wx = x - root.x
    const wz = z - root.z
    const dx = wx * c - wz * s - HEAD.x - this.leanX
    const dy = y - (HEAD.y - STUMP + root.y)
    const ahead = wx * s + wz * c - HEAD.z - this.leanZ
    const dz = Math.max(0.35, ahead)
    // The head comes a moment after the antennae.
    const up = smoothstep(0.35, 1, awake)
    const far = Math.hypot(dx, dz)
    // What stands high above her she looks up to, whatever side it is on.
    const side = gaze ? clamp(Math.atan2(dx, dz) * smoothstep(3.2, 1.2, Math.abs(dy) / Math.hypot(dx, ahead)), -0.72, 0.72) : clamp(Math.atan2(dx, dz), -0.75, 0.75)
    const down = gaze ? clamp(-Math.atan2(dy, far) - carriage.pitch * 0.8 - carriage.leanZ, -0.66, 0.72) : clamp(-Math.atan2(dy, far), -0.45, 0.6)
    // Towards a hand: her brow goes to one that only comes near, her cheek or her face into one that strokes her.
    const { feeling } = this
    const { hand, still, calm } = feeling
    const hx = (hand.x - root.x) * c - (hand.z - root.z) * s - this.leanX - carriage.slideX
    const hz = (hand.x - root.x) * s + (hand.z - root.z) * c - this.leanZ - carriage.slideZ
    const hy = hand.y - (HEAD.y - STUMP + root.y - carriage.sink)
    const beside = clamp(Math.atan2(hx, Math.max(0.12, hz)), -0.7, 0.7)
    const into = Math.max(feeling.nuzzle * 0.75, feeling.invite * 0.55)
    const free = 1 - still
    const below = clamp(-hy * 1.3, -0.25, 0.5)
    const turned = side * 0.85 * (1 - into) + beside * into - feeling.shySide * 0.30 * feeling.shy
    const bent = (gaze ? 0.92 : 0.8) * down * (1 - into) + (below + 0.16 * feeling.invite + 0.10 * feeling.nuzzle) * into + 0.10 * calm * (1 - into) - 0.16 * feeling.shy - 0.14 * feeling.recoil
    this.yaw = this.heading.follow(up * (turned + 0.035 * free * wander(time * 0.9, 5)), dt)
    this.pitch = this.nod.follow((1 - up) * 0.42 + up * (bent + 0.03 * free * wander(time * 0.7, 6)), dt)
    this.roll = this.tilt.follow(up * (0.10 * (1 - calm) * wander(time * 0.23, 7) - 0.18 * this.yaw * (atVisitor || gaze ? -1.2 : 0.4) - 0.22 * feeling.nuzzle * Math.sign(beside) * smoothstep(0.05, 0.3, Math.abs(beside))), dt)

    if (time > this.nextShift) {
      this.shiftGoal = (this.random() * 2 - 1) * 0.022
      this.nextShift = time + 5 + this.random() * 7
    }
    this.shift += (this.shiftGoal - this.shift) * ease(1.7, dt)
    // The lamp draws her only while she sits on the stump; elsewhere the act says how she leans.
    this.drawn += ((carriage.atHome ? 1 : 0) - this.drawn) * ease(1.8, dt)
    const reach = up * (1 - 0.9 * this.fright) * this.drawn
    this.leanX = this.leaningX.follow(reach * clamp(dx, -1, 1) * 0.13 + this.shift + 0.006 * wander(time * 0.5, 8), dt)
    this.leanZ = this.leaningZ.follow(reach * 0.10 * smoothstep(3, 1.2, Math.hypot(dx, dz)) - 0.09 * this.fright + 0.006 * wander(time * 0.43, 9), dt)
    this.sink = Math.abs(this.shift) * 0.35 + (1 - up) * 0.02 + this.fright * 0.02
  }

  private moveWings(dt: number, { lift }: Senses): void {
    const { time, fright, wings } = this
    const warming = this.step === 'shivering' ? smoothstep(0, 0.5, this.since) * smoothstep(RULES.shivers + 0.3, RULES.shivers - 0.4, this.since) : 0
    const startled = smoothstep(0.35, 0.9, fright) * 0.5
    this.shiver += (Math.max(warming, startled, this.carriage.shiver, this.feeling.shiver) - this.shiver) * ease(9, dt)
    let goal = 0
    if (this.revealed) goal = this.step === 'open' ? 0.93 + 0.07 * smoothstep(0.5, 1, lift) : 0.60 - 0.26 * fright
    else if (this.step === 'opening') {
      const w = this.wish
      // Slow, with one moment of doubt on the way.
      goal = w < 0.36 ? smoothstep(0, 0.36, w) * 0.34 : 0.34 + 0.63 * smoothstep(0.44, 1, w)
    } else if (this.step === 'waking') goal = 0.05 * smoothstep(0.5, 1, this.awake)
    const { open } = this.carriage
    if (open !== null) goal = open
    const alive = this.breath * (0.008 + 0.010 * goal) + wander(time * 0.31, 11) * 0.028 * goal
    for (const side of [0, 1] as const) {
      const wing = wings[side]
      wing.follow(clamp(goal + alive + wander(time * 0.27, 12 + side) * 0.012 * (0.4 + goal)), dt, fright > 0.35 ? 5 : open !== null ? 3 : 2.4)
      this.open[side] = clamp(wing.value)
      this.lag[side] = clamp(wing.speed * 0.20, -0.16, 0.16)
    }
  }

  /** An antenna that would come near a face is laid back in time: 0 not at all, 1 fully. */
  private spare(side: 0 | 1, visitor: Senses['visitor']): number {
    const { root, twist, slideX, slideZ, leanX, leanZ, sink, atHome } = this.carriage
    if (atHome) return 0
    let least = 9
    // Its outer half, as it would stand without being laid back.
    for (const k of [0.6, 0.8, 1]) {
      const x0 = (side === 0 ? -0.64 : 0.64) * k
      const y0 = 0.12 + 0.44 * k
      const z0 = 0.10 + 0.24 * k
      const y1 = y0 * Math.cos(this.pitch) - z0 * Math.sin(this.pitch)
      const z1 = y0 * Math.sin(this.pitch) + z0 * Math.cos(this.pitch)
      const x = x0 * Math.cos(this.yaw) + z1 * Math.sin(this.yaw) + slideX + leanX * 1.4
      const z = z1 * Math.cos(this.yaw) - x0 * Math.sin(this.yaw) + slideZ + leanZ * 1.4
      const s = Math.sin(root.yaw + twist)
      const c = Math.cos(root.yaw + twist)
      least = Math.min(least, Math.hypot(root.x + x * c + z * s - visitor.x, root.y + 0.8 - sink + y1 - visitor.y, root.z - x * s + z * c - visitor.z))
    }
    return smoothstep(0.85, 0.48, least)
  }

  private moveAntennae(dt: number, { visitor }: Senses): void {
    const { time, awake, feelers, flick, antennae } = this
    if (time > this.nextFlick) {
      const side = this.random() < 0.5 ? 0 : 1
      flick[side] = 1
      if (this.random() < 0.3) flick[1 - side as 0 | 1] = 0.7
      this.nextFlick = time + (1.1 + this.random() * 4.2) * (2.2 - 1.2 * awake)
    }
    const up = smoothstep(0, 0.45, awake)
    // They are quicker than the head: they point where the light is now.
    const o = this.past(0.09)
    const { root, gaze, twist, feel } = this.carriage
    const { feeling } = this
    const wx = (gaze ? gaze.x : this.history[o + 1] as number) - root.x
    const wy = (gaze ? gaze.y : this.history[o + 2] as number) - root.y + STUMP
    const wz = (gaze ? gaze.z : this.history[o + 3] as number) - root.z
    const s = Math.sin(root.yaw + twist)
    const c = Math.cos(root.yaw + twist)
    const bearing = clamp(Math.atan2(wx * c - wz * s - this.leanX, Math.max(0.35, wx * s + wz * c - this.leanZ)) - this.yaw, -0.8, 0.8)
    const height = clamp((wy - 1.6) * 0.5, -0.4, 0.3)
    for (const side of [0, 1] as const) {
      flick[side] *= 1 - ease(5.5, dt)
      const back = this.spare(side, visitor)
      // Away from the stump each keeps to its own side: not back into the folded wings, not forward across the other one.
      const least = this.carriage.atHome ? -0.8 : 0.25
      const most = this.carriage.atHome ? 0.8 : 0.4
      const own = side === 0 ? clamp(bearing, least, most) : clamp(bearing, -most, -least)
      const restless = (1 - 0.8 * feeling.still) * (wander(time * (0.75 + 0.08 * side), 21 + side) * (0.05 + 0.10 * up) + wander(time * 2.3, 23 + side) * (0.012 + 0.03 * up))
      const one = antennae[side]
      // At the wheel the nearer one feels for it.
      const feels = side === 0 ? this.carriage.points : 0
      const to = this.pointed(dt, side, back, s, c)
      one.raise = (feelers[side] as Limb).follow((1 - up) * -0.62 + up * (0.02 + height * 0.35 + feel - 0.42 * feeling.calm * (1 - to.much)) * (1 - to.much) + restless - flick[side] * 0.26 * (1 - feeling.calm) - 0.55 * this.fright + feels * FEELS.raise, dt)
      one.turn = (feelers[side + 2] as Limb).follow(up * ((own + feels * FEELS.turn) * 0.62 * (1 - back) * (1 - to.much) + to.turn * to.much) + wander(time * 0.6, 25 + side) * 0.09 * (0.3 + up), dt)
      one.lay = (this.laying[side] as Limb).follow(back, dt)
      one.curl = feeling.curl[side]
      one.dip = (this.dipping[side] as Limb).follow(to.dip * to.much, dt)
      one.bend = one.raise * 0.35 - (feelers[side] as Limb).speed * 0.10 + wander(time * 0.9, 27 + side) * 0.07
    }
  }

  /**
   * How an antenna must stand to point at a hand that it wants to feel, or at what she was told to look at: only the one
   * on that side goes there. `much`: how far it is on its way.
   */
  private pointed(dt: number, side: 0 | 1, back: number, s: number, c: number): { dip: number; turn: number; much: number } {
    const { feeling, carriage, aim, look } = this
    const { root } = carriage
    const goal = feeling.reach[side] > 0.02 ? feeling.goals[side] : look
    this.towards[side] += ((look && carriage.looked ? 1 : 0) - this.towards[side]) * ease(2.2, dt)
    aim.much = 0
    if (!goal) return aim
    const wx = goal.x - root.x
    const wz = goal.z - root.z
    const at = side === 0 ? -1 : 1
    // From the root of the antenna, in the frame of her head.
    const x = (wx * c - wz * s - carriage.leanX * 1.4 - carriage.slideX) - at * 0.05
    const z = wx * s + wz * c - carriage.leanZ * 1.4 - carriage.slideZ - 0.13
    const y = goal.y - (root.y + 0.953 - carriage.sink)
    const flat = Math.hypot(x, z)
    const bearing = Math.atan2(x, Math.max(0.02, z)) - this.yaw
    // As it was modelled it stands 1.29 to its side and 0.60 above the level (radians).
    aim.turn = clamp((bearing - at * 1.29) * 0.62, -0.62, 0.62)
    aim.dip = clamp((0.60 - Math.atan2(y, flat) - this.pitch) * 0.62, -0.3, 0.55)
    const mine = feeling.reach[side] > 0.02 ? feeling.reach[side] : this.towards[side] * smoothstep(-0.12, 0.12, bearing * at)
    // It is longer than the way to a hand: what goes past the finger must not come near a face.
    const { visitor } = this.around
    const l = 0.66 / (Math.hypot(flat, y) || 1)
    const rx = goal.x - (x * c + z * s)
    const rz = goal.z - (z * c - x * s)
    const tip = Math.hypot(rx + (goal.x - rx) * l - visitor.x, goal.y - y + y * l - visitor.y, rz + (goal.z - rz) * l - visitor.z)
    aim.much = mine * (1 - back * 0.8) * (0.25 + 0.75 * smoothstep(0.30, 0.52, tip))
    return aim
  }
  private readonly dipping = [new Limb(0, 6, 1), new Limb(0, 6, 1)] as const
  private readonly aim = { dip: 0, turn: 0, much: 0 }
  private readonly towards: [number, number] = [0, 0]
}
