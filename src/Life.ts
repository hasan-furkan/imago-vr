import { toLamp, type Hand, type Place } from './core/grab'
import { HangingLamp, LAMP } from './core/lamp'
import { RULES, type BareHands, type Senses } from './core/mind'
import { ease } from './core/noise'
import type { Palm } from './core/palm'
import { Signs } from './core/signs'
import { STEPS, Story, type Heard, type StoryStep } from './core/story'
import { Flame, Mind, Roof } from './parts'
import { WHEEL, toWheel } from './roof/roof'

/** Where the visitor stands: at the edge of the pool, looking at her. */
export const VISITOR = { x: 0, y: 1.62, z: 2.25 } as const

/** From her middle to the lamp's axis at least (m): her body, half folded wings, and the lamp's own size. */
export const HER_ROOM = 0.4

/** From the visitor's eyes to the flame: nearer than `near` they may blow at it, until it is farther than `far` (m). */
export const FACE = { near: 0.58, far: 0.66 } as const

/** What the visitor does besides carrying the lamp. Whatever is left out is not done. */
export interface Doing {
  /** Hands that are free for the wheel, left and right. */
  hands?: readonly (Hand | null)[]
  /** The open palm that is held out to her. */
  palm?: Palm | null
  /** Both hands, left and right, whatever they do; null: not seen, or it holds the lamp or the wheel. */
  bare?: BareHands
  /** Breath, 0..1; and what may be the beginning of one. */
  blow?: number
  stir?: number
  /** False: no breath can be heard, so the hand round the glass is named, too. */
  hears?: boolean
  /** A hand closed round the flame, 0..1. */
  cupped?: number
}
const NOTHING: Doing = {}
const NO_HANDS: BareHands = [null, null]

/** Everything that happens, in numbers. World draws it; the tests live through it without a picture. */
export class Life {
  readonly lamp = new HangingLamp()
  readonly story = new Story()
  readonly roof = new Roof()
  readonly flame = new Flame()
  readonly signs = new Signs()
  readonly mind: Mind
  time = 0
  /** From the visitor's eyes to the flame (m), and whether a breath may come: the lamp is held near the face, or it is time for it. */
  face = 9
  private near = false
  get listens(): boolean { return this.flame.alive > 0.01 && (this.near || this.story.step === 'choice' || this.story.step === 'dark') }
  private readonly senses: Senses = { lamp: { x: 0, y: 0, z: 0 }, lift: 0, speed: 0, held: false, visitor: VISITOR }
  private readonly heard: Heard = { open: false, opening: false, high: false, arrived: false, resting: 0, roof: 0, worked: 0, alive: 1, blow: 0 }

  constructor(random?: () => number) { this.mind = new Mind(random) }

