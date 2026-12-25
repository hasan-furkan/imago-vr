import { BlowSense, WINDOW } from './sense'

/**
 * All of the browser's own processing is off, for two reasons. Noise suppression takes a breath for noise and removes it.
 * And on Android a microphone with echo cancellation switches the whole device to "call": Chromium then plays the page
 * through the voice channel, with another volume and a duller sound (media/audio/android/audio_manager_android.cc:
 * the mode is left alone only if every effect is off). Our own sound in the microphone is told apart in sense.ts instead.
 */
export const MICROPHONE: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }

/** Nobody is made to answer: after so long (s) the visit goes on without a microphone. */
const PATIENCE = 20

/** Will the browser show a question? Then it must be answered on the page, before the headset leaves it. */
export async function willAsk(): Promise<boolean> {
  try { return (await navigator.permissions.query({ name: 'microphone' as PermissionName })).state === 'prompt' } catch { return true }
}

export type BreathState = 'off' | 'asking' | 'listening' | 'refused'

/** The visitor's breath. Sound is looked at in the moment it arrives and forgotten: nothing is recorded or sent. */
export class Breath {
  state: BreathState = 'off'
  /** 0 nothing, 1 a real blow. */
  blow = 0
  /** The same before it is sure: it only stirs the flame. */
  stir = 0
  readonly sense = new BlowSense()
  private context: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private stream: MediaStream | null = null
  private asked: Promise<void> | null = null
  private closed = false
  private readonly samples = new Float32Array(WINDOW)

  constructor(private readonly patience = PATIENCE) {}

  /** Can a breath be heard at all? Not if the microphone was refused, is missing or switched off, or has given nothing but silence. */
  get hears(): boolean { return this.state === 'listening' && this.sense.opened && !(this.stream?.getAudioTracks()[0]?.muted ?? true) }

  /** Asks once; every later call gets the same answer. Never throws. Call it from a click. */
  ask(): Promise<void> { return this.asked ??= this.open() }

  private async open(): Promise<void> {
    this.state = 'asking'
    let late = false
    try {
      const wanted = navigator.mediaDevices.getUserMedia({ audio: MICROPHONE })
      // An answer that comes too late, or after the visit, must not leave a microphone open.
      wanted.then(stream => { if (late || this.closed) stop(stream) }, () => undefined)
      let timer: ReturnType<typeof setTimeout> | undefined
      const stream = await Promise.race([wanted, new Promise<null>(resolve => { timer = setTimeout(() => { late = true; resolve(null) }, this.patience * 1000) })])
      clearTimeout(timer)
      if (!stream || this.closed) { this.state = this.closed ? 'off' : 'refused'; return }
      this.stream = stream
      this.listen(stream)
      this.state = 'listening'
    } catch {
      // No microphone, no permission, no secure page: the visit does without.
      this.release()
      this.state = this.closed ? 'off' : 'refused'
    }
  }

  private listen(stream: MediaStream): void {
    // A context without an output: it cannot touch what the visitor hears.
    let context: AudioContext
    try { context = new AudioContext({ sinkId: { type: 'none' } } as AudioContextOptions) } catch { context = new AudioContext() }
    this.context = context
    this.analyser = new AnalyserNode(context, { fftSize: WINDOW, smoothingTimeConstant: 0 })
    new MediaStreamAudioSourceNode(context, { mediaStream: stream }).connect(this.analyser)
    void context.resume()
    stream.getAudioTracks()[0]?.addEventListener('ended', () => { this.release(); if (!this.closed) this.state = 'refused' })
  }

  /** `own`: what the headset plays now (`sound.output()`), so that it is not taken for a breath. */
  update(dt: number, own?: Float32Array): void {
    const { analyser, context } = this
    if (!analyser || !context || this.state !== 'listening') { this.blow = this.stir = 0; return }
    analyser.getFloatTimeDomainData(this.samples)
    this.blow = this.sense.hear(this.samples, context.sampleRate, dt, own)
    this.stir = this.sense.stir
  }

  /** What was heard since this was last asked, for the log: numbers, never sound. */
  told(): Record<string, unknown> {
    const { context, stream } = this
    // A context that sleeps gives exact silence and no error.
    if (context && context.state !== 'running') void context.resume()
    return { ...this.sense.told(), runs: context?.state === 'running', muted: stream?.getAudioTracks()[0]?.muted ?? true }
  }

  private release(): void {
    if (this.stream) stop(this.stream)
    this.stream = null
    this.analyser = null
    void this.context?.close().catch(() => undefined)
    this.context = null
    this.blow = this.stir = 0
  }

  /** With the end of the visit. */
  close(): void {
    this.closed = true
    this.release()
    this.state = 'off'
  }
}

function stop(stream: MediaStream): void { for (const track of stream.getTracks()) track.stop() }
