import { purr } from '../moth/purr'
import { clamp, smoothstep } from '../core/noise'

/**
 * The single sounds of the story, computed once as samples (mono, 48 kHz, loudest sample 1). No browser is needed here.
 * Nothing in it is a steady tone: what is iron is struck or slips unevenly, everything soft is moved air.
 */
export const RATE = 48000
export type Random = () => number
type Curve = (t: number) => number

const room = (seconds: number): Float32Array => new Float32Array(Math.ceil(seconds * RATE))
const read = (x: Float32Array, i: number): number => x[i] as number

/** Noise through a filter whose place moves: `cut` in Hz. `band` keeps only what is near it, otherwise all below. */
function air(seconds: number, r: Random, cut: Curve, loud: Curve, { band = false, q = 0.6 } = {}): Float32Array {
  const x = room(seconds)
  let low = 0, mid = 0, g = 0
  const k = 1 / q
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE
    if (i % 32 === 0) g = Math.tan(Math.PI * clamp(cut(t), 20, 16000) / RATE)
    const v3 = r() * 2 - 1 - low
    const v1 = (mid + g * v3) / (1 + g * (g + k))
    const v2 = low + g * v1
    mid = 2 * v1 - mid
    low = 2 * v2 - low
    x[i] = (band ? v1 * k : v2) * loud(t)
  }
  return x
}
/** Something hard that was touched: [frequency, part, seconds until it is gone]. */
function struck(to: Float32Array, at: number, modes: readonly (readonly [number, number, number])[], gain: number, soft = 0.0006): void {
  const from = Math.round(at * RATE)
  for (const [f, part, long] of modes) {
    const n = Math.min(to.length - from, Math.ceil(long * RATE)), w = 2 * Math.PI * f / RATE, fall = Math.exp(-6.9 / (long * RATE))
    const rise = Math.max(1, soft * RATE)
    let level = gain * part
    for (let i = 0; i < n; i++) {
      to[from + i] = read(to, from + i) + Math.sin(w * i) * level * Math.min(1, i / rise)
      level *= fall
    }
  }
}
const add = (to: Float32Array, x: Float32Array, at = 0, gain = 1): Float32Array => {
  const from = Math.round(at * RATE)
  for (let i = 0; i < x.length && from + i < to.length; i++) to[from + i] = read(to, from + i) + read(x, i) * gain
  return to
}
/** Loudest sample 1, no click at either end. */
function done(x: Float32Array, fade = 0.02): Float32Array {
  let most = 1e-9
  for (const v of x) most = Math.max(most, Math.abs(v))
  const n = Math.min(x.length, Math.round(fade * RATE))
  for (let i = 0; i < x.length; i++) x[i] = read(x, i) / most * Math.min(1, i / 48, (x.length - 1 - i) / n)
  return x
}
/** Up to 1 within `rise`, then down over `fall`, both without a corner. */
const swell = (rise: number, fall: number): Curve => t => t < rise ? smoothstep(0, rise, t) : (1 - smoothstep(rise, rise + fall, t)) ** 1.4
/** The ends of a sound that is played round and round are laid over each other. */
function round(x: Float32Array, over = 0.5): Float32Array {
  const n = Math.round(over * RATE), y = x.slice(0, x.length - n)
  for (let i = 0; i < n; i++) { const k = i / n; y[i] = read(x, i) * Math.sqrt(k) + read(x, y.length + i) * Math.sqrt(1 - k) }
  let most = 1e-9
  for (const v of y) most = Math.max(most, Math.abs(v))
  return y.map(v => v / most)
}
const between = (r: Random, a: number, b: number): number => a + (b - a) * r()

