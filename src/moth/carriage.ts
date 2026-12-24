import { clamp, ease, smoothstep, wander } from '../core/noise'
import { FEEL, type Feeling } from './feeling'
import { Flight, type Knot, type Moving } from './flight'
import { FEET_AT, LEGS, REACHING } from './leg'
import { Limb } from './limb'
import { MOON, ROOF, SPOTS, WHEEL, inHouse, put, type Place, type Spot, type Stand } from './places'
import { TOUCH, Touch, type Palm } from './touch'

export type { Palm }
export type Act = 'stump' | 'to-rim' | 'offer' | 'restless' | 'stay' | 'away' | 'gone'
type Goal = Spot | 'sky'

/** What her body has to know in every picture. */
export interface Around {
  visitor: Place
  lamp: Place
  palm: Palm | null
  moon: number
  /** How far the wings are open. */
  open: number
  fright: number
  breath: number
  /** What touch does to her. */
  felt?: Feeling
  /** Set from outside: on the stand she looks here instead of where the act looks. */
  look?: Place | null
}

const TIMES = {
  /** She gathers herself: at least, at most (s). */
  gathers: 1.5, gathersMost: 3,
  /** From the stump to the stand (s). */
  glide: 3.1,
  /** After she has come down (s). */
  lands: 1.6,
  /** So soon after it she sees a palm that is held out already. */
  sees: 0.35,
  settles: 8.5,
  noMoon: 14,
  /** If nothing at all can be touched the story must go on. */
  offers: 40,
} as const
/** So far she holds her body back while she waits on the stand; so far her face stays from another's eyes (m). */
const BACK = 0.15
const FACE = 0.42
/** One calm beat (s): the wings are drawn back and up, come forward, and go back to rest. */
const FAN = { back: 0.13, down: 0.37, lasts: 1.7 } as const
/** Farther away than this she is not drawn (m): a point by then. */
const LAST = 900

/** Values at given times, with soft corners. */
function keyed(t: number, keys: readonly (readonly [number, number])[]): number {
  let i = 0
  while (i < keys.length - 1 && t > (keys[i + 1] as readonly [number, number])[0]) i++
  const a = keys[i] as readonly [number, number]
  const b = keys[i + 1] ?? a
  return a[1] + (b[1] - a[1]) * smoothstep(a[0], b[0] === a[0] ? a[0] + 1 : b[0], t)
}
const near = (angle: number, to: number): number => angle + Math.round((to - angle) / (2 * Math.PI)) * 2 * Math.PI

/**
 * Where she stands or flies, how she holds her body and what her wings and feet do for it. Everything a picture shows
 * follows its goal like a limb, and every flight begins with the speed she has: an act may begin at any time.
 */
export class Carriage {
  act: Act = 'stump'
  arrived = true
  visible = true
  readonly root: Stand = { ...SPOTS.stump }
  /** Of the body in the air: bent forward, tilted to her side; and turned over standing feet (radians). */
  pitch = 0
  bank = 0
  twist = 0
  /** More than she leans on the stump (m at the shoulders), and lower (m). */
  leanX = 0
  leanZ = 0
  sink = 0
  /** The body moved over standing feet (m, in her own frame). */
  slideX = 0
  slideZ = 0
  /** Right and left wings: stroke (radians, + to the front) and how far the tips stay behind it. */
  readonly beat: [number, number] = [0, 0]
  readonly drag: [number, number] = [0, 0]
  /** Wings tipped so that the tails lie back (radians). */
  raise = 0
  /** How far the wings should be open, or null: as the light says. */
  open: number | null = null
  shiver = 0
  /** Antennae: + raised, - laid back. */
  feel = 0
  /** 0 the feet stand, 1 they hang. */
  tuck = 0
  /** Where the claws stand (house): left fore, left middle, right fore, right middle. */
  readonly feet: readonly Place[] = LEGS.map(() => ({ x: 0, y: 0, z: 0 }))
  /** Which foreleg lies flat on something, and how much: 0..1. */
  flat = 0
  gaze: Place | null = null
  /** Air that she moves, 0..1. */
  gust = 0
  heart = 0
  readonly touch = new Touch()

