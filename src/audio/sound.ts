import { loudness } from '../moth/purr'
import { clamp, ease, wander } from '../core/noise'
import { WHEEL } from '../roof/roof'
import { Cues, STUMP, type Heard } from './cues'
import { NAMES, RATE, keep, made, variants, type Made } from './make'

/** What the older sounds need to know of her and the lamp, and what the story adds when it is there. */
interface World extends Heard {
  mind: Heard['mind'] & { air: number; leanX: number; leanZ: number; shiver: number; open: readonly [number, number] }
  lamp: Heard['lamp'] & { speed: number; swingX: number }
}

let making = false
/** Called early, so that the samples are ready long before anybody hears them. */
export function makeSounds(): void {
  if (making || typeof window === 'undefined' || typeof Worker === 'undefined') return
  making = true
  // If it fails, each sound is made when it is first needed.
  const worker = new Worker(new URL('./makeWorker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }: MessageEvent<{ name: Made; which: number; samples: Float32Array }>) => { keep(data.name, data.which, data.samples) }
}

const PEAK = 0.7
/** The speakers of a headset are small: everything 6 dB louder than it was made, in the same proportions. */
const LOUDER = 2
/** Up to here (of full scale) nothing is changed; above it only what would clip is held back. */
const KNEE = 0.72
const held = (x: number): number => { const a = Math.abs(x); return a < KNEE ? x : Math.sign(x) * (KNEE + (0.98 - KNEE) * Math.tanh((a - KNEE) / (0.98 - KNEE))) }
/** How loud each sound of the story is, one metre away (its loudest sample). */
const LOUD: Record<Made, number> = {
  step: 0.09, land: 0.13, palm: 0.10, heart: 0.22, beat: 0.27, flit: 0.10, great: 0.17, far: 1.5,
  groan: 0.20, clank: 0.15, shift: 0.40, glass: 0.32, leaves: 0.50, flap: 0.10, puff: 0.15, smother: 0.12, lap: 0.10, wood: 0.05, chain: 0.10, flare: 0.09, sigh: 0.12, purr: 1,
}
/** A sound that goes on for a while. It costs nothing while it is silent. */
interface Lasting { gain: GainNode; place: AudioNode; name: Made; which: number; rate: number; source: AudioBufferSourceNode | null; quiet: number }
interface Voice { gain: GainNode; filter: BiquadFilterNode; place: PannerNode }

/**
 * Everything is made here from noise and sines. The speakers of a headset have no real bass: what is large is told
 * by slowness, by where it is, and by the room that answers.
 */
export class Sound {
  private readonly context: BaseAudioContext
  private readonly out: GainNode
  private readonly room: ConvolverNode
  private readonly ears: AnalyserNode
  private readonly noise: AudioBuffer
  private readonly breath: Voice
  private readonly chest: Voice
  private readonly wingRight: Voice
  private readonly wingLeft: Voice
  private readonly whirr: Voice
  private readonly flutter: GainNode
  private readonly flame: Voice
  /** All that becomes still when the flame is out. Only the great wings go past it. */
  private readonly house: GainNode
  private readonly answer: GainNode
  private readonly nights: GainNode
  private readonly cues: Cues
  private readonly buffers = new Map<Float32Array, AudioBuffer>()
  private readonly wing: PannerNode
  /** What passes close to an ear is heard far more in that ear; the browser's own placing does not know nearness. */
  private readonly beside: StereoPannerNode
  private readonly groan: Lasting
  private readonly flap: Lasting
  private readonly purr: Lasting
  private readonly fur: PannerNode
  private readonly wood: readonly [Lasting, Lasting]
  private count = 0
  private nextDrop = 2
  private lastY = 0
  private lastSwing = 0
  private quiet = 0
  private time = 0

  /** `context` and `random` are given only when the sound is written to a file (scripts/sound.mjs). */
  constructor(context?: BaseAudioContext, private readonly random: () => number = Math.random) {
    const c = this.context = context ?? new AudioContext({ latencyHint: 'interactive' })
    this.cues = new Cues((name, x, y, z, loud) => { this.play(name, x, y, z, loud) }, random)
    this.ears = new AnalyserNode(c, { fftSize: 2048 })
    const curve = new Float32Array(1025)
    for (let i = 0; i < curve.length; i++) curve[i] = held(LOUDER * PEAK * Math.tanh((i / 512 - 1) * 1.5))
    this.out = new GainNode(c, { gain: 0 })
    this.out.gain.setTargetAtTime(0.95, c.currentTime + 0.1, 1.1)
    this.out.connect(new WaveShaperNode(c, { curve })).connect(this.ears).connect(c.destination)
    this.house = new GainNode(c)
    this.house.connect(this.out)
    this.noise = c.createBuffer(1, c.sampleRate * 5, c.sampleRate)
    const data = this.noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = this.random() * 2 - 1
    this.room = new ConvolverNode(c, { buffer: this.glassHouse() })
    this.answer = new GainNode(c, { gain: 0.55 })
    this.room.connect(this.answer).connect(this.house)

    // The night outside, and the hall itself.
    const night = this.nights = new GainNode(c, { gain: 0.030 })
    this.loop(0.7).connect(new BiquadFilterNode(c, { type: 'lowpass', frequency: 210, Q: 0.4 })).connect(night).connect(this.house)
    const sway = new OscillatorNode(c, { frequency: 0.053 })
    sway.connect(new GainNode(c, { gain: 0.014 })).connect(night.gain)
    sway.start()

    this.breath = this.voice('bandpass', 420, 0.9)
    this.chest = this.voice('lowpass', 130, 0.7)
    this.wingRight = this.voice('lowpass', 240, 0.5)
    this.wingLeft = this.voice('lowpass', 240, 0.5)
    this.flame = this.voice('highpass', 2600, 0.3)
    this.whirr = this.voice('bandpass', 310, 1.1)
    // Wings that warm up beat too fast to be seen; one hears a purr.
    this.flutter = new GainNode(c, { gain: 0 })
    const beat = new OscillatorNode(c, { type: 'triangle', frequency: 27 })
    beat.connect(this.flutter).connect(this.whirr.gain.gain)
    beat.start()

    this.wing = new PannerNode(c, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1, rolloffFactor: 0.9 })
    this.beside = new StereoPannerNode(c)
    this.wing.connect(this.beside).connect(this.out)
    this.wing.connect(new GainNode(c, { gain: 0.3 })).connect(this.room)
    const wheel = this.placed()
    wheel.positionX.value = WHEEL.x; wheel.positionY.value = WHEEL.y; wheel.positionZ.value = WHEEL.z
    this.groan = this.lasting('groan', wheel)
    this.flap = this.lasting('flap', this.flame.place)
    this.fur = this.placed()
    this.purr = this.lasting('purr', this.fur)
    // The wood is wide: two places far apart that never do the same.
    this.wood = [-0.75, 0.75].map((pan, i) => {
      const place = new StereoPannerNode(c, { pan })
      place.connect(this.house)
      return this.lasting('wood', place, 0.93 + 0.11 * i, i)
    }) as unknown as readonly [Lasting, Lasting]
  }

  /** What is played at this moment, both ears together. For the breath, which must not take it for a blow. */
  output(): Float32Array {
    this.ears.getFloatTimeDomainData(this.played)
    return this.played
  }
  private readonly played = new Float32Array(2048)

  /** Goes up with every beat of her heart that is felt: for the controllers (pulse.ts). */
  get beats(): number { return this.cues.beats }

  /** Must be called from a click. */
  start(): void { if (this.context instanceof AudioContext) void this.context.resume() }
  close(): void { if (this.context instanceof AudioContext) void this.context.close().catch(() => undefined) }

  private loop(rate: number): AudioBufferSourceNode {
    const source = new AudioBufferSourceNode(this.context, { buffer: this.noise, loop: true, playbackRate: rate })
    source.start(0, this.random() * 4)
    return source
  }

  private placed(): PannerNode {
    const panner = new PannerNode(this.context, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1, rolloffFactor: 0.9 })
    panner.connect(this.house)
    panner.connect(this.room)
    return panner
  }

  private voice(type: BiquadFilterType, frequency: number, Q: number): Voice {
    const gain = new GainNode(this.context, { gain: 0 })
    const filter = new BiquadFilterNode(this.context, { type, frequency, Q })
    const place = this.placed()
    this.loop(0.8 + this.random() * 0.3).connect(filter).connect(gain).connect(place)
    return { gain, filter, place }
  }

  private buffer(name: Made, which: number): AudioBuffer {
    const samples = made(name, which)
    let buffer = this.buffers.get(samples)
    if (!buffer) {
      buffer = this.context.createBuffer(1, samples.length, RATE)
      buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
      this.buffers.set(samples, buffer)
    }
    return buffer
  }

  /** One sound of the story, once. */
  play(name: Made, x: number, y: number, z: number, loud: number): void {
    const c = this.context
    // Never the same one twice in a row, and never quite the same.
    const buffer = this.buffer(name, this.count++ % variants(name))
    const source = new AudioBufferSourceNode(c, { buffer, playbackRate: name === 'heart' ? 1 : 0.95 + 0.1 * this.random() })
    const gain = new GainNode(c, { gain: loud * LOUD[name] })
    const own = name === 'great' ? null : this.placed()
    if (own) { own.positionX.value = x; own.positionY.value = y; own.positionZ.value = z }
    source.connect(gain).connect(own ?? this.wing)
    source.onended = () => { gain.disconnect(); own?.disconnect() }
    source.start()
  }

  private lasting(name: Made, place: AudioNode, rate = 1, which = 0): Lasting {
    const gain = new GainNode(this.context, { gain: 0 })
    gain.connect(place)
    return { gain, place, name, which, rate, source: null, quiet: 0 }
  }
  private hold(voice: Lasting, loud: number, dt: number, within = 0.06): void {
    if (loud < 0.002) {
      if (!voice.source) return
      voice.quiet += dt
      voice.gain.gain.setTargetAtTime(0, this.context.currentTime, within)
      if (voice.quiet > within * 8) { voice.source.stop(); voice.source.disconnect(); voice.source = null }
      return
    }
    voice.quiet = 0
    if (!voice.source) {
      const buffer = this.buffer(voice.name, voice.which)
      voice.source = new AudioBufferSourceNode(this.context, { buffer, loop: true, playbackRate: voice.rate })
      voice.source.connect(voice.gain)
      voice.source.start(0, this.random() * buffer.duration)
    }
    voice.gain.gain.setTargetAtTime(loud * LOUD[voice.name], this.context.currentTime, within)
  }

  /** The new sounds of the story, and how they change the room. */
  private story(dt: number, world: World, head: { x: number; y: number; z: number }, forward: { x: number; z: number }): void {
    const { cues, context: { currentTime: t } } = this
    cues.update(dt, world, head)
    this.move(this.wing, cues.wing.x, cues.wing.y, cues.wing.z)
    const [ax, ay, az] = [cues.wing.x - head.x, cues.wing.y - head.y, cues.wing.z - head.z]
    const flat = Math.hypot(forward.x, forward.z) || 1, away = Math.hypot(ax, ay, az)
    this.beside.pan.setTargetAtTime(0.62 * clamp((ax * -forward.z + az * forward.x) / flat / (away || 1), -1, 1) * clamp(1.5 - away), t, 0.05)
    this.hold(this.groan, cues.groan, dt)
    this.hold(this.flap, cues.flap, dt)
    const { feeling, purr = 0 } = world.mind
    if (feeling) this.move(this.fur, feeling.hand.x, feeling.hand.y, feeling.hand.z)
    this.hold(this.purr, loudness(purr), dt)
    this.wood.forEach((side, i) => { this.hold(side, cues.night * (1 - cues.hush) * (0.72 + 0.42 * wander(this.time * 0.13, 70 + i)), dt, 0.4) })
    this.stillness += ((1 - 0.965 * cues.hush) - this.stillness) * ease(8, dt)
    this.house.gain.setTargetAtTime(this.stillness, t, 0.05)
    // Through an open roof less comes back.
    this.answer.gain.setTargetAtTime(0.55 - 0.25 * cues.night, t, 0.3)
  }
  private stillness = 1

  /** For the files of single sounds: nothing else is heard. Returns what must be done in every picture. */
  only(name: Made, x: number, y: number, z: number, head: { x: number; y: number; z: number }): (dt: number, time: number) => void {
    const { listener, currentTime: t } = this.context
    listener.positionX.value = head.x; listener.positionY.value = head.y; listener.positionZ.value = head.z
    this.out.gain.cancelScheduledValues(t)
    this.out.gain.value = 0.95
    this.nights.disconnect()
    const lasts = name === 'groan' ? [this.groan] : name === 'flap' ? [this.flap] : name === 'purr' ? [this.purr] : name === 'wood' ? this.wood : null
    for (const place of [this.wing, this.flame.place, this.fur]) { place.positionX.value = x; place.positionY.value = y; place.positionZ.value = z }
    this.beside.pan.value = name === 'great' ? 0.62 : 0
    let told = false
    return (dt, time) => {
      if (lasts) for (const voice of lasts) this.hold(voice, time > 0.3 && time < (name === 'wood' ? 7 : 3.6) ? 1 : 0, dt, 0.1)
      else if (time > 0.3 && !told) { told = true; this.play(name, x, y, z, 1) }
    }
  }
  static readonly names = NAMES

  /** How glass, iron and water answer: short bright echoes, then a tail that loses its brightness. */
  private glassHouse(): AudioBuffer {
    const c = this.context
    const seconds = 2.1
    const buffer = c.createBuffer(2, Math.floor(c.sampleRate * seconds), c.sampleRate)
    for (let side = 0; side < 2; side++) {
      const data = buffer.getChannelData(side)
      let dull = 0
      for (let i = 0; i < data.length; i++) {
        const t = i / c.sampleRate
        const k = Math.min(0.92, 0.25 + t * 0.6)
        dull = dull * k + (this.random() * 2 - 1) * (1 - k)
        data[i] = t < 0.011 ? 0 : dull * Math.exp(-t * 3.4) * 0.5
      }
      for (const at of [0.017, 0.023, 0.031, 0.038]) {
        const i = Math.floor((at + side * 0.0013) * c.sampleRate)
        data[i] = (data[i] as number) + 0.35
      }
    }
    return buffer
  }

  private move(place: PannerNode, x: number, y: number, z: number): void {
    const t = this.context.currentTime
    place.positionX.setTargetAtTime(x, t, 0.02)
    place.positionY.setTargetAtTime(y, t, 0.02)
    place.positionZ.setTargetAtTime(z, t, 0.02)
  }

  update(dt: number, world: World, head: { x: number; y: number; z: number }, forward: { x: number; y: number; z: number }): void {
    this.time += dt
    const { context: c } = this
    const t = c.currentTime
    const { listener } = c
    listener.positionX.setTargetAtTime(head.x, t, 0.01)
    listener.positionY.setTargetAtTime(head.y, t, 0.01)
    listener.positionZ.setTargetAtTime(head.z, t, 0.01)
    listener.forwardX.setTargetAtTime(forward.x, t, 0.01)
    listener.forwardY.setTargetAtTime(forward.y, t, 0.01)
    listener.forwardZ.setTargetAtTime(forward.z, t, 0.01)

    this.story(dt, world, head, forward)
    const { mind, lamp } = world
    // Where she is now, seen from the stump on which these sounds were made.
    const { root } = mind
    const [hx, hy, hz] = root ? [root.x - STUMP.x, root.y - STUMP.y, root.z - STUMP.z] : [0, 0, 0]
    const [cos, sin] = root ? [Math.cos(root.yaw), Math.sin(root.yaw)] : [1, 0]
    const her = (place: PannerNode, x: number, y: number, z: number): void => { this.move(place, hx + x * cos + z * sin, hy + y, hz + z * cos - x * sin) }
    const set = (voice: Voice, gain: number, frequency: number, within: number): void => {
      voice.gain.gain.setTargetAtTime(gain, t, within)
      voice.filter.frequency.setTargetAtTime(frequency, t, within)
    }
    // Breath: brighter in than out.
    const air = Math.min(1, Math.abs(mind.air) * 0.9)
    set(this.breath, air * 0.21, mind.air > 0 ? 560 : 330, 0.06)
    set(this.chest, air * 0.45, 130, 0.09)
    her(this.breath.place, mind.leanX, 1.93, 0.2 + mind.leanZ)
    her(this.chest.place, mind.leanX, 1.6, 0.15)
    // Wings: the air that they move, from where their tips are.
    for (const side of [0, 1] as const) {
      const voice = side === 0 ? this.wingRight : this.wingLeft
      const speed = Math.min(1, Math.abs(mind.lag[side]) * 9)
      set(voice, speed * speed * 1.25 + speed * 0.10, 150 + 620 * speed, 0.07)
      her(voice.place, (side === 0 ? 1 : -1) * (0.4 + 1.2 * mind.open[side]), 1.0 + 0.9 * mind.open[side], 0.3 + 0.5 * mind.open[side])
    }
    this.flutter.gain.setTargetAtTime(mind.shiver * 0.34, t, 0.05)
    this.whirr.gain.gain.setTargetAtTime(mind.shiver * 0.26, t, 0.05)
    her(this.whirr.place, 0, 1.6, 0.1)
    set(this.flame, (0.0035 + 0.02 * Math.min(1, lamp.speed / 2)) * (world.flame?.alive ?? 1), 2600, 0.05)
    this.move(this.flame.place, lamp.x, lamp.y - 0.2, lamp.z)
    this.chain(dt, world)
    if (this.time > this.nextDrop) {
      this.nextDrop = this.time + 2.5 + this.random() * 8
      const a = this.random() * 6.28
      const r = 0.6 + this.random() * 4
      this.drop(Math.sin(a) * r, 0, Math.cos(a) * r, r < 1.6)
    }
  }

  /** The wheel in the roof turns link by link, and the handle knocks when the lamp swings through. */
  private chain(dt: number, { lamp }: World): void {
    this.quiet -= dt
    const travelled = Math.abs(lamp.y - this.lastY)
    if (travelled > 0.055) {
      this.lastY = lamp.y
      if (this.quiet <= 0) {
        this.ring(0.3, 5.9, 1.8, 1500 + this.random() * 500, 0.055, 0.05)
        this.ring(lamp.x, lamp.y + 0.3, lamp.z, 2300 + this.random() * 900, 0.016, 0.035)
        this.quiet = 0.05
      }
    }
    if (this.lastSwing * lamp.swingX < 0 && Math.abs(lamp.swingX - this.lastSwing) > 0.012 && this.quiet <= 0) {
      this.ring(lamp.x, lamp.y, lamp.z, 1750 + this.random() * 300, 0.03, 0.16)
      this.quiet = 0.12
    }
    this.lastSwing = lamp.swingX
  }

  private once(x: number, y: number, z: number, seconds: number): PannerNode {
    const place = this.placed()
    place.positionX.value = x
    place.positionY.value = y
    place.positionZ.value = z
    // Kept alive by its tones; when they are over it is let go.
    const end = new ConstantSourceNode(this.context, { offset: 0 })
    end.connect(place)
    end.onended = () => { place.disconnect() }
    end.start()
    end.stop(this.context.currentTime + seconds + 0.3)
    return place
  }

  /** A small piece of iron or brass that was touched. */
  ring(x: number, y: number, z: number, frequency: number, loudness: number, seconds: number): void {
    const c = this.context
    const t = c.currentTime + 0.003
    const place = this.once(x, y, z, seconds * 7)
    for (const [ratio, part] of [[1, 1], [2.76, 0.5], [5.4, 0.25]] as const) {
      const gain = new GainNode(c, { gain: 0 })
      gain.gain.setValueAtTime(loudness * part, t)
      gain.gain.exponentialRampToValueAtTime(1e-4, t + seconds * 6 / ratio)
      const tone = new OscillatorNode(c, { frequency: Math.min(9000, frequency * ratio) })
      tone.connect(gain).connect(place)
      tone.start(t)
      tone.stop(t + seconds * 6)
    }
  }

  /** The hand closes round the handle. */
  taken(x: number, y: number, z: number): void {
    this.ring(x, y, z, 1320, 0.07, 0.12)
    this.ring(x, y - 0.1, z, 2140, 0.03, 0.2)
  }

  private drop(x: number, y: number, z: number, water: boolean): void {
    const c = this.context
    const t = c.currentTime + 0.01
    const place = this.once(x, y, z, 0.5)
    const from = water ? 620 + this.random() * 500 : 1800 + this.random() * 900
    const tone = new OscillatorNode(c, { frequency: from })
    tone.frequency.setValueAtTime(from, t)
    tone.frequency.exponentialRampToValueAtTime(from * (water ? 2.1 : 0.7), t + 0.07)
    const gain = new GainNode(c, { gain: 0 })
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(0.05 + this.random() * 0.05, t + 0.004)
    gain.gain.exponentialRampToValueAtTime(1e-4, t + (water ? 0.16 : 0.05))
    tone.connect(gain).connect(place)
    tone.start(t)
    tone.stop(t + 0.2)
  }
}
