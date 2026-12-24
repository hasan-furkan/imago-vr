/**
 * MADE signals, for tests only: what a microphone at the lower edge of a headset might hear. They are shaped after what
 * is known of breath and voices; they are not recordings, and no rate found with them is a rate with real people.
 */
export type Random = () => number
export const seeded = (seed: number): Random => {
  let n = seed * 48271 % 2147483647 || 1
  return () => (n = n * 16807 % 2147483647) / 2147483647
}
export const RATE = 48000

const between = (r: Random, a: number, b: number): number => a + (b - a) * r()
const loud = (db: number): number => 10 ** (db / 20)
const make = (seconds: number): Float32Array => new Float32Array(Math.round(seconds * RATE))

export type Kind = 'low' | 'high' | 'band'
/** One pass of a second-order filter. */
export function filter(x: Float32Array, kind: Kind, frequency: number, q = 0.707): Float32Array {
  const w = 2 * Math.PI * Math.min(frequency, RATE * 0.45) / RATE, c = Math.cos(w), a = Math.sin(w) / (2 * q)
  const [b0, b1, b2] = kind === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : kind === 'high' ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : [a, 0, -a]
  const y = new Float32Array(x.length)
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < x.length; i++) {
    const v = x[i] as number
    const o = (b0 * v + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - a) * y2) / (1 + a)
    x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o
  }
  return y
}
export function white(seconds: number, r: Random): Float32Array {
  const x = make(seconds)
  for (let i = 0; i < x.length; i++) x[i] = r() * 2 - 1
  return x
}
/** Brings the loudest 0.2 s to `db`. */
function to(x: Float32Array, db: number): Float32Array {
  const n = Math.min(x.length, RATE / 5)
  let sum = 0, most = 1e-12
  for (let i = 0; i < x.length; i++) {
    sum += (x[i] as number) ** 2 - (i >= n ? (x[i - n] as number) ** 2 : 0)
    if (i >= n - 1) most = Math.max(most, sum / n)
  }
  const k = loud(db) / Math.sqrt(most)
  for (let i = 0; i < x.length; i++) x[i] = (x[i] as number) * k
  return x
}
const mix = (into: Float32Array, x: Float32Array, at = 0, gain = 1): Float32Array => {
  const o = Math.round(at * RATE)
  for (let i = 0; i < x.length && i + o < into.length; i++) into[i + o] = (into[i + o] as number) + (x[i] as number) * gain
  return into
}
const shape = (x: Float32Array, f: (t: number) => number): Float32Array => {
  for (let i = 0; i < x.length; i++) x[i] = (x[i] as number) * f(i / RATE)
  return x
}
const swell = (attack: number, hold: number, release: number) => (t: number): number =>
  t < attack ? (t / attack) ** 1.5 : t < attack + hold ? 1 : Math.exp(-(t - attack - hold) / release * 3)

/** Air blown on the microphone, or close past it. */
export function blow(r: Random, db: number, seconds: number): Float32Array {
  const long = seconds + 0.4
  const env = swell(between(r, 0.05, 0.16), seconds - 0.16, between(r, 0.1, 0.3))
  const deep = to(filter(filter(white(long, r), 'low', between(r, 130, 420)), 'low', between(r, 300, 900), 0.5), 0)
  const gusts = to(filter(white(long, r), 'low', between(r, 5, 14)), 0)
  shape(deep, t => Math.max(0.35, 1 + 0.35 * (gusts[Math.floor(t * RATE)] ?? 0)))
  const jet = to(filter(filter(white(long, r), 'high', between(r, 350, 800), 0.5), 'low', between(r, 3000, 7000), 0.5), 0)
  return to(shape(mix(deep, jet, 0, loud(between(r, -24, -10))), env), db)
}

/** An ordinary breath out towards a lamp 20 to 40 cm away: nothing touches the microphone, only the hiss of the lips arrives. */
export function breathAt(r: Random, db: number, seconds: number): Float32Array {
  const x = filter(filter(white(seconds + 0.3, r), 'high', between(r, 400, 1100)), 'low', between(r, 2500, 6000), 0.5)
  return to(shape(x, swell(between(r, 0.08, 0.25), seconds - 0.2, 0.2)), db)
}

