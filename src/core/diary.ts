import type { StoryStep } from './story'
import { FrameWindow, type FrameSummary } from './frameWindow'

export type DiaryEvent = 'step-done' | 'blow' | 'palm-offered' | 'foot-landed' | 'wheel-seen' | 'visit'
/** What the diary is told in every picture. */
export interface Moment {
  step: StoryStep
  /** Breath, 0..1. */
  blow: number
  /** A palm is held out, open. */
  palm: boolean
  /** Her foot lies still, for so long (s): in the palm, or on the lamp when nobody held one out. */
  resting: number
  onLamp: boolean
  /** Somebody turns the wheel. */
  turns: boolean
  /** From where the visitor looks to the wheel (degrees). */
  toWheel: number
}
/** A breath begins and ends here: what lies between is one. */
const BLOWS = { from: 0.2, to: 0.08, pause: 0.25 } as const
const round = (x: number, by = 10): number => Math.round(x * by) / by

/** What a trial has to answer, written down while it goes on: how long each step took, what the visitor did in it, how it ran. */
export class Diary {
  private step: StoryStep | null = null
  private since = 0
  private time = 0
  private summary: FrameSummary | null = null
  private readonly pictures = new FrameWindow(summary => { this.summary = summary }, Infinity)
  private blowing = false
  private quiet = 0
  private lasts = 0
  private strongest = 0
  private blows: number[] = []
  private allBlows = 0
  private landed = false
  private offered = false
  private did: Record<string, number> = {}
  private readonly took: Partial<Record<StoryStep, number>> = {}

  constructor(private readonly tell: (event: DiaryEvent, data: Record<string, unknown>) => void) {}

  /** `passed`: the real time since the last picture. */
  update(passed: number, now: Moment): void {
    if (now.step !== this.step) {
      this.close()
      this.step = now.step
      this.since = 0
      this.did = {}
      this.offered = false
    }
    this.pictures.frame(passed)
    // A pause (menu, headset taken off) is nobody's hesitation.
    if (passed > 1) return
    this.time += passed
    this.since += passed
    this.breath(passed, now.blow)
    if (now.palm && !this.offered) this.first('palmOffered', 'palm-offered')
    this.offered = now.palm
    if (now.resting > 0 && !this.landed) this.first(now.onLamp ? 'footOnLamp' : 'footLanded', 'foot-landed', { on: now.onLamp ? 'lamp' : 'palm' })
    this.landed = now.resting > 0
    if (now.step === 'wheel') {
      if (now.toWheel < 20 && this.did.wheelSeen === undefined) this.first('wheelSeen', 'wheel-seen')
      // 'wheel-taken' is told by the visit, with the hand.
      if (now.turns) this.did.wheelTaken ??= round(this.since)
    }
  }

  private first(name: string, event: DiaryEvent, more: Record<string, unknown> = {}): void {
    const again = this.did[name] !== undefined
    this.did[name] ??= round(this.since)
    this.tell(event, { step: this.step, afterSeconds: round(this.since), again, ...more })
  }

  private breath(dt: number, blow: number): void {
    if (!this.blowing) {
      if (blow < BLOWS.from) return
      this.blowing = true
      this.lasts = this.quiet = this.strongest = 0
    }
    this.lasts += dt
    this.strongest = Math.max(this.strongest, blow)
    this.quiet = blow < BLOWS.to ? this.quiet + dt : 0
    if (this.quiet > BLOWS.pause) this.breathed()
  }

  private breathed(): void {
    this.blowing = false
    this.blows.push(round(this.strongest, 100))
    this.allBlows++
    this.tell('blow', { step: this.step, afterSeconds: round(this.since), strongest: round(this.strongest, 100), lasted: round(this.lasts - this.quiet) })
  }

  private close(): void {
    if (this.blowing) this.breathed()
    this.pictures.finish()
    if (this.step === null) return
    this.took[this.step] = round((this.took[this.step] ?? 0) + this.since)
    this.tell('step-done', { step: this.step, seconds: round(this.since), ...this.did, blows: this.blows.length, strongestBlow: Math.max(0, ...this.blows), pictures: this.summary })
    this.blows = []
    this.summary = null
  }

  /** The visit is over: the last step, and all of it in one line. */
  finish(): void {
    this.close()
    this.step = null
    this.tell('visit', { seconds: round(this.time), steps: { ...this.took }, blows: this.allBlows })
  }
}
