import { clamp, smoothstep } from '../core/noise'

/** So many samples are looked at together: 43 ms at 48 kHz. */
export const WINDOW = 2048
const HALF = WINDOW / 2
/** Numbers of the ear. Decibels are of full scale; what counts is mostly how far something stands out from the room. */
export const SENSE = {
  /** Softer than this is never a blow (dB), and it must stand out from the room by so much (dB). */
  faint: -50, above: 14,
  /** From the first sign to a full blow (dB): a half-hearted one bends the flame, a real one puts it out. */
  strong: 20,
  /** So long it must go on (s): the letter p, a knock and a cough are shorter. */
  sure: 0.25,
  /** So long after it was last heard it is over (s). */
  over: 0.12,
  /**
   * While a breath is waited for, less is enough. From 20 to 40 cm no air breaks on the microphone any more: only its hiss
   * arrives. That counts, too, if it stands out from the room and from the visitor's usual breathing (dB).
   */
  waiting: { faint: -60, above: 9, strong: 12 }, hiss: { faint: -72, room: 8, usual: 4, strong: 10 },
  /**
   * The headset shuts its microphone when it is quiet: then it gives less than `shut` (dB). That is not the room, and
   * nothing is learned from it, but that what we play does not open it: it comes back with `opens` at most. No room is
   * believed to be quieter than `room`, no visitor to breathe more softly than `usual`
   * or louder than `most`: what is louder were breaths at the lamp from farther away.
   */
  gate: { shut: -90, opens: -60, room: -82, usual: -60, most: -57 },
} as const

const cos = new Float32Array(HALF)
const sin = new Float32Array(HALF)
const hann = new Float32Array(WINDOW)
const reversed = new Uint16Array(WINDOW)
for (let i = 0; i < HALF; i++) {
  cos[i] = Math.cos(2 * Math.PI * i / WINDOW)
  sin[i] = Math.sin(2 * Math.PI * i / WINDOW)
}
for (let i = 0; i < WINDOW; i++) {
  hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / WINDOW)
  let r = 0
  for (let b = 1, n = i; b < WINDOW; b <<= 1, n >>= 1) r = r << 1 | n & 1
  reversed[i] = r
}

/** Fourier transform in place. */
function transform(re: Float32Array, im: Float32Array): void {
  for (let i = 0; i < WINDOW; i++) {
    const j = reversed[i] as number
    if (j <= i) continue
    const a = re[i] as number, b = im[i] as number
    re[i] = re[j] as number; im[i] = im[j] as number
    re[j] = a; im[j] = b
  }
  for (let size = 2; size <= WINDOW; size <<= 1) {
    const half = size >> 1, stride = WINDOW / size
    for (let from = 0; from < WINDOW; from += size) {
      for (let k = 0; k < half; k++) {
        const c = cos[k * stride] as number, s = -(sin[k * stride] as number)
        const i = from + k, j = i + half
        const x = re[j] as number, y = im[j] as number
        const u = x * c - y * s, v = x * s + y * c
        re[j] = (re[i] as number) - u; im[j] = (im[i] as number) - v
        re[i] = (re[i] as number) + u; im[i] = (im[i] as number) + v
      }
    }
  }
}

const decibel = (power: number): number => 10 * Math.log10(power + 1e-12)

/** How loud the room is when nobody blows: falls at once, rises slowly. */
class Floor {
  value = -60
  private heard = 0
  follow(level: number, dt: number): number {
    this.heard += dt
    if (level < this.value) this.value += (level - this.value) * Math.min(1, dt * 12)
    // In the first moments it finds its place faster; later a long noise is believed to be the room only after many seconds.
    else this.value += Math.min(level - this.value, dt * (this.heard < 1 ? 30 : 1.2))
    return this.value
  }
}

/**
 * What the headset itself plays comes back into the microphone, and her breath and wings are moved air, too. How much
 * comes back is learned while nobody blows: the least that was ever found between what is played and what is heard.
 */
class Echo {
  /** From our own sound to the microphone (dB). At first the worst is believed. */
  private through = 0
  private played = 1e-12
  private heard = 1e-12
  private most = 1e-12
  /** `own`, `mic`: power in the same band. Returns how loud our own part may be at most (dB). */
  follow(own: number, mic: number, dt: number, learn: boolean): number {
    const k = Math.min(1, dt / 0.3)
    this.played += (own - this.played) * k
    this.heard += (mic - this.heard) * k
    // The sound needs a moment from here to the air and back.
    this.most = Math.max(own, this.most * Math.exp(-dt / 0.2))
    if (learn && this.played > 1e-7) {
      const x = decibel(this.heard) - decibel(this.played)
      this.through = clamp(x < this.through ? this.through + (x - this.through) * Math.min(1, dt * 3) : this.through + Math.min(x - this.through, dt * 1.5), -60, 12)
    }
    return this.through + decibel(this.most)
  }
}