  /** `hand`: where the handle is carried to, or null. */
  think(dt: number, visitor: Place, hand: Place | null, twist?: number, doing: Doing = NOTHING): void {
    this.time += dt
    const { lamp, mind, story, roof, flame, senses, heard } = this
    // Beside the visitor she takes room, slowly, so that nothing is pushed.
    const stands = story.act !== 'stump' && story.act !== 'away' && story.act !== 'gone'
    lamp.clear.x = mind.root.x
    lamp.clear.z = mind.root.z
    lamp.clear.r += ((stands ? HER_ROOM : 0) - lamp.clear.r) * ease(stands ? 1.2 : 4, dt)
    // The iron itself; and room for the hand that turns it, when it is time for that.
    Object.assign(lamp.iron, { x: WHEEL.x, z: WHEEL.z })
    lamp.iron.r += ((stands ? 0.31 : 0.2) - lamp.iron.r) * ease(1.2, dt)
    Object.assign(lamp.body, { x: visitor.x, z: visitor.z })
    lamp.body.r = hand ? 0 : lamp.body.r + (0.28 - lamp.body.r) * ease(1.5, dt)
    if (hand) lamp.carry(dt, hand.x, hand.y, hand.z)
    else lamp.hang(dt)
    if (twist !== undefined) lamp.twist = twist

    heard.open = mind.step === 'open'
    heard.opening = mind.step === 'opening' || mind.step === 'open' || mind.step === 'drawn-in'
    heard.high = lamp.lift > RULES.high
    heard.arrived = mind.arrived
    heard.resting = mind.resting
    heard.roof = roof.open
    heard.worked = roof.worked
    heard.alive = flame.alive
    heard.blow = doing.blow ?? 0
    story.update(dt, heard)

    if (story.slip > 0 || story.creaks) roof.nudge(story.slip)
    roof.update(dt, doing.hands ?? [], story.step === 'wheel')
    this.face = Math.hypot(lamp.x - visitor.x, lamp.y - LAMP.flame - visitor.y, lamp.z - visitor.z)
    this.near = this.face < (this.near ? FACE.far : FACE.near)
    // From farther away a breath only bends it, but in its own step. Until it is time a hand round it only hides it.
    const blow = (doing.blow ?? 0) * (this.near || story.step === 'dark' ? 1 : 0.3)
    const stir = this.near || story.step === 'dark' ? doing.stir ?? 0 : 0
    flame.update(dt, blow, story.step === 'dark' ? doing.cupped ?? 0 : 0, story.draught, this.signs.gust, Math.max(this.signs.shy, stir * 0.5), story.mayGoOut)
    this.sign(dt, visitor, blow)

    if (story.tugged) lamp.tug(visitor)
    // Waking by herself she turns to the visitor's face, and does as if the lamp were up.
    const { alone } = story
    senses.lamp.x = lamp.x + (visitor.x - lamp.x) * alone
    senses.lamp.y = lamp.y - LAMP.flame + (visitor.y - lamp.y + LAMP.flame) * alone
    senses.lamp.z = lamp.z + (visitor.z - lamp.z) * alone
    senses.lift = Math.max(lamp.lift, alone * 0.85)
    senses.speed = lamp.speed
    senses.held = lamp.held
    senses.visitor = visitor
    mind.palm = doing.palm ?? null
    mind.bare = doing.bare ?? NO_HANDS
    mind.moon = roof.open
    mind.act(story.act)
    mind.update(dt, senses)
    // By herself she opens only half. The limbs behind these numbers go on as they were, so nothing jumps.
    for (const side of [0, 1] as const) mind.open[side] *= 1 - 0.45 * alone
  }

  /** What the scene tells without words, and what bends the flame which way. */
  private sign(dt: number, visitor: Place, blow: number): void {
    const { lamp, mind, story, roof, flame, signs } = this
    const x = lamp.x - visitor.x
    const z = lamp.z - visitor.z
    signs.update(dt, { step: story.step, since: story.since, blow, alive: flame.alive, face: this.face, back: roof.back, worked: roof.worked, resting: mind.resting, offers: story.act === 'offer' })
    if (signs.beats) mind.fan()
    if (signs.notices) mind.notice()
    // From her wings, from the roof, or from the visitor.
    if (signs.gust > Math.max(blow, 0.1)) flame.from(dt, lamp.x - mind.root.x, lamp.z - mind.root.z)
    else if (story.draught > Math.max(blow, signs.shy) * 2) flame.from(dt, 0.5, 0.8)
    else flame.from(dt, x, z)
    mind.look = signs.look === 'flame' ? Object.assign(this.at, { x: lamp.x, y: lamp.y - LAMP.flame, z: lamp.z }) : signs.look === 'visitor' ? Object.assign(this.at, { x: visitor.x, y: visitor.y, z: visitor.z }) : signs.look === 'wheel' ? WHEEL : null
  }
  private readonly at = { x: 0, y: 0, z: 0 }

  /** A free fist at the wheel means the wheel, also with the lamp close by. */
  wantsWheel(side: 0 | 1, hand: Hand): boolean {
    if (this.roof.holds(side)) return true
    if (!hand.seen) return false
    const far = toWheel(hand.palm)
    return far < WHEEL.reach && far < toLamp(hand.palm, this.lamp)
  }

  /** Lives through everything before `step` at once, as somebody would who does what they should. For trials. */
  skip(step: StoryStep): void {
    const { lamp, story } = this
    const up = { x: 0.42, y: 1.83, z: 1.62 }
    const palm: Palm = { x: -0.3, y: 1.07, z: 2.01, open: 1, nx: 0, ny: 1, nz: 0, side: 0 }
    for (let i = 0; story.step !== step && i < 60 * 400; i++) {
      if (story.step === 'wheel') this.roof.nudge(0.004)
      this.think(1 / 60, VISITOR, story.step === 'lamp' ? up : null, undefined, { palm, blow: story.step === 'dark' ? 1 : 0 })
    }
    for (let i = 0; i < 600 && !lamp.held && lamp.speed > 0.05; i++) lamp.hang(1 / 60)
  }
}

/** `?step=wheel` in the address. */
export function wantedStep(query: string): StoryStep | null {
  const name = new URLSearchParams(query).get('step')
  return STEPS.find(step => step === name) ?? null
}
