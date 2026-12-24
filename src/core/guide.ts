export type Need = 'show-hands' | 'pick-up' | 'trigger'

/** Seconds: hands may need a moment to be found; without hand tracking there is nothing to wait for. */
const WAIT = { hands: 4, controllers: 1.5, trigger: 8 } as const

/** What a visitor must be told before anything can be held: nothing, as long as a hand or a controller is seen. */
export class Guide {
  private time = 0
  private seenFor = -1

  /** `tracking`: the headset has allowed hand tracking for this visit. */
  constructor(private readonly tracking: boolean) {}

  /** `seen`: a hand or a controller is there now. Whoever was seen once is never told again to show their hands. */
  update(dt: number, seen: boolean): Need | null {
    this.time += dt
    if (this.seenFor >= 0) this.seenFor += dt
    else if (seen) this.seenFor = 0
    if (this.tracking) return this.seenFor < 0 && this.time > WAIT.hands ? 'show-hands' : null
    if (this.seenFor < 0) return this.time > WAIT.controllers ? 'pick-up' : null
    return this.seenFor < WAIT.trigger ? 'trigger' : null
  }
}
