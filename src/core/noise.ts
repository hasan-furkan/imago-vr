const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** A line that wanders between -1 and 1 and never comes round again. `seed` tells one line from another. */
export function wander(t: number, seed: number): number {
  const x = t + seed * 17.31
  const i = Math.floor(x)
  const f = x - i
  const k = f * f * (3 - 2 * f)
  const near = (hash(i + seed * 57) * (1 - k) + hash(i + 1 + seed * 57) * k) * 2 - 1
  const y = x * 2.17 + 9.2
  const j = Math.floor(y)
  const g = y - j
  const m = g * g * (3 - 2 * g)
  return near * 0.7 + ((hash(j + seed * 91) * (1 - m) + hash(j + 1 + seed * 91) * m) * 2 - 1) * 0.3
}

export const clamp = (x: number, from = 0, to = 1): number => Math.min(to, Math.max(from, x))
export const smoothstep = (from: number, to: number, x: number): number => {
  const t = clamp((x - from) / (to - from))
  return t * t * (3 - 2 * t)
}
/** The part of the way that is gone after `dt` when `rate` parts are gone in a second. */
export const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt)
