export interface FrameSummary {
  seconds: number
  fps: number
  worstMs: number
  /** Part of the pictures that came later than 72 in a second allow, in percent. */
  latePercent: number
  /** The picture stood still for longer than a second (headset taken off, menu). Not counted above. */
  pauses: number
}

/** One picture at 72 in a second, with a little patience for clocks that are not exact. */
const DUE = 1 / 72 * 1.15
const PAUSE = 1
const round = (x: number): number => Math.round(x * 10) / 10

/** Counts pictures and leaves a line every ten seconds. */
export class FrameWindow {
  private seconds = 0
  private frames = 0
  private late = 0
  private worst = 0
  private pauses = 0

  constructor(private readonly tell: (summary: FrameSummary) => void, private readonly length = 10) {}

  frame(dt: number): void {
    if (dt <= 0) return
    if (dt > PAUSE) { this.pauses++; return }
    this.seconds += dt
    this.frames++
    if (dt > DUE) this.late++
    if (dt > this.worst) this.worst = dt
    if (this.seconds >= this.length) this.finish()
  }

  /** Tells what has been counted so far. */
  finish(): void {
    if (this.frames > 0) this.tell({ seconds: round(this.seconds), fps: round(this.frames / this.seconds), worstMs: round(this.worst * 1000), latePercent: round(this.late / this.frames * 100), pauses: this.pauses })
    this.seconds = this.frames = this.late = this.worst = this.pauses = 0
  }
}
