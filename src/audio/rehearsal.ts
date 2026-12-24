import { at } from '../core/joints'
import { clamp } from '../core/noise'
import { seeded, type Made } from './make'
import { Sound } from './sound'

/** Development only: sound written to files (scripts/sound.mjs: every sound alone; scripts/story.mjs: what belongs to a film). */
const RATE = 48000
const EYES = { x: 0, y: 1.62, z: 2.25 } as const

type World = Parameters<Sound['update']>[1]
/** What the sound read from the world in one picture of a film. */
export interface Frame { world: World; forward: { x: number; y: number; z: number }; taken: boolean }

/** A copy of what the sound reads now. */
export function frameOf({ mind, lamp, roof, story, flame, signs }: World, forward: Frame['forward'], taken: boolean): Frame {
  const { x, y, z, speed, swingX } = lamp
  return structuredClone({
    world: {
      mind: {
        lag: [...mind.lag] as [number, number], open: [...mind.open] as [number, number], air: mind.air, leanX: mind.leanX, leanZ: mind.leanZ, shiver: mind.shiver,
        ...(mind.root && { root: { ...mind.root } }), palm: mind.palm ? { x: mind.palm.x, y: mind.palm.y, z: mind.palm.z } : null, resting: mind.resting ?? 0, heart: mind.heart ?? 0, strokes: mind.strokes ?? 0,
        purr: mind.purr ?? 0, ...(mind.feeling && { feeling: { hand: { x: mind.feeling.hand.x, y: mind.feeling.hand.y, z: mind.feeling.hand.z } } }),
      },
      lamp: { x, y, z, speed, swingX },
      ...(roof && { roof: { turned: roof.turned, open: roof.open, moon: roof.moon, creak: roof.creak, leaves: roof.leaves } }),
      story: { tugged: story?.tugged ?? false, flare: story?.flare ?? 0 },
      signs: { beats: signs?.beats ?? false },
      ...(flame && { flame: { alive: flame.alive, lie: flame.lie ?? 0, ended: flame.ended ?? null } }),
    },
    forward, taken,
  })
}

const encode = (bytes: Uint8Array): string => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(s)
}
/** Sixteen bits, left and right in turn. */
function pcm(buffer: AudioBuffer): Uint8Array {
  const [l, r] = [buffer.getChannelData(0), buffer.getChannelData(1)]
  const out = new Int16Array(l.length * 2)
  for (let i = 0; i < l.length; i++) { out[i * 2] = clamp(at(l, i), -1, 1) * 32767; out[i * 2 + 1] = clamp(at(r, i), -1, 1) * 32767 }
  return new Uint8Array(out.buffer)
}

/** Runs `step` every 1/72 s of the sound while it is computed, as the headset would. */
async function render(seconds: number, begin: (sound: Sound) => (dt: number, time: number) => void, rate = 72): Promise<string> {
  const context = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE)
  const step = begin(new Sound(context, seeded(11)))
  let last = 0
  const next = (n: number): void => {
    const time = n / rate
    if (time >= seconds) return
    void context.suspend(time).then(() => { step(time - last || 1 / rate, time); last = time; next(n + 1); void context.resume() })
  }
  next(0)
  return encode(pcm(await context.startRendering()))
}

/** The sound of a film, from what was noted in each of its pictures. */
export function score(frames: readonly Frame[], fps: number): Promise<string> {
  return render(frames.length / fps, sound => (dt, time) => {
    const frame = frames[Math.min(frames.length - 1, Math.round(time * fps))]
    if (!frame) return
    const { lamp } = frame.world
    if (frame.taken) sound.taken(lamp.x, lamp.y, lamp.z)
    sound.update(dt, frame.world, EYES, frame.forward)
  }, fps)
}

/** Where each sound is heard in the story. */
const PLACES: Partial<Record<Made, readonly [number, number, number]>> = {
  step: [-0.15, 0.42, 1.5], land: [-0.15, 0.42, 1.5], palm: [0.05, 1.12, 1.92], heart: [0.05, 1.12, 1.92], beat: [0, 1.8, 0.3], flit: [-0.15, 1.1, 1.5],
  great: [0.32, 1.62, 2.23], far: [-2.5, 14, -7], groan: [0.55, 1.05, 1.95], clank: [0.55, 1.05, 1.95], shift: [0, 5.2, -0.6], glass: [1, 4.8, -0.6], leaves: [-1.6, 4.6, -0.6],
  flap: [0.33, 1.12, 1.69], puff: [0.33, 1.12, 1.69], smother: [0.33, 1.12, 1.69], lap: [0.7, 0.1, 1.3], chain: [0.33, 1.7, 1.69], flare: [0.33, 1.12, 1.69], sigh: [-0.3, 1.6, 1.7], purr: [-0.4, 1.4, 1.7],
}
/** One sound alone, where it belongs, with the room but without the night. */
export function alone(name: Made): Promise<string> {
  return render(name === 'wood' ? 8 : 5, sound => {
    const [x, y, z] = PLACES[name] ?? [0, 1.6, 0]
    return sound.only(name, x, y, z, EYES)
  })
}
