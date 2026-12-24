import { smoothstep, wander } from './noise'
import type { StoryStep } from './story'

export const SIGNS = {
  /** In the dark step (s): she looks at the flame, and beats her wings once at it; and again, for whoever missed it. */
  looks: [[0.5, 2.4], [3.2, 5.2], [9.6, 11.4], [12, 14]] as readonly (readonly [number, number])[],
  beats: [3.6, 12.4] as readonly number[],
  /** From the beginning of the beat until the air arrives, and until it is over (s). */
  arrives: 0.45, over: 1.5,
  /** So long without a breath, then it is said in words (s). */
  words: 8,
  /** Nearer than this the flame leans away from a face (m). */
  face: 0.62, close: 0.28,
  /** A breath on the flame: so long she looks at it, and then until here at the one who blew (s). */
  noticed: 0.9, regards: 2.6,
} as const

export interface Seen {
  step: StoryStep
  since: number
  blow: number
  alive: number
  /** From the visitor's face to the flame (m). */
  face: number
  /** How far the open wheel is turned back, 0..1; and how long hands have worked at it (s). */
  back: number
  worked: number
  resting: number
  offers: boolean
}

/** How the scene tells what can be done with the flame, without a voice: numbers only. */
export class Signs {
  /** Where she looks instead of where her act looks. */
  look: 'flame' | 'visitor' | 'wheel' | null = null
  /** In this picture she begins to beat her wings at the flame. */
  beats = false
  /** In this picture she notices a breath on the flame. */
  notices = false
  /** Air of that beat at the flame, 0..1. */
  gust = 0
  /** How much the flame leans away from a face, 0..1. */
  shy = 0
  /** 'Blow out the flame', 0..1. */
  words = 0
  private time = 0
  private quiet = 0
  private before = 0
  private beat = 99
  private turned = 0
  private blown = 99
  private quietly = 9

  update(dt: number, seen: Seen): void {
    const { step, since, alive } = seen
    this.time += dt
    const dark = step === 'dark' && alive > 0.01
    this.beats = dark && SIGNS.beats.some(t => this.before < t && since >= t)
    this.before = dark ? since : 0
    this.beat = this.beats ? 0 : this.beat + dt
    this.gust = smoothstep(SIGNS.arrives - 0.25, SIGNS.arrives, this.beat) * (1 - smoothstep(SIGNS.arrives + 0.1, SIGNS.over, this.beat))
    // One breath, or several without a pause, is one thing to notice.
    this.notices = seen.blow > 0.3 && this.quietly > 0.5
    this.quietly = seen.blow > 0.15 ? 0 : this.quietly + dt
    this.blown = this.notices ? 0 : this.blown + dt
    this.quiet = dark && seen.blow < 0.3 ? this.quiet + dt : 0
    const said = dark && this.quiet > SIGNS.words
    this.words = said ? Math.min(1, this.words + dt / 1.2) : Math.max(0, this.words - dt / 0.5)
    const near = step === 'dark' || step === 'choice' ? smoothstep(SIGNS.face, SIGNS.close, seen.face) : 0
    this.shy += (near * (0.36 + 0.08 * wander(this.time * 1.3, 71)) - this.shy) * Math.min(1, dt * 5)
    // Turned back by a hand's breadth, the roof is in her way: she looks who does that.
    this.turned = seen.back > 0.25 && (step === 'choice' || step === 'dark') ? 2.4 : Math.max(0, this.turned - dt)
    this.look = this.turned > 0 ? 'visitor'
      : this.blown < SIGNS.noticed && alive > 0.01 ? 'flame' : this.blown < SIGNS.regards && alive > 0.01 ? 'visitor'
      : dark && SIGNS.looks.some(([from, to]) => since > from && since < to) ? 'flame'
      : seen.offers && seen.resting === 0 && seen.worked > 0.4 ? 'wheel' : null
  }
}
