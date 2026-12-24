import { clamp, ease, smoothstep } from '../core/noise'
import { Limb } from './limb'
import type { Contact, Meeting } from './meeting'
import type { Place } from './places'

export const FEEL = {
  /** At the first touch she holds still for so long (s). */
  still: 0.8,
  /** Stroked for so long she turns her head into the hand (s). */
  stroked: 2.4,
  /** A hand that comes, or strikes about in her fur, faster than this is rough (m/s). */
  rough: 1.0, hits: 1.5,
  /** After that she keeps away for so long, and then trusts again (s). */
  waits: 2.6,
  /** So near a hand is noticed (m from her skin) that has been slow for so long (s). */
  near: 0.42, slow: 0.3,
  /** An antenna curls away for so long, and then feels the finger for so long (s). */
  curls: 0.75, feels: 4,
  /** Farther from where it stood no foot goes along with a finger (m). */
  holds: 0.06,
} as const

/** What she must know besides the hands. */
export interface Situation {
  /** She stands beside the visitor: only then her body answers. */
  may: boolean
  /** The hand that her foot is on its way to or lies on, or null. */
  given: 0 | 1 | null
  /** 0..1: her foot is on something, so her body must not go far. */
  bound: number
  yaw: number
  visitor: Place
  /** Where her claws are: left fore, left middle, right fore, right middle. */
  feet: readonly Place[]
}