/**
 * Tells a blow from speech, coughs, knocks and our own sound, by how it is made: air that breaks on the microphone is
 * loudest at the bottom, reaches far up, has no tone in it, and goes on. Samples in, a number out; nothing is kept.
 */
export class BlowSense {
  /** 0 nothing, 1 a real blow. */
  blow = 0
  /** What was found in the last window, for the log and the tests. */
  /** The same at once, before it is sure: enough to stir a flame, never to put it out. */
  get stir(): number { return this.strength }
  /** A breath is waited for now. */
  wanted = false
  /** Something came through the microphone at least once. A headset shuts it when it is quiet, but one that never opens is silent for good. */
  opened = false
  readonly found = { level: -99, above: 0, low: 0, tone: 0, wide: 0, like: 0 }
  private readonly re = new Float32Array(WINDOW)
  private readonly im = new Float32Array(WINDOW)
  private readonly power = new Float32Array(HALF)
  private readonly room = new Floor()
  private readonly roomHigh = new Floor()
  private readonly echo = new Echo()
  private readonly echoHigh = new Echo()
  /** How loud the hiss of ordinary breathing is (dB). */
  private usual: number = SENSE.gate.usual
  private readonly miss = { level: -99, near: -1, why: 'silent', tone: 0, low: 0, hiss: -99, over: 0 }
  private windows = 0
  private shut = 0
  private voice = 0
  private long = 0
  private strength = 0

  private band(rate: number, from: number, to: number): number {
    const first = Math.max(1, Math.round(from * WINDOW / rate)), last = Math.min(HALF - 1, Math.round(to * WINDOW / rate))
    let sum = 0
    for (let i = first; i <= last; i++) sum += this.power[i] as number
    return sum
  }

  /** How much of a tone is in it: 0 noise, 1 a clear voice. */
  private tone(rate: number): number {
    // The spectrum pressed flat, so that a strong bottom does not count as a tone, and turned back into time.
    const { re, im, power } = this
    const first = Math.round(110 * WINDOW / rate), last = Math.round(3200 * WINDOW / rate)
    re.fill(0); im.fill(0)
    const held = (i: number): number => power[Math.max(1, Math.min(HALF - 1, i))] as number
    let sum = 0, around = 0
    for (let k = -14; k <= 14; k++) around += held(first + k)
    for (let i = first; i <= last; i++) {
      const v = Math.min(3, Math.sqrt((power[i] as number) / (Math.max(0, around) / 29 + 1e-14)))
      re[i] = v; re[WINDOW - i] = v
      sum += v * 2
      around += held(i + 15) - held(i - 14)
    }
    transform(re, im)
    let best = 0
    const from = Math.floor(rate / 420), to = Math.ceil(rate / 62)
    for (let i = from; i <= to; i++) best = Math.max(best, re[i] as number)
    return best / sum
  }

  private analyse(samples: Float32Array): void {
    const { re, im, power } = this
    let mean = 0
    for (const s of samples) mean += s
    mean /= samples.length
    for (let i = 0; i < WINDOW; i++) { re[i] = ((samples[i] ?? 0) - mean) * (hann[i] as number); im[i] = 0 }
    transform(re, im)
    // So that the sum over all is the mean square of the samples.
    const scale = 2 / (WINDOW * WINDOW * 0.375)
    for (let i = 0; i < HALF; i++) power[i] = ((re[i] as number) ** 2 + (im[i] as number) ** 2) * scale
  }

