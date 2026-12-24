import type { WebGLRenderer } from 'three'

export type Support = 'headset' | 'none'

export async function checkSupport(): Promise<Support> {
  try {
    return await navigator.xr?.isSessionSupported('immersive-vr') ? 'headset' : 'none'
  } catch {
    return 'none'
  }
}

export class StartError extends Error {}

/** Must be called from a click, whose `button` is named if it has to be pressed again. Hands are asked for; whoever refuses them can use controllers. */
export async function requestSession(button = 'Enter VR'): Promise<XRSession> {
  if (!navigator.xr) throw new StartError('This browser has no WebXR.')
  try {
    return await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'hand-tracking'] })
  } catch (error) {
    throw new StartError(`The headset did not allow the visit. Press ${button} again and allow what it asks for. (${error instanceof Error ? error.message : String(error)})`)
  }
}

const attached = new WeakMap<XRSession, Promise<'local-floor' | 'local'>>()
/** Gives the session to the renderer, once: the dark place before the house and the house itself share it. */
export function attach({ xr }: WebGLRenderer, session: XRSession, low: boolean): Promise<'local-floor' | 'local'> {
  const begin = async (): Promise<'local-floor' | 'local'> => {
    const space = await chooseSpace(session)
    xr.setReferenceSpaceType(space)
    xr.setReferenceSpace(null as never)
    xr.setFoveation(low ? 1 : 0.7)
    xr.setFramebufferScaleFactor(low ? 0.85 : 1)
    await xr.setSession(session)
    if (session.supportedFrameRates?.includes(72)) void session.updateTargetFrameRate(72).catch(() => undefined)
    return space
  }
  const done = attached.get(session) ?? begin()
  attached.set(session, done)
  return done
}

async function chooseSpace(session: XRSession): Promise<'local-floor' | 'local'> {
  try {
    await session.requestReferenceSpace('local-floor')
    return 'local-floor'
  } catch {
    return 'local'
  }
}
