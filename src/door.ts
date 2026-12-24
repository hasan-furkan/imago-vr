import { Sound, makeSounds } from './audio/sound'
import { log } from './log'
import { Breath } from './parts'
import { checkSupport, requestSession } from './xr/session'

/**
 * The doorway for a page that holds this one in an iframe of the same origin (docs/EMBEDDING.md). It is the contract:
 * whoever changes a name or a promise here raises `version`.
 */
export interface ImagoVR {
  readonly version: 1
  /** The doorway can be used. `headset` false: there is no immersive-vr here, enter() would be refused. */
  readonly ready: Promise<{ headset: boolean }>
  /** Fetches and prepares the house. Before this or enter() nothing large is loaded. */
  preload(): Promise<void>
  /** Call it directly in a click. Resolves in the headset; rejects with a message that can be shown. */
  enter(): Promise<void>
  /** Of the visit that enter() began last: resolves when the visitor is back. `message`: something to tell them, or null. */
  readonly ended: Promise<{ message: string | null }>
}
declare global { interface Window { imagoVR?: ImagoVR } }

export interface Run { session: XRSession | null; sound: Sound | null; breath: Breath | null }
export interface DoorState { run: Run | null; wanted: boolean; failed: boolean }

interface Later<T> { promise: Promise<T>; resolve: (value: T) => void; reject: (error: Error) => void }
function later<T>(): Later<T> {
  const made = {} as Later<T>
  made.promise = new Promise<T>((resolve, reject) => { Object.assign(made, { resolve, reject }) })
  return made
}

export function startSound(): Sound | null {
  try {
    const sound = new Sound()
    sound.start()
    return sound
  } catch (error) {
    log('error', { message: `no sound: ${String(error)}` })
    return null
  }
}

/** A question in the browser would throw the visitor out of the headset: the microphone is used only if it was allowed before. */
async function listenIfAllowed(breath: Breath): Promise<void> {
  try {
    if ((await navigator.permissions.query({ name: 'microphone' as PermissionName })).state === 'granted') await breath.ask()
  } catch { /* The browser does not tell: then nobody is asked. */ }
  log('microphone', { state: breath.state })
}

export class Door implements ImagoVR {
  readonly version = 1
  readonly ready: Promise<{ headset: boolean }>
  readonly supported: Promise<boolean>
  ended: Promise<{ message: string | null }> = new Promise(() => undefined)
  private state: DoorState = { run: null, wanted: false, failed: false }
  private readonly listeners = new Set<() => void>()
  private readonly surface = later<undefined>()
  private house: Later<undefined> | null = null
  private begun: Promise<void> | null = null

  /** `prepared`: what must stand before the headset can be asked about (the emulator, in development). */
  constructor(prepared: Promise<unknown> = Promise.resolve()) {
    this.supported = prepared.then(checkSupport).then(support => support === 'headset')
    this.ready = this.supported.then(async headset => {
      if (headset) await this.surface.promise
      return { headset }
    })
  }

  // For the page inside (Embedded.tsx).
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  readonly snapshot = (): DoorState => this.state
  private set(change: Partial<DoorState>): void {
    this.state = { ...this.state, ...change }
    for (const listener of this.listeners) listener()
  }
  readonly surfaceReady = (): void => { this.surface.resolve(undefined) }
  readonly houseReady = (): void => { this.house?.resolve(undefined) }
  /** The next preload() or enter() tries again. */
  readonly houseFailed = (): void => {
    this.house?.reject(new Error('The house could not be loaded. Try again.'))
    this.house = null
    this.set({ wanted: false, failed: true })
  }
  /** The visit is over; the first who says so decides what is told. */
  finish: (message?: string) => void = () => undefined

  readonly preload = (): Promise<void> => {
    if (!this.house) {
      this.house = later<undefined>()
      // Whoever does not look at the answer is not to be blamed for it.
      this.house.promise.catch(() => undefined)
      makeSounds()
      this.set({ wanted: true, failed: false })
    }
    return this.house.promise
  }

  readonly enter = (): Promise<void> => {
    if (this.begun) return this.begun
    // First of all, while the click still counts: nothing is loaded, asked or awaited before this line.
    const asked = requestSession('the button')
    const sound = startSound()
    const breath = new Breath()
    const over = later<{ message: string | null }>()
    this.ended = over.promise
    this.finish = message => {
      this.finish = () => undefined
      this.begun = null
      sound?.close()
      breath.close()
      this.set({ run: null })
      over.resolve({ message: message ?? null })
    }
    void this.preload()
    this.begun = asked.then(session => {
      // The visit itself may have something to say about its end: it comes first.
      session.addEventListener('end', () => { setTimeout(() => { this.finish() }, 0) })
      this.set({ run: { session, sound, breath } })
      void listenIfAllowed(breath)
    }, (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      log('error', { message })
      this.finish(message)
      throw error
    })
    return this.begun
  }
}

/** Is this page held by another one of the same origin? */
export function isHeld(): boolean {
  if (window.parent === window) return false
  try { return window.parent.location.origin === location.origin } catch { return false }
}
