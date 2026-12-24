import { smoothstep } from '../core/noise'

/**
 * Her low warm trembling under a hand: many small, uneven pushes of moved air, as when large wings warm up under fur.
 * No steady tone: each push has its own length and strength. The loudness lies where a headset can still give it back
 * (90 to 420 Hz); there is nothing above 1 kHz.
 */
export const PURR = {
  /** Pushes in a second; seconds of the piece, whose ends fit together: play it round and round. */
  pace: 24, lasts: 6,
} as const

/** Computed once: mono, loudest sample 1, a loop. Play it at `mind.feeling.hand`, as loud as `loudness(mind.purr)`. */
export function purr(random: () => number, rate = 48000): Float32Array {
  const n = Math.round(PURR.lasts * rate)
  const x = new Float32Array(n)
  const count = PURR.lasts * PURR.pace
  let turn = 0
  for (let i = 0; i < count; i++) {
    // Breath goes through it: twice in the piece it swells.
    const t = i / count
    const swell = 0.72 + 0.28 * Math.sin(2 * Math.PI * (2 * t - 0.2))
    const from = Math.round((i + (random() - 0.5) * 0.34) / count * n)
    const long = Math.round(rate * (0.050 + 0.016 * random()))
    const low = 96 + 26 * random()
    const gain = swell * (0.62 + 0.38 * random()) * (i % 2 ? 0.86 : 1)
    turn += random() * 2
    let soft = 0
    let softer = 0
    // Noise that has gone through fur, on a short dull thump.
    const k = 1 - Math.exp(-2 * Math.PI * (250 + 130 * random()) / rate)
    for (let j = 0; j < long; j++) {
      const u = j / long
      const shape = smoothstep(0, 0.18, u) * (1 - smoothstep(0.22, 1, u))
      soft += (random() * 2 - 1 - soft) * k
      softer += (soft - softer) * k
      const phase = 2 * Math.PI * low * (1 - 0.18 * u) * j / rate + turn
      const o = (from + j + n) % n
      x[o] = (x[o] as number) + gain * shape * (0.50 * Math.sin(phase) + 0.34 * Math.sin(2 * phase + 0.6) + 0.16 * Math.sin(3 * phase + 1.1) + 4.2 * softer)
    }
  }
  let most = 1e-9
  for (const v of x) most = Math.max(most, Math.abs(v))
  for (let i = 0; i < n; i++) x[i] = (x[i] as number) / most
  return x
}
/** It is never loud: felt more than heard. */
export const loudness = (much: number): number => 0.34 * smoothstep(0, 1, much) ** 1.2

/** The same in a controller: call it in every picture. Bare hands have nothing that could move. */
export function purrPulse(source: XRInputSource, much: number, time: number): void {
  if (much < 0.04) return
  const actuator = source.gamepad?.hapticActuators?.[0] as { pulse?: (strength: number, ms: number) => Promise<boolean> } | undefined
  void actuator?.pulse?.(much * (0.055 + 0.035 * Math.sin(time * 2 * Math.PI * 11)), 28).catch(() => undefined)
}