/** What touch does to her. Everything here is added to what the act does and goes back to nothing by itself. */
export class Feeling {
  /** 0..1: she is at ease under a hand; breath, antennae and the trembling follow. */
  calm = 0
  /** The low warm trembling, heard and felt, 0..1; and how much each hand (left, right) feels of it. */
  purr = 0
  readonly felt: [number, number] = [0, 0]
  /** 0..1: she holds still. */
  still = 0
  /** 0..1: her head goes into the hand, which is at `hand`; and 0..1: she only offers her brow to it. */
  nuzzle = 0
  invite = 0
  readonly hand: Place = { x: 0, y: 0, z: 0 }
  /** 0..1: away from a finger at her eye, to the other side of it; from a rough hand. */
  shy = 0
  shySide = 1
  recoil = 0
  /** Of the body, in her own frame (m at the shoulders), and lower (m). */
  leanX = 0
  leanZ = 0
  sink = 0
  /** Left and right antenna: curled away; reaching for `goals`. */
  readonly curl: [number, number] = [0, 0]
  readonly reach: [number, number] = [0, 0]
  readonly goals: readonly [Place, Place] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]
  /** Each foot: how firmly it is closed round a finger, and where that is. */
  readonly grip: [number, number, number, number] = [0, 0, 0, 0]
  readonly fingers: readonly Place[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0 }))
  /** 0..1: a wing is touched. */
  shiver = 0
  /** The dust of her wings on the left and the right hand, 0..1. It stays. */
  readonly dusted: [number, number] = [0, 0]
  /** Goes up by one with every new touch in her fur, at `hand`; for the sound. */
  touches = 0
  /** Is any hand at her body? */
  get touched(): boolean { return this.held > 0 }

  private held = 0
  private strokedFor = 0
  private away = 0
  private eyeFor = 0
  private loose = 9
  private readonly curls: [number, number] = [0, 0]
  private readonly knows: [number, number] = [0, 0]
  private readonly gripped: [boolean, boolean, boolean, boolean] = [false, false, false, false]
  private readonly holding: [number, number, number, number] = [0, 0, 0, 0]
  private readonly limbs = {
    calm: new Limb(0, 1.5, 1), purr: new Limb(0, 1.9, 1), still: new Limb(0, 9, 1), nuzzle: new Limb(0, 1.7, 1), invite: new Limb(0, 2, 1), shy: new Limb(0, 4.5, 1), recoil: new Limb(0, 6, 0.9),
    x: new Limb(0, 2.1, 1), z: new Limb(0, 2.1, 1), sink: new Limb(0, 2, 1), giveX: new Limb(0, 11, 1), giveZ: new Limb(0, 11, 1), shiver: new Limb(0, 9, 1),
  }
  private readonly curling = [new Limb(0, 8, 0.9), new Limb(0, 8, 0.9)] as const
  private readonly reaching = [new Limb(0, 2.6, 1), new Limb(0, 2.6, 1)] as const
  private readonly closing = [0, 1, 2, 3].map(() => new Limb(0, 5, 1))

  update(dt: number, meeting: Meeting, now: Situation): void {
    if (dt <= 0) return
    const { contacts, off, body } = meeting
    const { limbs, hand } = this
    const s = Math.sin(now.yaw)
    const c = Math.cos(now.yaw)
    let soft: Contact | null = null
    let which: 0 | 1 = 0
    let eye: Contact | null = null
    let comes: Contact | null = null
    let nearest: number = FEEL.near
    let hit = 0
    let wing = 0
    let giveX = 0
    let giveZ = 0
    for (const side of [0, 1] as const) {
      const k = contacts[side]
      if (!k.seen) continue
      const other = side === now.given
      if (k.part === 'eye') eye = k
      else if (k.part && !other && (!soft || k.gap < soft.gap)) { soft = k; which = side }
      if (!other && (k.part || k.feeler !== null || k.wing !== null) && (k.towards > FEEL.rough || k.speed > FEEL.hits)) hit = 1
      if (k.wing !== null) { wing = 1; this.dusted[side] = Math.min(1, this.dusted[side] + dt * (0.12 + 0.9 * Math.min(k.speed, 0.5))) }
      if (!k.part && !other && k.slowFor > FEEL.slow && k.gap < nearest) { nearest = k.gap; comes = k }
      // Where the real hand goes on into her, she gives way a little; the shown one stays outside (Meeting).
      const push = off[side]
      const deep = push.length()
      if (deep > 1e-4) { const g = Math.min(0.05, deep * 0.45) / deep; giveX -= (push.x * c - push.z * s) * g; giveZ -= (push.x * s + push.z * c) * g }
    }
    if (hit) { this.away = FEEL.waits; this.strokedFor = 0 }
    this.away = Math.max(0, this.away - dt)
    const trusts = this.away === 0
    this.eyeFor = eye ? this.eyeFor + dt : Math.max(0, this.eyeFor - dt * 0.8)
    if (eye) this.shySide = eye.side

    // Fingers that lose her for a moment, as in a stroke, are still the same touch.
    if (soft) {
      if (this.held === 0) this.touches++
      this.loose = 0
      this.held += dt
      const k = ease(this.held < 0.1 ? 60 : 7, dt)
      hand.x += (soft.at.x - hand.x) * k
      hand.y += (soft.at.y - hand.y) * k
      hand.z += (soft.at.z - hand.z) * k
      const moves = soft.speed > 0.025 && soft.speed < 0.6
      this.strokedFor = clamp(this.strokedFor + dt * (moves ? 1 : -0.25), 0, 6)
    } else {
      this.loose += dt
      if (this.loose > 0.9) this.held = 0
      this.strokedFor = Math.max(0, this.strokedFor - dt * 0.8)
      if (comes && this.held === 0) {
        const k = ease(this.invite < 0.05 ? 60 : 5, dt)
        hand.x += (comes.palm.x - hand.x) * k
        hand.y += (comes.palm.y - hand.y) * k
        hand.z += (comes.palm.z - hand.z) * k
      }
    }
    const at = this.held > 0 && trusts
    const eased = at && this.held > FEEL.still
    this.still = limbs.still.follow(at && !eased ? 1 : 0, dt)
    this.calm = clamp(limbs.calm.follow(eased ? 1 : 0, dt))
    this.purr = clamp(limbs.purr.follow(eased && this.held > 1.5 ? 0.55 + 0.45 * smoothstep(0.5, 3, this.strokedFor) : 0, dt, eased ? 1.3 : 2.6))
    for (const side of [0, 1] as const) this.felt[side] += ((soft && side === which || contacts[side].part && contacts[side].part !== 'eye' ? this.purr : 0) - this.felt[side]) * ease(9, dt)
    const { may, bound } = now
    this.nuzzle = clamp(limbs.nuzzle.follow(may && eased ? smoothstep(FEEL.stroked - 0.6, FEEL.stroked + 0.8, this.strokedFor) : 0, dt))
    this.invite = clamp(limbs.invite.follow(may && comes && trusts && !eye && this.held === 0 && now.given === null ? smoothstep(FEEL.near, FEEL.near * 0.62, nearest) : 0, dt))
    // A finger at the eye: away from it at once, and not for long.
    this.shy = clamp(limbs.shy.follow(may && eye ? 1 - 0.55 * smoothstep(2, 5, this.eyeFor) : 0, dt, eye ? 5 : 1.8))
    this.recoil = clamp(limbs.recoil.follow(may ? smoothstep(0.7, 1.4, this.away) : 0, dt, this.away > 1.4 ? 6 : 1.7))

    this.move(dt, now, eased, giveX, giveZ, s, c, body.head)
    this.shiver = Math.max(0, limbs.shiver.follow(wing * 0.75, dt, wing ? 9 : 3.2)) + 0.05 * this.purr
    this.antennae(dt, contacts, comes, now, trusts, body.feelers)
    this.toes(dt, contacts, now, trusts, bound)
  }

  /** Towards the hand, away from it, and lower for one that comes from below. */
  private move(dt: number, now: Situation, eased: boolean, giveX: number, giveZ: number, s: number, c: number, head: Place): void {
    const { limbs, hand } = this
    let x = 0
    let z = 0
    let sink = 0
    if (now.may) {
      const dx = hand.x - head.x
      const dz = hand.z - head.z
      const far = Math.hypot(dx, dz) || 1
      const hx = (dx * c - dz * s) / far
      const hz = Math.max(0.2, (dx * s + dz * c) / far)
      // Never so far that her face would be in another's.
      const gap = Math.hypot(head.x - now.visitor.x, head.y - now.visitor.y, head.z - now.visitor.z) - 0.13
      const room = smoothstep(0.42, 0.56, gap)
      const to = Math.max(eased ? 1 : 0, this.invite * 0.9) * room * (1 - 0.7 * now.bound)
      x = hx * 0.050 * to
      z = hz * 0.050 * to
      sink = to * clamp((head.y - 0.06 - hand.y) * 0.32, 0, 0.055) * (1 - now.bound)
      const back = Math.max(this.recoil * 0.105, this.shy * 0.055) * (1 - 0.6 * now.bound)
      x -= hx * back * 0.5
      z -= back
      const most = 1 - 0.6 * now.bound
      this.leanX = limbs.x.follow(x, dt, back > 0.02 ? 4.5 : 2.1) + limbs.giveX.follow(clamp(giveX, -0.05, 0.05) * most, dt)
      this.leanZ = limbs.z.follow(z, dt, back > 0.02 ? 4.5 : 2.1) + limbs.giveZ.follow(clamp(giveZ, -0.05, 0.05) * most, dt)
      this.sink = limbs.sink.follow(sink, dt)
      return
    }
    this.leanX = limbs.x.follow(0, dt) + limbs.giveX.follow(0, dt, 5)
    this.leanZ = limbs.z.follow(0, dt) + limbs.giveZ.follow(0, dt, 5)
    this.sink = limbs.sink.follow(0, dt)
  }

  /** Touched, it springs back; then it comes again and wants to know what that was. */
  private antennae(dt: number, contacts: readonly [Contact, Contact], comes: Contact | null, now: Situation, trusts: boolean, feelers: readonly (readonly Place[])[]): void {
    const near = (p: Place, s: 0 | 1): number => { const root = feelers[s]?.[0] as Place; return Math.hypot(p.x - root.x, p.y - root.y, p.z - root.z) }
    for (const s of [0, 1] as const) {
      let by: Contact | null = null
      for (const k of contacts) if (k.seen && k.feeler === s) by = k
      this.knows[s] = Math.max(0, this.knows[s] - dt)
      if (by && this.curls[s] === 0 && this.knows[s] === 0) { this.curls[s] = FEEL.curls; this.knows[s] = FEEL.curls + FEEL.feels }
      this.curls[s] = Math.max(0, this.curls[s] - dt)
      const curled = this.curls[s] > 0 || !trusts
      this.curl[s] = (this.curling[s] as Limb).follow(curled ? 1 : 0, dt, curled ? 9 : 2.4)
      const wants = by ?? (this.knows[s] > 0 ? contacts.find(k => k.seen && !k.part && near(k.tips[1], s) < 0.75) ?? null : null) ?? (comes && near(comes.tips[1], s) <= near(comes.tips[1], 1 - s as 0 | 1) ? comes : null)
      const goal = this.goals[s]
      if (wants) {
        const k = ease(this.reach[s] < 0.03 ? 60 : 6, dt)
        goal.x += (wants.tips[1].x - goal.x) * k
        goal.y += (wants.tips[1].y - goal.y) * k
        goal.z += (wants.tips[1].z - goal.z) * k
      }
      this.reach[s] = clamp((this.reaching[s] as Limb).follow(now.may && trusts && wants && !curled && this.held === 0 ? 1 : 0, dt))
    }
  }

  /** A foot closes softly round a finger that stays with it, and goes with it a little way. */
  private toes(dt: number, contacts: readonly [Contact, Contact], now: Situation, trusts: boolean, bound: number): void {
    now.feet.forEach((foot, i) => {
      const finger = this.fingers[i] as Place
      let best = this.gripped[i as 0] ? 0.10 : 0.05
      let tip: Place | null = null
      for (const side of [0, 1] as const) {
        const k = contacts[side]
        if (!k.seen || side === now.given || !trusts || k.speed > 0.6) continue
        for (const t of k.tips) {
          const d = Math.hypot(t.x - foot.x, t.y - foot.y, t.z - foot.z)
          if (d < best) { best = d; tip = t }
        }
      }
      if (!now.may || (bound > 0.02 && i % 2 === 0)) tip = null
      this.holding[i as 0] = tip ? this.holding[i as 0] + dt : 0
      this.gripped[i as 0] = this.holding[i as 0] > 0.12
      if (tip) {
        const k = ease(this.grip[i as 0] < 0.02 ? 60 : 9, dt)
        finger.x += (tip.x - finger.x) * k
        finger.y += (tip.y - finger.y) * k
        finger.z += (tip.z - finger.z) * k
      }
      this.grip[i as 0] = clamp((this.closing[i] as Limb).follow(this.gripped[i as 0] ? 1 : 0, dt, this.gripped[i as 0] ? 5 : 3))
    })
  }
}
