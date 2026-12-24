export type Support = 'headset' | 'none'

export async function checkSupport(): Promise<Support> {
  try {
    return await navigator.xr?.isSessionSupported('immersive-vr') ? 'headset' : 'none'
  } catch {
    return 'none'
  }
}

export class StartError extends Error {}

/** Must be called from a click. Hands are asked for; whoever refuses them can use controllers. */
export async function requestSession(): Promise<XRSession> {
  if (!navigator.xr) throw new StartError('This browser has no WebXR.')
  try {
    return await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'hand-tracking'] })
  } catch (error) {
    throw new StartError(`The headset did not allow the visit. Press Enter VR again and allow what it asks for. (${error instanceof Error ? error.message : String(error)})`)
  }
}

export async function chooseSpace(session: XRSession): Promise<'local-floor' | 'local'> {
  try {
    await session.requestReferenceSpace('local-floor')
    return 'local-floor'
  } catch {
    return 'local'
  }
}