/** The point of a thin leg on stone: hardly any weight. */
function step(r: Random): Float32Array {
  const x = air(0.16, r, () => 900, swell(0.006, 0.05), { band: true })
  struck(x, 0.002, [[between(r, 1900, 2500), 0.10, 0.018], [between(r, 3300, 4300), 0.06, 0.010]], 1)
  add(x, air(0.09, r, () => 3400, swell(0.02, 0.06), { band: true }), 0.03, 0.05)
  return done(x)
}
/** All legs, one after the other, and the body that sinks on them; air that is pressed away. */
function land(r: Random): Float32Array {
  const x = air(0.75, r, t => 620 - 420 * Math.min(1, t / 0.5), swell(0.09, 0.55))
  let at = 0.05
  for (let i = 0; i < 5; i++) { add(x, step(r), at, between(r, 0.10, 0.22)); at += between(r, 0.03, 0.075) }
  return done(x)
}
/** One wing beat. `size`: 1 her slow one, less for the small ones. Air first pressed, then drawn. */
function beat(r: Random, seconds: number, low: number, high: number, fur: number): Float32Array {
  const down = seconds * 0.42
  const x = air(seconds, r, t => low + (high - low) * swell(down * 0.8, seconds * 0.55)(t), t => swell(down * 0.85, seconds * 0.35)(t) + 0.32 * swell(0.2 * seconds, seconds * 0.25)(Math.max(0, t - seconds * 0.52)))
  // The fur of the edge.
  add(x, air(seconds, r, () => 3000, swell(down, seconds * 0.45), { band: true, q: 0.5 }), 0, fur)
  return done(x, 0.05)
}
/** A foot is laid on skin. */
function palm(r: Random): Float32Array {
  const x = air(0.42, r, t => 700 - 900 * t, swell(0.02, 0.12))
  for (let i = 0; i < 4; i++) add(x, air(0.05, r, () => between(r, 1500, 2600), swell(0.004, 0.02), { band: true }), 0.03 + i * between(r, 0.03, 0.055), 0.16)
  add(x, air(0.3, r, () => 1900, swell(0.12, 0.16), { band: true }), 0.1, 0.05)
  return done(x)
}
/** Two soft knocks from inside something large. The deep part is for ears with headphones, the middle one for small speakers. */
function heart(r: Random): Float32Array {
  const x = room(0.62)
  for (const [at, gain, f] of [[0.004, 1, 1], [0.235, 0.55, 1.14]] as const) {
    let a = 0, b = 0
    const n = Math.round(0.3 * RATE), from = Math.round(at * RATE)
    for (let i = 0; i < n && from + i < x.length; i++) {
      const t = i / RATE
      a += 2 * Math.PI * f * (43 + 30 * Math.exp(-t * 26)) / RATE
      b += 2 * Math.PI * f * (92 + 60 * Math.exp(-t * 30)) / RATE
      x[from + i] = read(x, from + i) + gain * (Math.sin(a) * Math.exp(-t * 15) + 0.75 * Math.sin(b) * Math.exp(-t * 24)) * smoothstep(0, 0.034, t)
    }
    add(x, air(0.12, r, () => 260, swell(0.015, 0.09)), at, 0.5 * gain)
  }
  return done(x, 0.06)
}

