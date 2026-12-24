/**
 * The three minutes, as numbers: which step it is, when it goes on, and what happens by itself when the visitor does
 * nothing. It knows neither pictures nor headset. Every step has a way out; whoever does nothing sees the end, too.
 */
export const STEPS = ['lamp', 'hand', 'wheel', 'choice', 'dark', 'flight', 'after'] as const
export type StoryStep = (typeof STEPS)[number]
export type Act = 'stump' | 'to-rim' | 'offer' | 'restless' | 'stay' | 'away' | 'gone'

/** What the story hears from the parts, once per picture. */
export interface Heard {
  /** Her wings stand open now. */
  open: boolean
  /** She has begun to open, or did before. */
  opening: boolean
  /** The lamp is high enough for her. */
  high: boolean
  /** Her current act has reached its end. */
  arrived: boolean
  /** How long her foot has lain on the hand, without a break (s). */
  resting: number
  /** How far the roof is open. */
  roof: number
  /** How long hands have worked at the wheel (s). */
  worked: number
  /** The flame: 1 burning, 0 out. */
  alive: number
  /** Breath, 0..1. */
  blow: number
}

export const TIMES = {
  /** Nobody raises the lamp: the wick flares by itself, and again; then she wakes in the low light. */
  flares: [25, 40, 53] as readonly number[], flareLasts: 3.2, wakesAlone: 60,
  /** She stands open for so long before she comes; or so long after she first opened, whatever the lamp does since. */
  open: 6, afterOpening: 14,
  /** The foot lies on the hand for so long, pauses not counted. */
  rest: 6,
  /** Nothing came of it: she turns to the roof all the same. Her own way out (she touches a hand or the lamp) comes at 20. */
  handAtMost: 42, comesAtMost: 14,
  /** Whoever turns the wheel for so long has chosen it: she comes along, and holds out her foot afterwards, for so long at most. */
  worked: 2, afterwards: 26,
  /** The wheel tells of itself after these seconds in which nobody turned it. */
  hints: [3, 9, 16] as readonly number[],
  /** Then it gives way by itself, every few seconds, a part of the way at a time. */
  wheelAlone: 25, slip: 2.4, slips: 0.14, wheelAtMost: 110,
  choice: 6, choiceAtMost: 14,
  /** The draught begins, and is at its strongest so much later. */
  draught: 14, draughtGrows: 4, flameAtMost: 25,
  /** From the end of the flame until something moves. */
  black: 4.5,
  flight: 15, flightAtMost: 22, vanishes: 14,
} as const

export class Story {
  step: StoryStep = 'lamp'
  /** In this step (s). */
  since = 0
  /** What she is to do now. */
  act: Act = 'stump'
  /** How far the wheel gives way in this picture. Above 0 it also makes itself heard. */
  slip = 0
  /** Air from the roof on the flame, 0..1. */
  draught = 0
  /** A breath puts the flame out only when the roof is open and she sits there; before, it comes back. */
  mayGoOut = false
  /** Dust on the hands, 0..1. */
  dust = 0
  /** How much of what is there the eyes can see: they are blind when the light goes, and get used to the dark. */
  eyes = 1
  /** The wick flares up by itself, 0..1, and in the picture in which it begins the lamp is `tugged`. */
  flare = 0
  tugged = false
  /** She wakes although nobody raised the lamp, 0..1. It fades when the lamp is raised after all. */
  alone = 0
  /** In this picture the wheel creaks and trembles, to be found. */
  creaks = false
  onStep: ((step: StoryStep) => void) | null = null

  private waiting = 0
  private flared = Infinity
  private byHerself = false
  private opened = 0
  private sinceOpening = -1
  private rested = 0
  /** Her touch was, or its time is over. */
  private touched = false
  private idle = 0
  private told = 0
  private nextSlip = 0
  private roof = 0
  private out = -1

  private go(step: StoryStep, act: Act): void {
    this.step = step
    this.act = act
    this.since = this.idle = this.told = 0
    this.onStep?.(step)
  }