  /** `own`: what the headset plays at this moment, at the same rate, if it is known. */
  hear(samples: Float32Array, rate: number, dt: number, own?: Float32Array): number {
    const { found } = this
    let played = 0, playedHigh = 0
    if (own) {
      this.analyse(own)
      played = this.band(rate, 60, 450)
      playedHigh = this.band(rate, 1000, 5000)
    }
    this.analyse(samples)
    const low = this.band(rate, 60, 450), high = this.band(rate, 1000, 5000), all = low + high + this.band(rate, 450, 1000)
    const level = found.level = decibel(all)
    this.windows++
    const { gate } = SENSE
    if (level < gate.shut) {
      this.shut++
      if (own) {
        this.echo.follow(played, 10 ** (gate.opens / 10), dt, true)
        this.echoHigh.follow(playedHigh, 10 ** (gate.opens / 10), dt, true)
      }
      this.settle(0, dt)
      return this.blow
    }
    this.opened = true
    const above = found.above = level - Math.max(this.room.value, gate.room)
    const wide = found.wide = decibel(high) - Math.max(this.roomHigh.value, gate.room)
    found.low = low / all
    found.tone = this.tone(rate)
    // Between two syllables there is no tone for a moment: a voice is believed to go on a little longer than it is heard.
    this.voice = Math.max(found.tone, this.voice * Math.exp(-dt / 0.7))
    const like = found.like = smoothstep(0.42, 0.66, found.low) * smoothstep(0.26, 0.19, this.voice) * smoothstep(5, 11, wide)
      * smoothstep(-44, -36, decibel(high) - decibel(low))
    const need = this.wanted ? SENSE.waiting : SENSE
    const stands = Math.min(above - need.above, level - need.faint)
    const ours = own ? this.echo.follow(played, low, dt, this.long < 0.05) : -99
    const rush = stands > 0 && like > 0.05 ? like * clamp(0.25 + 0.75 * stands / need.strong) * smoothstep(5, 10, decibel(low) - ours) : 0
    const strength = Math.max(rush, this.hiss(decibel(high), playedHigh, high, dt, own !== undefined, need.above - above))
    // The room is not learned from a blow.
    if (this.long < 0.05 || strength === 0) {
      this.room.follow(level, dt)
      this.roomHigh.follow(decibel(high), dt)
    }
    this.settle(strength, dt)
    return this.blow
  }

  /** Breath that passes by without touching the microphone. `short`: what the whole signal lacks (dB). */
  private hiss(high: number, played: number, power: number, dt: number, own: boolean, short: number): number {
    const { found, miss } = this
    const airy = smoothstep(0.27, 0.20, this.voice)
    const ours = own ? this.echoHigh.follow(played, power, dt, this.long < 0.05) : -99
    const { hiss, gate } = SENSE
    const room = Math.max(this.roomHigh.value, gate.room)
    const over = Math.min(high - room - hiss.room, high - Math.min(this.usual, room + 22) - hiss.usual, high - hiss.faint)
    if (!this.wanted) {
      // Breathing comes and goes: up with it quickly, down slowly.
      if (airy > 0.3) this.usual = high > this.usual ? Math.min(gate.most, this.usual + Math.min(high - this.usual, dt * 8)) : Math.max(gate.usual, this.usual - dt * 0.6)
      return 0
    }
    const free = smoothstep(3, 8, high - ours)
    // For the log: the best moment, and what it lacked.
    const near = clamp(1 + over / 15) * (0.2 + 0.8 * airy) * (0.2 + 0.8 * free)
    miss.level = Math.max(miss.level, found.level)
    if (near > miss.near) Object.assign(miss, { near, why: over < 0 ? (short > 0 ? 'quiet' : 'usual') : airy < 0.5 ? 'voice' : free < 0.5 ? 'own sound' : 'short', tone: found.tone, low: found.low, hiss: high, over })
    return over > 0 ? airy * free * clamp(0.6 + 0.4 * over / hiss.strong) : 0
  }

  /** The most of the time since this was last asked: loudness and floor (dB), the nearest miss with its reason, and how much of the time the microphone was shut (0..1). */
  told(): { level: number; floor: number; usual: number; near: number; why: string; tone: number; low: number; hiss: number; over: number; shut: number } {
    const { miss } = this
    const r = (x: number, by = 10): number => Math.round(x * by) / by
    const out = { level: r(miss.level), floor: r(this.room.value), usual: r(this.usual), near: r(Math.max(0, miss.near), 100), why: this.blow > 0.3 ? 'heard' : miss.why, tone: r(miss.tone, 100), low: r(miss.low, 100), hiss: r(miss.hiss), over: r(miss.over), shut: r(this.shut / Math.max(1, this.windows), 100) }
    this.shut = this.windows = 0
    Object.assign(miss, { level: -99, near: -1, why: 'silent', tone: 0, low: 0, hiss: -99, over: 0 })
    return out
  }

  private settle(strength: number, dt: number): void {
    this.strength += (strength - this.strength) * Math.min(1, dt * 18)
    const goes = strength > 0.2
    this.long = clamp(this.long + (goes ? dt : -dt * SENSE.sure / SENSE.over), 0, SENSE.sure + 0.12)
    const goal = this.strength * smoothstep(SENSE.sure - 0.05, SENSE.sure + 0.08, this.long)
    this.blow += (goal - this.blow) * Math.min(1, dt * 30)
    if (this.blow < 0.004) this.blow = 0
  }
}