const IRON = [[412, 1, 0.10], [937, 0.8, 0.075], [1391, 0.6, 0.06], [2230, 0.45, 0.045], [3480, 0.25, 0.03]] as const
/** Rusty iron that turns in iron: it holds, slips, holds. The slips never come evenly, else it would be a buzz. */
function groan(r: Random): Float32Array {
  const x = room(4.6)
  let at = 0.01, pace = 14
  while (at < 4.4) {
    pace = clamp(pace + between(r, -5, 5), 7, 30)
    const bend = 1 + 0.10 * Math.sin(at * 1.7) + between(r, -0.02, 0.02)
    struck(x, at, IRON.map(([f, p, l]) => [f * bend, p * between(r, 0.4, 1), l] as const), between(r, 0.15, 1) ** 1.6 * (0.55 + 0.45 * Math.sin(at * 2.3 + 1)), 0.0012)
    at += between(r, 0.35, 1.75) / pace
  }
  // The weight behind it: a rubbing far down.
  add(x, air(4.6, r, t => 230 + 90 * Math.sin(t * 2.1), t => 0.7 + 0.3 * Math.sin(t * 3.7) * Math.sin(t * 1.3)), 0, 1.4)
  return round(x)
}
/** A tooth of the wheel falls into its place. */
function clank(r: Random): Float32Array {
  const x = air(0.8, r, () => 330, swell(0.012, 0.13))
  const k = between(r, 0.94, 1.06)
  struck(x, 0.004, [[438 * k, 0.26, 0.16], [702 * k, 0.24, 0.30], [1174 * k, 0.15, 0.36], [1893 * k, 0.09, 0.28], [3021 * k, 0.05, 0.16]], 0.55, 0.004)
  struck(x, 0.075, [[884 * k, 0.12, 0.12], [2310 * k, 0.06, 0.09]], 0.35, 0.001)
  return done(x, 0.1)
}
/** A long rib of the roof takes the weight. */
function shift(r: Random): Float32Array {
  const x = air(2.4, r, t => 170 + 160 * swell(0.5, 1.6)(t), swell(0.35, 1.9))
  let at = 0.1
  while (at < 1.8) {
    struck(x, at, [[between(r, 480, 560), 0.22, 0.16], [between(r, 1080, 1220), 0.12, 0.12], [between(r, 1700, 1980), 0.06, 0.08]], between(r, 0.1, 0.6) * swell(0.5, 1.4)(at), 0.003)
    at += between(r, 0.03, 0.16)
  }
  return done(x, 0.2)
}
/** Old panes in their frames. */
function glass(r: Random): Float32Array {
  const x = room(1.3)
  let at = 0.01
  for (let i = 0; i < 6; i++) {
    const f = between(r, 1900, 3600)
    struck(x, at, [[f, 0.5, between(r, 0.08, 0.3)], [f * 1.73, 0.3, 0.12], [f * 2.61, 0.14, 0.07]], between(r, 0.2, 1) * 0.8 ** i, 0.0015)
    at += between(r, 0.03, 0.17)
  }
  return done(x, 0.2)
}
/** Thirty years of wet leaves that slide down glass. */
function leaves(r: Random): Float32Array {
  const long = 3.4, whole = swell(0.8, 2.5)
  const x = air(long, r, t => 700 + 500 * whole(t), t => whole(t) * 0.5)
  const rustle = air(long, r, () => 2600, () => 1, { band: true, q: 0.45 })
  let grain = 0
  for (let i = 0; i < rustle.length; i++) {
    const t = i / RATE
    if (r() < 95 / RATE * (0.2 + whole(t))) grain += between(r, 0.2, 1)
    grain *= 1 - 75 / RATE
    rustle[i] = read(rustle, i) * Math.min(1.6, grain) * whole(t)
  }
  return done(add(x, rustle, 0, 0.8), 0.2)
}
/** The flame under a breath: it flaps like a very small flag. */
function flap(r: Random): Float32Array {
  const x = air(2.5, r, () => 520, () => 1)
  let level = 0, goal = 0
  for (let i = 0; i < x.length; i++) {
    if (r() < 26 / RATE) goal = r() ** 1.5
    level += (goal - level) * 0.0025
    x[i] = read(x, i) * (0.15 + level)
  }
  return round(x, 0.3)
}
/** Blown out: the air closes where the flame was, and the wick ticks as it cools. */
function puff(r: Random): Float32Array {
  const x = air(1.5, r, t => 260 + 700 * Math.exp(-t * 14), swell(0.018, 0.2))
  return done(ticks(x, r, 0.18, 7, 0.10))
}
/** Smothered: it goes back into itself. */
function smother(r: Random): Float32Array {
  const x = air(1.7, r, t => 620 * Math.exp(-t * 3.2) + 130, swell(0.14, 0.42))
  return done(ticks(x, r, 0.4, 5, 0.06))
}
/** She breathes out at the flame. */
function sigh(r: Random): Float32Array {
  return done(air(1.7, r, t => 480 + 620 * swell(0.4, 1)(t), swell(0.42, 1.1), { band: true, q: 0.7 }), 0.1)
}
function ticks(x: Float32Array, r: Random, from: number, n: number, gain: number): Float32Array {
  let at = from
  for (let i = 0; i < n && at < 1.4; i++) {
    struck(x, at, [[between(r, 2400, 5200), 1, 0.006]], gain * between(r, 0.3, 1) * 0.85 ** i, 0.0004)
    at += between(r, 0.04, 0.3)
  }
  return x
}
/** The pool moves against its edge: a few round bubbles, and a little water that runs back. */
function lap(r: Random): Float32Array {
  const x = air(1.8, r, () => 520, t => 0.16 * swell(0.6, 1.1)(t), { band: true })
  let at = 0.1
  for (let i = 0; i < 5; i++) {
    const f = between(r, 380, 900), n = Math.round(0.09 * RATE), from = Math.round(at * RATE), gain = between(r, 0.25, 1)
    let a = 0
    for (let k = 0; k < n; k++) {
      const t = k / RATE
      a += 2 * Math.PI * f * (1 + 4.5 * t) / RATE
      x[from + k] = read(x, from + k) + Math.sin(a) * gain * Math.exp(-t * 48) * Math.min(1, t / 0.004)
    }
    at += between(r, 0.08, 0.42)
  }
  return done(x, 0.2)
}
/** The chain takes a little weight by itself: links that settle one after the other, slower towards the end. */
function chain(r: Random): Float32Array {
  const x = room(1.7)
  let at = 0.03, gap = 0.05
  while (at < 1.35) {
    const f = between(r, 0.95, 1.06)
    struck(x, at, [[760 * f, 0.5, 0.05], [1310 * f, 0.6, 0.06], [2140 * f, 0.35, 0.045], [3390 * f, 0.14, 0.03]], between(r, 0.2, 1) * swell(0.25, 1.15)(at), 0.003)
    at += gap * between(r, 0.5, 1.6)
    gap *= 1.12
  }
  return done(add(x, air(1.5, r, () => 900, swell(0.3, 1), { band: true }), 0, 0.10), 0.2)
}
/** The wick draws air once, like somebody who wakes. */
function flare(r: Random): Float32Array {
  return done(air(1.1, r, t => 480 + 900 * swell(0.35, 0.6)(t), swell(0.32, 0.7), { band: true, q: 0.5 }), 0.1)
}
/** Wind in bare branches and ivy: the wood outside. Played round and round. */
function wood(r: Random): Float32Array {
  const r0 = 3 * r()
  const gust: Curve = t => 0.80 + 0.13 * Math.sin(t * 1.13 + 2 * r0) + 0.07 * Math.sin(t * 2.9)
  const x = air(8.5, r, t => 260 + 330 * gust(t), gust, { q: 0.5 })
  add(x, air(8.5, r, t => 1900 + 700 * gust(t), t => gust(t) ** 2.5, { band: true, q: 0.4 }), 0, 0.16)
  return round(x)
}