const VOWELS = [[730, 1090, 2440], [270, 2290, 3010], [300, 870, 2240], [530, 1840, 2480], [570, 840, 2410], [390, 1990, 2550]] as const
/** Sentences without words: voiced syllables, hisses, the letter p on the microphone, pauses. */
export function speech(r: Random, db: number, seconds: number): Float32Array {
  const out = make(seconds)
  const pitch = r() < 0.5 ? between(r, 90, 140) : between(r, 170, 260)
  let t = 0.1
  while (t < seconds - 0.5) {
    const long = between(r, 0.09, 0.32)
    const source = make(long + 0.05)
    const [from, bend] = [pitch * between(r, 0.8, 1.35), between(r, -0.25, 0.2)]
    let phase = 0, hum = 0
    for (let i = 0; i < source.length; i++) {
      phase += from * (1 + bend * i / source.length + 0.004 * (r() - 0.5)) / RATE
      if (phase >= 1) { phase -= 1; hum = 1 }
      hum *= 0.985
      source[i] = hum - 0.12 + (r() - 0.5) * 0.05
    }
    const formants = VOWELS[Math.floor(r() * VOWELS.length)] as (typeof VOWELS)[number]
    const vowel = make(long + 0.05)
    formants.forEach((f, n) => mix(vowel, filter(source, 'band', f, 5 + n * 3), 0, [1, 0.6, 0.3][n]))
    mix(vowel, filter(source, 'low', 300), 0, 0.5)
    mix(out, to(shape(vowel, swell(0.025, long - 0.05, 0.05)), between(r, -5, 0)), t)
    t += long
    const next = r()
    if (next < 0.28) {
      const hiss = between(r, 0.06, 0.16)
      mix(out, to(shape(filter(white(hiss + 0.04, r), 'high', between(r, 1500, 4500)), swell(0.02, hiss - 0.02, 0.03)), between(r, -16, -7)), t)
      t += hiss
    } else if (next < 0.42) {
      mix(out, to(shape(filter(white(0.1, r), 'low', between(r, 150, 400)), swell(0.005, between(r, 0.02, 0.05), 0.03)), between(r, -8, 2)), t)
      t += 0.06
    }
    if (r() < 0.14) t += between(r, 0.15, 0.7)
  }
  return to(out, db)
}
export function cough(r: Random, db: number): Float32Array {
  const long = between(r, 0.2, 0.38)
  const x = filter(filter(white(long + 0.2, r), 'high', 250), 'low', between(r, 1800, 4000))
  shape(x, t => Math.min(1, t / 0.008) * Math.exp(-t / long * 4))
  const voice = shape(speech(r, 0, long + 0.6).subarray(0, x.length), t => t > 0.1 ? 0.3 : 0)
  return to(mix(x, voice), db)
}
/** Ordinary breathing through the nose. */
export function breathing(r: Random, db: number, seconds: number): Float32Array {
  const x = filter(filter(white(seconds, r), 'high', between(r, 300, 700)), 'low', between(r, 1800, 3500))
  const every = between(r, 2.8, 4.2)
  return to(shape(x, t => Math.max(0, Math.sin(t / every * 2 * Math.PI)) ** 1.5 + 0.7 * Math.max(0, -Math.sin(t / every * 2 * Math.PI)) ** 1.5), db)
}
/** Fingers and straps that touch the headset. */
export function knocks(r: Random, db: number, seconds: number): Float32Array {
  const out = make(seconds)
  for (let t = 0.2; t < seconds - 0.3; t += between(r, 0.15, 1.1)) {
    mix(out, to(shape(filter(white(0.2, r), 'low', between(r, 80, 900)), s => Math.min(1, s / 0.003) * Math.exp(-s / between(r, 0.012, 0.05))), between(r, -10, 0)), t)
  }
  return to(out, db)
}
/** The same thing as a certain microphone in a certain room gives it. */
export function through(x: Float32Array, r: Random, at = 0, seconds = x.length / RATE + at + 0.5): Float32Array {
  const gain = between(r, -7, 7)
  const out = mix(make(seconds), x, at)
  const room = to(filter(filter(white(seconds, r), 'low', between(r, 300, 2500), 0.5), 'high', 50), between(r, -72, -56))
  const y = filter(mix(out, room), 'high', between(r, 20, 140))
  for (let i = 0; i < y.length; i++) y[i] = Math.max(-1, Math.min(1, (y[i] as number) * loud(gain)))
  return y
}
/**
 * A breath blown through nearly closed lips: a narrow hiss
 * that wanders about 2 kHz, with nearly nothing below.
 */