  private standing: Spot | null = 'stump'
  private since = 0
  private gathering = 0
  private flight: Flight | null = null
  private goal: Goal = 'stump'
  private landed = 99
  private readonly from: Stand = { ...SPOTS.stump }
  private readonly to: Stand = { ...SPOTS.stump }
  private anchor = 1
  private phase = 0
  private pulse = 0
  private held = 0
  private readonly speed: Moving = { x: 0, y: 0, z: 0, yaw: 0 }
  private readonly pitching = new Limb(0, 3.6, 1)
  private readonly banking = new Limb(0, 2.6, 1)
  private readonly twisting = new Limb(0, 2.2, 1)
  private readonly leaningX = new Limb(0, 2.4, 1)
  private readonly leaningZ = new Limb(0, 2.4, 0.95)
  private readonly slidingX = new Limb(0, 2.4, 1)
  private readonly slidingZ = new Limb(0, 2.4, 1)
  private readonly sinking = new Limb(0, 5.5, 0.72)
  private readonly strokes = [new Limb(0, 3, 1), new Limb(0, 3, 1)] as const
  private readonly drags = [new Limb(0, 13, 0.8), new Limb(0, 13, 0.8)] as const
  private readonly raising = new Limb(0, 2.6, 1)
  private readonly tucking = new Limb(0, 9, 1)
  private readonly rising = new Limb(0, 5, 0.6)
  private readonly look: Place = { x: 0, y: 0, z: 0 }
  private readonly spots: [Place, Place] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]
  private readonly hips: [Place, Place] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]
  private readonly now: [Place, Place] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]
  /** Restless: what she looks at, until when; which foot steps. */
  private glance: 'roof' | 'wheel' | 'visitor' = 'roof'
  private glanceEnds = 0
  /** One antenna is stretched out to the wheel, 0 or 1. */
  get points(): number { return this.looked === 0 && this.act === 'restless' && this.standing === 'rim' && this.glance === 'wheel' ? 1 : 0 }
  /** 0..1: somebody told her where to look. */
  looked = 0
  private fanning = 9
  private lastGlance: 'roof' | 'wheel' | 'visitor' = 'visitor'
  private flutter = 0
  private nextFlutter = 0.8
  private stepping = 1
  private stepLeg = 1
  private nextStep = 1.6
  /** So long the roof has been open while she looks at it (s). */
  private moonFor = 0
  private readonly visitorThen: Place = { x: 0, y: 1.62, z: 2.25 }

  constructor(private readonly random: () => number) { this.stand() }

  /** One beat of the wings towards the lamp, standing: its air is strongest about 0.45 s later. */
  fan(): void { if (this.standing === 'rim' && this.fanning > FAN.lasts) this.fanning = 0 }
  /** She stands beside the visitor and may be touched. */
  get beside(): boolean { return this.standing === 'rim' && this.gathering === 0 }

  /** She came for the visitor's hand, or is about to say so. */
  private get meets(): boolean { return this.act === 'offer' || this.act === 'to-rim' }

  get flying(): boolean { return this.flight !== null }
  get atHome(): boolean { return this.act === 'stump' && this.standing === 'stump' }

  begin(act: Act): void {
    if (act === this.act) return
    // From the other side of the moon nobody sees her come back.
    if (!this.visible && act !== 'gone' && act !== 'away') this.reset()
    this.act = act
    this.since = 0
    this.arrived = act === 'gone'
    this.moonFor = 0
    this.glance = 'roof'
    this.glanceEnds = 1.9
    this.nextFlutter = 0.8
    this.nextStep = 1.6
    this.touch.idle = 0
    if (act === 'gone') { this.visible = false; return }
    this.goal = act === 'stump' ? 'stump' : act === 'away' ? 'sky' : 'rim'
    if (this.flight) this.leave()
    else if (this.standing !== this.goal && this.gathering === 0) this.gathering = 1e-6
    else if (this.standing === this.goal) this.gathering = 0
  }

  private reset(): void {
    this.standing = 'stump'
    this.goal = 'stump'
    this.flight = null
    this.gathering = 0
    this.visible = true
    this.anchor = 1
    Object.assign(this.root, SPOTS.stump)
    Object.assign(this.from, SPOTS.stump)
    Object.assign(this.to, SPOTS.stump)
    for (const l of [this.pitching, this.banking, this.twisting, this.leaningX, this.leaningZ, this.slidingX, this.slidingZ, this.sinking, this.raising, this.tucking, this.rising, ...this.strokes, ...this.drags]) l.value = l.speed = 0
  }

  /** Off, from where she is and as fast as she is. */
  private leave(): void {
    const { root, speed, goal } = this
    const here: Knot = { t: 0, x: root.x, y: root.y - this.rising.value, z: root.z, yaw: root.yaw }
    if (!this.flight) speed.x = speed.y = speed.z = speed.yaw = 0
    // The feet let go of the old place and will find the new one.
    const { from, to, anchor } = this
    for (const key of ['x', 'y', 'z', 'yaw'] as const) from[key] += (to[key] - from[key]) * anchor
    this.anchor = 0
    if (goal === 'sky') this.flight = this.skyward(here)
    else {
      const end = SPOTS[goal]
      Object.assign(this.to, end)
      const far = Math.hypot(end.x - here.x, end.y - here.y, end.z - here.z)
      const T = Math.max(1.6, TIMES.glide * clamp(far / 1.6, 0.6, 1.3), far / 6)
      const yaw = near(end.yaw, here.yaw)
      const by = (t: number, way: number, down: number, hump: number, turn: number, aside: number): Knot => ({
        t: t * T, x: here.x + (end.x - here.x) * way + aside, y: here.y + (end.y - here.y) * down + hump, z: here.z + (end.z - here.z) * way, yaw: here.yaw + (yaw - here.yaw) * turn,
      })
      // Up with the beat, then a long way down, a little to the side: never straight at a face.
      this.flight = new Flight([here, by(0.20, 0.13, 0, 0.20, 0.12, -0.01), by(0.47, 0.50, 0.25, 0.27, 0.5, -0.05), by(0.77, 0.88, 0.72, 0.17, 0.88, -0.02), { t: T, ...end, yaw }],
        speed, { x: 0, y: -0.26, z: 0, yaw: 0 })
    }
    this.standing = null
    this.gathering = 0
    this.phase = -Math.PI / 2
  }

  /** Close past the right side of the face, up, out through the roof and small before the moon. */
  private skyward(here: Knot): Flight {
    const v = this.visitorThen
    const by = (t: number, x: number, y: number, z: number, yaw: number): Knot => ({ t, x: v.x + x, y: v.y + y, z: v.z + z, yaw })
    const across = Math.hypot(MOON.x, MOON.z)
    /** So far along the line to the moon, `aside` radians to the right of it. */
    const moonward = (t: number, far: number, aside: number, yaw: number): Knot => by(t,
      (MOON.x - MOON.z / across * aside) * far, MOON.y * far, (MOON.z + MOON.x / across * aside) * far, yaw)
    const high = here.y > 2
    const start = near(here.yaw, 0)
    const close: Knot[] = high ? [] : [
      by(0.9, -0.22, -0.52, -1.05, 0.95), by(1.75, 0.36, -0.50, -0.90, 1.0), by(2.6, 0.77, -0.38, -0.34, 0.55), by(3.35, 0.86, 0.16, 0.20, 0.05), by(4.2, 0.66, 1.15, 0.34, -0.6),
    ]
    const d = high ? -3.4 : 0
    return new Flight([{ ...here, yaw: start }, ...close, by(5.4 + d, 0.25, 2.65, -0.55, -1.1), moonward(6.8 + d, 5.6, 0.10, -1.35), moonward(8.6 + d, 13, 0.25, -1.5), moonward(10.6 + d, 25, 0.13, -1.55), moonward(12.8 + d, 37, 0.01, -1.55), moonward(15 + d, 49, -0.07, -1.55)],
      this.speed, { x: -1.6, y: 4.75, z: -2.8, yaw: 0 })
  }

  update(dt: number, around: Around): void {
    this.since += dt
    if (this.goal !== 'sky' || !this.flight) {
      const k = ease(4, dt)
      const { visitorThen: v } = this
      put(v, v.x + (around.visitor.x - v.x) * k, v.y + (around.visitor.y - v.y) * k, v.z + (around.visitor.z - v.z) * k)
    }
    if (this.gathering > 0) {
      this.gathering += dt
      if ((this.gathering > TIMES.gathers && around.open > 0.86) || this.gathering > TIMES.gathersMost) this.leave()
    }
    this.travel(dt)
    this.carry(dt, around)
    this.stand()
    this.tend(dt, around)
    this.finish(dt, around)
  }

  private travel(dt: number): void {
    const { flight, root } = this
    this.landed += dt
    if (!flight) return
    flight.advance(dt)
    if (flight.done && this.goal !== 'sky') {
      // The feet stop; what the body still has of speed goes into the knees.
      this.sinking.speed += this.goal === 'rim' ? 0.42 : 0.26
      this.leaningZ.speed += 0.10
      this.standing = this.goal
      this.flight = null
      this.landed = 0
      this.anchor = 1
      Object.assign(root, SPOTS[this.goal])
      Object.assign(this.from, SPOTS[this.goal])
      return
    }
    Object.assign(root, flight.at)
    Object.assign(this.speed, flight.speed)
    this.anchor = Math.max(this.anchor, smoothstep(0.35, 0.65, flight.t / flight.length))
  }

  /** Body and wings. */
  private carry(dt: number, { fright, breath, visitor, moon, felt }: Around): void {
    const { act, flight, since, root } = this
    const gather = this.gathering > 0 ? smoothstep(0, 1.1, this.gathering) : 0
    let pitch = 0
    let bank = 0
    let twist = 0
    let leanX = 0
    let leanZ = 0
    let sink = 0
    let slideX = 0
    let slideZ = 0
    let raise = 0
    let right = 0
    let left = 0
    let stiff = 2.6
    this.open = this.atHome ? null : 0.97
    this.feel = 0
    let trembling = 0
    if (flight) {
      const t = flight.t
      if (this.goal === 'sky') {
        // Evenly, and yet no beat quite like the one before.
        this.phase += dt * 2 * Math.PI * (0.98 - 0.16 * smoothstep(5, 9, t)) * (1 + 0.07 * wander(t * 0.7, 61))
        const p = this.phase + 0.38 * Math.sin(this.phase)
        const strong = 0.80 * (1 + 0.08 * wander(t * 0.9, 62)) * (1 - 0.18 * smoothstep(6, 10, t))
        // On the visitor's side the wing is drawn back until she is past.
        const past = root.y - this.visitorThen.y > 0.4 ? 1 : 0
        this.held += (1 - past - this.held) * ease(past ? 2.2 : 5, dt)
        right = (0.02 - 0.45 * this.held * smoothstep(1.6, 0.2, t)) + strong * Math.sin(p) * (1 - 0.35 * this.held)
        left = -1.02 * this.held + strong * Math.sin(p + 0.08) * (1 - 0.72 * this.held)
        raise = 0.30 * this.held + 0.06
        stiff = 13
        pitch = keyed(t, [[0, 0.2], [1.2, 0.42], [2.8, 0.30], [4, 0.08], [6, 0.45], [9, 0.75]])
        bank = clamp(-flight.speed.yaw * 0.42, -0.5, 0.5)
        this.feel = -0.25
      } else {
        const u = t / flight.length
        right = left = keyed(u, [[0, -0.62], [0.17, 0.72], [0.40, 0.04], [0.62, -0.10], ...this.goal === 'rim' ? [[0.80, -0.62], [1, -0.98]] as const : [[0.80, -0.42], [1, -0.12]] as const])
        // The tails must clear water, rim and ring: low over them they are held back.
        raise = this.goal === 'rim' ? keyed(u, [[0, 0.24], [0.28, 0.10], [0.62, 0.74], [1, 0.86]]) : keyed(u, [[0, 0.82], [0.34, 0.50], [0.75, 0.34], [1, 0.26]])
        pitch = keyed(u, [[0, 0.16], [0.22, 0.36], [0.55, 0.24], [0.82, -0.12], [1, 0.04]])
        bank = clamp(-flight.speed.yaw * 0.25, -0.25, 0.25)
        stiff = 11
        this.feel = 0.1
      }
    } else if (gather > 0) {
      // Knees down, wings up behind her, the head low over the edge: then all at once.
      const spring = smoothstep(0.55, 1.4, this.gathering)
      sink = 0.075 * gather
      leanZ = 0.05 * gather
      pitch = 0.10 * gather
      right = left = (this.standing === 'rim' ? -0.95 : 0) - (this.standing === 'rim' ? 0.05 : 0.62) * spring
      raise = this.standing === 'rim' ? 0.80 : 0.28 * gather
      stiff = 4
      trembling = 0.35 * smoothstep(0.1, 0.5, this.gathering) * smoothstep(1.5, 1.1, this.gathering)
    } else if (this.standing === 'rim') {
      // At rest on the stand: half folded, drawn back over the water like a moth that may still be going to fly.
      right = left = -1.02 + 0.022 * breath + 0.03 * wander(since * 0.23, 63)
      raise = 0.72
      this.open = 0.86
      sink = 0.012
      const { touch } = this
      // She waits drawn back, all of her in one view. Only for the touch she comes over the edge: slowly, low, a hand's
      // breadth at a time, and never so near that she would stand over somebody.
      let comes = 0
      if (this.meets) comes = touch.soon && touch.phase === 'looking' ? 0.72 : touch.phase === 'looking' ? 0.30 * smoothstep(0.3, 1.1, touch.since) : touch.phase === 'hesitating' ? (touch.soon ? 1 : 0.72) : touch.phase === 'reaching' || touch.phase === 'resting' ? 1 : 0
      slideZ = -BACK * (1 - comes)
      sink = 0.012 + 0.03 * (1 - comes)
      if (comes > 0) {
        const hip = this.hips[touch.side]
        const wx = touch.aim.x - hip.x
        const wz = touch.aim.z - hip.z
        const down = hip.y - touch.aim.y
        const over = Math.hypot(wx, wz) || 1
        const crouch = clamp(down - 0.12, 0, TOUCH.crouches)
        const leg = 0.44
        const comfortable = Math.sqrt(Math.max(0.01, leg * leg - (down - crouch) ** 2))
        // A palm close before her breast she reaches from where she sits: coming over the edge she would push it away.
        if (!touch.lamp) slideZ = -BACK * (1 - comes * smoothstep(0.30, 0.46, Math.hypot(over + BACK, down - crouch)))
        const s = Math.sin(root.yaw)
        const c = Math.cos(root.yaw)
        const x = (wx * c - wz * s) / over
        const z = (wx * s + wz * c) / over
        let come = comes * clamp(over - comfortable, 0, TOUCH.comes)
        // Where her face would be then.
        const ahead = root.x + 0.2 * s + wx / over * come * 1.15 - visitor.x
        const near = root.z + 0.2 * c + wz / over * come * 1.15 - visitor.z
        const above = root.y + 0.855 - crouch - visitor.y
        const gap = Math.hypot(ahead, near, above)
        if (gap < FACE) come = Math.max(0, come - (FACE - gap))
        slideX += x * come * 0.88
        slideZ += z * come * 0.88
        leanX = x * come * 0.12 / 0.6
        leanZ = z * come * 0.12 / 0.6 + 0.015 * comes
        sink += comes * crouch
        twist = comes * clamp(Math.atan2(x, Math.max(0.15, z)) * 0.30, -0.2, 0.2)
      }
      leanZ -= 0.10 * touch.flinch
      if (touch.flinch > 0.05) this.feel = -0.5 * touch.flinch
      if (act === 'restless') ({ right, left, leanX, leanZ, sink, twist, raise, trembling } = this.fidget(dt, right, 1 - 0.85 * Math.max(felt?.calm ?? 0, felt?.still ?? 0)))
      else if (act === 'stay') {
        const rest = smoothstep(4.4, 6.8, this.moonFor)
        const up = this.moonFor > 0 ? smoothstep(0, 2.2, this.moonFor) * (1 - rest) : 0.35 * smoothstep(0, 1.5, since) * (moon > 0.02 ? 1 : 0.4)
        // Ready to go: she rises on her legs, the wings open to the cold air. Then she lets it be, and sits down.
        const ready = up * smoothstep(0.8, 2.6, this.moonFor)
        leanZ = -0.085 * up + 0.035 * rest
        sink = 0.040 - 0.030 * ready + 0.050 * rest
        right = left = -1.02 + 0.46 * ready - 0.20 * rest + 0.02 * breath
        raise = 0.72 + 0.22 * ready + 0.04 * rest
        this.open = 0.86 + 0.1 * ready - 0.04 * rest
        twist = -0.16 * up + 0.36 * rest
        this.feel = 0.35 * up - 0.12 * rest
        stiff = 1.7
      }
      this.fanning += dt
      if (this.fanning < FAN.lasts) {
        const t = this.fanning
        const beat = t < FAN.back ? -0.10 * smoothstep(0, FAN.back, t) : -0.10 + 0.66 * smoothstep(FAN.back, FAN.down, t) - 0.56 * smoothstep(FAN.down + 0.1, FAN.lasts, t)
        right += beat
        left += beat
        stiff = t < FAN.down + 0.2 ? 13 : 5
      }
      right -= 0.1 * fright
      left -= 0.1 * fright
      // Settling after the landing takes its time.
      if (this.landed < 1.5) stiff = 3.2
    }
    if (this.standing === 'stump' && this.landed < 4) raise = Math.max(raise, 0.24 * (1 - smoothstep(1, 4, this.landed)))
    this.shiver = trembling
    this.pitch = this.pitching.follow(pitch, dt)
    this.bank = this.banking.follow(bank, dt)
    this.twist = this.twisting.follow(twist, dt)
    this.leanX = this.leaningX.follow(leanX, dt) + (felt?.leanX ?? 0)
    this.leanZ = this.leaningZ.follow(leanZ, dt, this.touch.flinch > 0.3 ? 5 : 2.4) + (felt?.leanZ ?? 0)
    this.sink = this.sinking.follow(sink, dt) + (felt?.sink ?? 0)
    const over = this.meets && this.touch.soon && this.touch.phase !== 'waiting' && this.touch.phase !== 'drawing-back' ? 2.3 : 1.7
    this.slideX = this.slidingX.follow(slideX, dt, this.touch.flinch > 0.3 ? 4 : over)
    this.slideZ = this.slidingZ.follow(slideZ, dt, this.touch.flinch > 0.3 ? 4 : over)
    this.raise = this.raising.follow(raise, dt, flight ? 8 : 3)
    let push = 0
    for (const side of [0, 1] as const) {
      const stroke = this.strokes[side]
      this.beat[side] = stroke.follow(side === 0 ? right : left, dt, stiff)
      this.drag[side] = this.drags[side].follow(clamp(stroke.speed * 0.135, -0.62, 0.62), dt)
      push += stroke.speed / 2
    }
    // What the wings push down lifts the body: it follows their real speed, so both always belong together.
    const air = this.tuck
    this.rising.speed += push * 0.62 * air * dt
    this.rising.follow(0, dt, 3 + 4 * (1 - air))
    if (flight) root.y += this.rising.value
    else if (Math.abs(this.rising.value) > 1e-6) { this.sinking.value -= this.rising.value; this.sinking.speed -= this.rising.speed; this.rising.value = this.rising.speed = 0; this.sink = this.sinking.value + (felt?.sink ?? 0) }
    const close = 1 - smoothstep(4, 9, Math.hypot(root.x, root.z) + Math.max(0, root.y - 2.5))
    const stir = Math.min(1, Math.abs(push) * 0.30 * close + this.shiver * 0.4)
    this.gust += (stir - this.gust) * ease(stir > this.gust ? 6 : 1.2, dt)
    if (Math.hypot(root.x - visitor.x, root.y - visitor.y, root.z - visitor.z) > LAST) this.visible = false
  }

  /** She wants out and does not know how. */
  private fidget(dt: number, rest: number, free: number): { right: number; left: number; leanX: number; leanZ: number; sink: number; twist: number; raise: number; trembling: number } {
    const t = this.since
    if (t > this.nextFlutter) {
      this.flutter = 0.9 + this.random() * 0.5
      this.nextFlutter = t + 2.3 + this.random() * 2.2
    }
    this.flutter = Math.max(0, this.flutter - dt)
    if (t > this.nextStep) {
      this.stepping = 0
      this.stepLeg = this.stepLeg === 1 ? 3 : this.stepLeg === 3 ? 0 : this.stepLeg === 0 ? 2 : 1
      this.nextStep = t + (this.random() < 0.5 ? 0.62 : 2.0 + this.random() * 1.6)
    }
    this.stepping = Math.min(1, this.stepping + dt / 0.5)
    if (t > this.glanceEnds) {
      const next = this.glance === 'visitor' ? 'wheel' : this.glance === 'roof' ? 'wheel' : this.lastGlance === 'visitor' ? 'roof' : 'visitor'
      this.lastGlance = this.glance
      this.glance = next
      this.glanceEnds = t + (next === 'wheel' ? 2.6 : next === 'visitor' ? 1.3 : 1.9) * (0.85 + 0.4 * this.random())
    }
    // Under a hand she forgets it for a while.
    const wants = smoothstep(0, 1.2, t) * free
    const beating = smoothstep(0, 0.25, this.flutter) * wants
    this.phase += dt * 2 * Math.PI * 2.1
    const stroke = 0.17 * beating * Math.sin(this.phase)
    const step = Math.sin(Math.PI * this.stepping) * wants
    const roof = this.glance === 'roof' ? 1 : 0
    // The head tips back; the antennae do not, or they would lie in the wings.
    this.feel = (0.16 - 0.10 * roof) * wants
    this.open = 0.88 + 0.06 * beating
    return {
      right: rest + 0.06 * wants + stroke, left: rest + 0.06 * wants + stroke * 0.92,
      leanX: step * (this.stepLeg < 2 ? 0.035 : -0.035), leanZ: -0.05 * roof * wants, sink: 0.036 - 0.016 * wants - 0.012 * beating,
      twist: this.glance === 'wheel' ? -0.3 : 0, raise: 0.76, trembling: (0.16 + 0.34 * beating) * wants,
    }
  }

  /** Where the feet stand; between two places they change over in the air. */
  private stand(): void {
    const { from, to, anchor, feet } = this
    for (let i = 0; i < LEGS.length; i++) {
      const tip = (LEGS[i] as (typeof LEGS)[number])[3]
      const a = inHouse(from, tip.x, tip.y - FEET_AT, tip.z, this.spots[0])
      const b = inHouse(to, tip.x, tip.y - FEET_AT, tip.z, this.spots[1])
      const foot = put(feet[i] as Place, a.x + (b.x - a.x) * anchor, a.y + (b.y - a.y) * anchor, a.z + (b.z - a.z) * anchor)
      if (this.stepping < 1 && this.stepLeg === i && this.standing === 'rim') foot.y += 0.038 * Math.sin(Math.PI * this.stepping) ** 2
    }
  }

  /** The foreleg that reaches out, the hanging feet, the heart. */
  private tend(dt: number, { palm, lamp, felt: feeling }: Around): void {
    const { touch, flight, root } = this
    const air = flight ? smoothstep(0.03, 0.16, flight.t / Math.min(flight.length, 4)) * (this.goal === 'sky' ? 1 : 1 - smoothstep(0.80, 0.97, flight.t / flight.length)) : 0
    this.tuck = this.tucking.follow(air, dt)
    if (air === 0 && this.tuck < 1e-4) this.tuck = 0
    for (const side of [0, 1] as const) {
      const foot = this.feet[REACHING[side]] as Place
      put(this.spots[side], foot.x, foot.y, foot.z)
      const hip = (LEGS[REACHING[side]] as (typeof LEGS)[number])[0]
      inHouse(root, hip.x, hip.y - FEET_AT, hip.z, this.hips[side])
      inHouse(root, hip.x + this.slideX + this.leanX * 0.6, hip.y - FEET_AT - this.sink - Math.abs(this.leanZ) * 0.1, hip.z + this.slideZ + this.leanZ * 0.6, this.now[side], this.twist)
    }
    // Only an offer that nobody answers makes her impatient.
    if (this.act !== 'offer') touch.idle = 0
    touch.update(dt, this.meets && this.standing === 'rim' && this.landed > TIMES.sees, { palm, lamp, hip: side => this.hips[side], now: side => this.now[side], home: side => this.spots[side] })
    const foot = this.feet[REACHING[touch.side]] as Place
    if (touch.share > 0) put(foot, touch.foot.x, touch.foot.y, touch.foot.z)
    this.flat = clamp(touch.share)
    if (feeling) for (let i = 0; i < this.feet.length; i++) {
      const grip = feeling.grip[i as 0]
      if (grip <= 0) continue
      const claws = this.feet[i] as Place
      const finger = feeling.fingers[i] as Place
      const dx = finger.x - claws.x
      const dy = finger.y + 0.010 - claws.y
      const dz = finger.z - claws.z
      const k = grip * Math.min(1, FEEL.holds / (Math.hypot(dx, dy, dz) || 1))
      put(claws, claws.x + dx * k, claws.y + dy * k, claws.z + dz * k)
    }
    // Two soft knocks, then a long rest. It begins a moment after the foot has come to lie.
    const felt = touch.phase === 'resting' ? smoothstep(0.3, 1.6, touch.resting) : 0
    this.pulse = felt > 0 ? (this.pulse + dt * (0.92 - 0.14 * smoothstep(2, 12, touch.resting))) % 1 : 0
    const knock = (at: number, wide: number): number => Math.exp(-(((this.pulse - at) / wide) ** 2))
    this.heart = felt * Math.min(1, knock(0.16, 0.055) + 0.62 * knock(0.44, 0.065))
  }

  /** What she looks at, and whether the act has come to its end. */
  private finish(dt: number, { visitor, lamp, moon, look: told }: Around): void {
    const { act, look, since, touch, root } = this
    const at = (p: Place): Place => put(look, p.x, p.y, p.z)
    const roof = (): Place => put(look, ROOF.x, ROOF.y, ROOF.z)
    this.gaze = null
    if (this.flight && this.goal === 'sky') {
      const s = this.flight.speed
      this.gaze = put(look, root.x + s.x * 3, root.y + 0.9 + s.y * 3, root.z + s.z * 3)
    } else if (this.gathering > 0 || this.flight) this.gaze = this.goal === 'sky' ? roof() : this.goal === 'rim' ? put(look, SPOTS.rim.x + 0.2, 1.45, SPOTS.rim.z + 0.55) : at(visitor)
    else if (this.standing === 'rim') {
      if (act === 'offer' || (this.meets && touch.phase !== 'waiting')) {
        const { phase, resting } = touch
        if (phase === 'waiting') this.gaze = touch.flinch > 0.25 ? at(touch.aim) : at(since % 9 < 5.5 ? visitor : lamp)
        else if (phase === 'resting') this.gaze = resting < 1.5 || (resting > 5.2 && resting % 7 < 1.6) ? at(touch.aim) : at(visitor)
        else this.gaze = at(touch.aim)
      } else if (act === 'restless') this.gaze = this.glance === 'roof' ? roof() : at(this.glance === 'wheel' ? WHEEL : visitor)
      else if (act === 'stay') this.gaze = this.moonFor > 5.9 ? at(lamp) : roof()
      else this.gaze = at(visitor)
      if (told) this.gaze = at(told)
    }
    this.looked = told && this.standing === 'rim' && this.gathering === 0 ? 1 : 0
    switch (act) {
      case 'stump': this.arrived = this.standing === 'stump' && this.landed > TIMES.lands; break
      case 'to-rim': this.arrived = this.standing === 'rim' && this.landed > TIMES.lands; break
      case 'offer': this.arrived = this.arrived || touch.resting >= 6 || since > TIMES.offers; break
      case 'restless': this.arrived = this.standing === 'rim' && since > 6; break
      case 'stay': this.arrived = this.moonFor > TIMES.settles; break
      case 'away': this.arrived = this.goal === 'sky' && this.flight !== null && this.flight.done; break
      case 'gone': this.arrived = true
    }
    if (act === 'stay' && this.standing === 'rim' && (moon > 0.85 || this.moonFor > 0 || since > TIMES.noMoon)) this.moonFor += dt
  }
}