/** Every sound and how many different ones there are of it. */
const MAKERS = {
  step: [step, 4], land: [land, 1], palm: [palm, 2], heart: [heart, 1],
  beat: [r => beat(r, 1.15, 190, 980, 0.12), 2],
  flit: [r => beat(r, 0.21, 260, 1100, 0.16), 4],
  great: [r => beat(r, 1.7, 170, 860, 0.13), 3],
  far: [r => beat(r, 0.34, 420, 1500, 0.06), 3],
  groan: [groan, 1], clank: [clank, 3], shift: [shift, 2], glass: [glass, 3], leaves: [leaves, 2],
  flap: [flap, 1], puff: [puff, 1], smother: [smother, 1], lap: [lap, 3], wood: [wood, 2], chain: [chain, 3], flare: [flare, 2], sigh: [sigh, 1], purr: [r => purr(r, RATE), 1],
} satisfies Record<string, readonly [(r: Random) => Float32Array, number]>
export type Made = keyof typeof MAKERS
export const NAMES = Object.keys(MAKERS) as Made[]

export function seeded(seed: number): Random {
  let n = seed * 48271 % 2147483647 || 1
  return () => (n = n * 16807 % 2147483647) / 2147483647
}

const kept = new Map<string, Float32Array>()
/** One of the sounds. Made when it is first asked for, always the same. */
export function made(name: Made, which = 0): Float32Array {
  const [maker, count] = MAKERS[name]
  const n = which % count, key = `${name}${n}`
  let x = kept.get(key)
  if (!x) kept.set(key, x = maker(seeded(NAMES.indexOf(name) * 101 + n + 1)))
  return x
}
export const variants = (name: Made): number => MAKERS[name][1]

/** A sound that was made elsewhere (makeWorker.ts). */
export function keep(name: Made, which: number, samples: Float32Array): void {
  const key = `${name}${which}`
  if (!kept.has(key)) kept.set(key, samples)
}