export function whistled(r: Random, db: number, seconds: number): Float32Array {
  const x = white(seconds + 0.2, r), y = make(seconds + 0.2)
  const middle = between(r, 1700, 2250), sway = between(r, 60, 180), slow = between(r, 0.5, 1.4)
  // A band that wanders: noise around nothing, moved up by a turning phase.
  const a = filter(x, 'low', between(r, 50, 130)), b = filter(white(seconds + 0.2, r), 'low', 90)
  let phase = 0
  for (let i = 0; i < y.length; i++) {
    phase += 2 * Math.PI * (middle + sway * Math.sin(i / RATE * 2 * Math.PI * slow)) / RATE
    y[i] = (a[i] as number) * Math.cos(phase) + (b[i] as number) * Math.sin(phase)
  }
  return to(shape(mix(to(y, 0), to(filter(white(seconds + 0.2, r), 'high', 900), 0), 0, loud(-12)), swell(between(r, 0.05, 0.15), seconds - 0.15, 0.15)), db)
}
/** Ha, ha, ha: short voiced bursts with much air in them. */
export function laughing(r: Random, db: number, seconds: number): Float32Array {
  const out = make(seconds)
  const pitch = between(r, 130, 320)
  for (let t = 0.1; t < seconds - 0.4; t += between(r, 0.18, 0.27) + (r() < 0.12 ? between(r, 0.3, 0.8) : 0)) {
    const long = between(r, 0.08, 0.14), source = make(long + 0.08)
    let phase = 0, hum = 0
    for (let i = 0; i < source.length; i++) {
      phase += pitch * (1.1 - 0.25 * i / source.length) / RATE
      if (phase >= 1) { phase -= 1; hum = 1 }
      hum *= 0.985
      source[i] = hum - 0.12
    }
    const f = VOWELS[r() < 0.7 ? 0 : 4] as (typeof VOWELS)[number]
    mix(out, to(shape(mix(filter(source, 'band', f[0], 5), filter(source, 'band', f[1], 8), 0, 0.6), swell(0.015, long - 0.03, 0.05)), between(r, -5, 0)), t)
    // The air before each: h.
    mix(out, to(shape(filter(white(0.09, r), 'band', 1500, 0.6), swell(0.02, 0.04, 0.03)), between(r, -20, -10)), t - 0.05)
  }
  return to(out, db)
}
/** Like our own: soft noise about 800 Hz that swells, a low hum, and small bells. */
export function music(r: Random, db: number, seconds: number): Float32Array {
  const out = shape(filter(white(seconds, r), 'band', 800, 1.2), t => 0.55 + 0.45 * Math.sin(t * 2.1))
  to(out, -3)
  for (let t = 0.3; t < seconds - 1; t += between(r, 0.2, 1.3)) {
    const f = between(r, 1900, 4600), bell = make(0.9)
    for (let i = 0; i < bell.length; i++) bell[i] = Math.sin(2 * Math.PI * f * i / RATE) * Math.exp(-i / RATE * 6)
    mix(out, bell, t, loud(between(r, -22, -8)))
  }
  return to(out, db)
}
/** As a headset may give it: what is quiet is not passed on at all (-106 dB), and a sound needs a moment to open it. */
export function gated(x: Float32Array, open = -50): Float32Array {
  const y = new Float32Array(x.length)
  let level = 0, gate = 0, held = 0
  const r = seeded(9)
  for (let i = 0; i < x.length; i++) {
    const v = x[i] as number
    level += (v * v - level) * 1 / (0.02 * RATE)
    held = 10 * Math.log10(level + 1e-12) > open ? 0.25 * RATE : held - 1
    gate += ((held > 0 ? 1 : 0) - gate) / (0.03 * RATE)
    y[i] = v * gate * gate + (r() - 0.5) * 1.2e-5
  }
  return y
}
export const plus = (a: Float32Array, b: Float32Array, db: number): Float32Array => mix(new Float32Array(a), b, 0, loud(db))
