import { Mind, type Senses } from './mind'

/** She, and what the sound wants to know of her: `strokes` goes up by one whenever her wings begin to come down in flight. */
export class Her extends Mind {
  strokes = 0
  private high = 0
  private rises = false

  override update(dt: number, senses: Senses): void {
    super.update(dt, senses)
    const { beat, flying } = this.carriage
    const now = (beat[0] + beat[1]) / 2
    if (now > this.high + 0.01) { this.rises = true; this.high = now }
    else if (!this.rises) this.high = Math.min(this.high, now)
    else if (now < this.high - 0.03) {
      this.rises = false
      this.high = now
      if (flying) this.strokes++
    }
  }
}