  update(dt: number, heard: Heard): void {
    this.since += dt
    this.slip = 0
    this.creaks = false
    this.wait(dt, heard)
    // Whoever blows it out before being asked to has understood: the story goes with them.
    if (this.mayGoOut && this.step !== 'dark' && heard.alive <= 0.01 && this.out < 0) this.go('dark', 'stay')
    const { since } = this
    switch (this.step) {
      case 'lamp':
        if (heard.open) this.opened += dt
        if (this.sinceOpening >= 0 || heard.open) this.sinceOpening = Math.max(0, this.sinceOpening) + dt
        if (this.opened > TIMES.open || this.sinceOpening > TIMES.afterOpening) this.go('hand', 'to-rim')
        break
      case 'hand':
        if (this.act === 'to-rim') {
          if ((heard.arrived && since > 0.5) || since > TIMES.comesAtMost) { this.act = 'offer'; this.since = 0 }
          break
        }
        if (heard.resting > 0) this.rested += dt
        if (this.rested > TIMES.rest || since > (this.roof > 0.98 ? TIMES.afterwards : TIMES.handAtMost)) {
          this.touched = true
          if (this.roof > 0.98) this.go('choice', 'stay')
          else this.go('wheel', 'restless')
        } else if (this.roof < 0.98 && heard.resting === 0 && heard.worked > TIMES.worked) this.go('wheel', 'restless')
        break
      case 'wheel':
        this.turnWheel(dt, heard.roof)
        if (heard.roof > 0.985 || since > TIMES.wheelAtMost) {
          this.roof = 1
          if (this.touched) this.go('choice', 'stay')
          else this.go('hand', 'offer')
        }
        break
      case 'choice':
        if ((since > TIMES.choice && heard.arrived) || since > TIMES.choiceAtMost) this.go('dark', 'stay')
        break
      case 'dark':
        this.draught = Math.min(1, Math.max(0, (since - TIMES.draught) / TIMES.draughtGrows))
        if (this.out < 0 && (heard.alive <= 0.01 || since > TIMES.flameAtMost)) this.out = 0
        if (this.out >= 0) {
          this.draught = 1
          this.out += dt
          if (this.out > TIMES.black) this.go('flight', 'away')
        }
        break
      case 'flight':
        if ((heard.arrived && since > 4) || since > TIMES.flightAtMost) this.go('after', 'away')
        break
      case 'after':
        // She flies on until she is a point.
        if (since > TIMES.vanishes) this.act = 'gone'
        break
    }
    this.mayGoOut = this.step === 'dark' || this.step === 'choice' || (this.step === 'hand' && this.act === 'offer' && this.roof > 0.98)
    this.see(dt)
  }

  private wait(dt: number, { high, opening }: Heard): void {
    this.tugged = false
    if (high) {
      this.waiting = 0
      this.byHerself = false
    } else if (this.step === 'lamp' && !opening) {
      const before = this.waiting
      this.waiting += dt
      if (TIMES.flares.some(t => before < t && this.waiting >= t)) {
        this.flared = 0
        this.tugged = true
      }
      if (this.waiting > TIMES.wakesAlone) this.byHerself = true
    }
    this.flared += dt
    const t = this.flared / TIMES.flareLasts
    // Up quickly, down slowly.
    this.flare = t < 1 ? Math.min(1, t * 5) ** 2 * (1 - t) ** 1.2 * 1.3 : 0
    this.alone += ((this.byHerself && this.step === 'lamp' ? 1 : 0) - this.alone) * (1 - Math.exp(-dt * 0.9))
  }

  private turnWheel(dt: number, roof: number): void {
    // Turned by a hand: the waiting begins anew, shorter, as they know now where it is.
    if (roof > this.roof + 0.002 && this.nextSlip <= 0) this.idle = Math.min(this.idle, TIMES.wheelAlone * 0.5)
    this.roof = Math.max(this.roof, roof)
    this.idle += dt
    const hint = TIMES.hints[this.told]
    if (hint !== undefined && this.idle > hint && this.idle < TIMES.wheelAlone) { this.told++; this.creaks = true }
    if (this.idle > TIMES.wheelAlone) {
      this.nextSlip -= dt
      if (this.nextSlip <= 0) { this.nextSlip = TIMES.slip; this.slip = TIMES.slips }
    }
  }

  private see(dt: number): void {
    const to = (goal: number, seconds: number): number => this.eyes + (goal - this.eyes) * (1 - Math.exp(-dt / seconds))
    if (this.out < 0) this.eyes = 1
    else if (this.step === 'dark') this.eyes = to(0.10, 0.25)
    else this.eyes = to(1, 4.5)
    const shines = this.step === 'after' ? 1 : this.step === 'flight' ? Math.min(1, Math.max(0, (this.since - 5) / 10)) * 0.5 : 0
    this.dust += (shines - this.dust) * (1 - Math.exp(-dt / 2.5))
  }
}
