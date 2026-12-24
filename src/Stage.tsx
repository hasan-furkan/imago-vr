import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { NoToneMapping, Scene, type PerspectiveCamera } from 'three'
import type { Run } from './door'
import { level } from './level'
import { log } from './log'
import { rehearsal } from './view/holding'
import { Look } from './Look'
import { Visit } from './Visit'
import { VISITOR, World, wantedStep, type Assets } from './World'
import { Wait } from './Wait'
import { attach } from './xr/session'

/** `session` of a run is null on a computer without a headset. */
interface Props {
  run: Run | null
  assets: Assets | null
  /** The house has been drawn once. If a visit begins before that, the visitor waits in the dark. */
  prepared?: boolean
  /** The house will not come. */
  failed?: boolean
  onSurface?: () => void
  onReady: () => void
  onEnd: (error?: string) => void
}

declare global {
  interface Window {
    /** Development only: lets the tests look at what is running. */
    __visit?: Visit | undefined
    __look?: Look | undefined
    __cost?: { calls: number; triangles: number; textures: number } | undefined
  }
}

function Running({ session, sound, breath, assets, onEnd }: Run & { assets: Assets; onEnd: Props['onEnd'] }): null {
  const renderer = useThree(state => state.gl)
  const camera = useThree(state => state.camera) as PerspectiveCamera
  const set = useThree(state => state.set)
  const running = useRef<Visit | Look | null>(null)

  useEffect(() => {
    let over = false
    const world = new World(assets)
    // Only for tests: a stranger's address never begins in the middle of the story.
    const step = import.meta.env.DEV ? wantedStep(location.search) : null
    if (step) world.skip(step)
    set({ scene: world.scene as never })
    const leave = (): void => {
      over = true
      running.current?.dispose()
      running.current = null
      if (import.meta.env.DEV) window.__visit = undefined
      set({ scene: new Scene() as never })
      sound?.close()
      breath?.close()
    }
    if (!session) {
      const look = running.current = new Look(renderer.domElement, camera, world, sound, breath)
      if (import.meta.env.DEV) window.__look = look
      return leave
    }
    // A browser that does not tell is believed to have allowed it: then the visit finds out by itself (core/guide.ts).
    const hands = session.enabledFeatures?.includes('hand-tracking') ?? true
    const ended = (): void => {
      if (running.current instanceof Visit) running.current.ended()
      if (!over) onEnd(hands ? undefined : 'Hand tracking was off in this visit. To use your bare hands, allow it for this page and turn it on in the headset\'s settings.')
    }
    session.addEventListener('end', ended)
    const seen = (): void => { log('visibility', { state: session.visibilityState }) }
    session.addEventListener('visibilitychange', seen)
    const begin = async (): Promise<void> => {
      const { xr } = renderer
      const space = await attach(renderer, session, level === 'low')
      if (over) return
      const visit = running.current = new Visit(renderer, world, sound, space === 'local-floor', breath, hands)
      if (import.meta.env.DEV) window.__visit = visit
      xr.getReferenceSpace()?.addEventListener('reset', () => { visit.replace() })
      log('session-start', { level, space, features: session.enabledFeatures ?? 'not told', rates: session.supportedFrameRates ? [...session.supportedFrameRates] : 'not told' })
    }
    begin().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      log('error', { message })
      over = true
      void session.end().catch(() => undefined)
      onEnd(`The visit could not begin. Try again. (${message})`)
    })
    return () => {
      session.removeEventListener('end', ended)
      session.removeEventListener('visibilitychange', seen)
      leave()
    }
  }, [session, sound, breath, assets, renderer, camera, set, onEnd])

  useFrame((_, dt, frame) => {
    const now = running.current
    if (now instanceof Look) now.update(dt)
    else if (now && frame) now.update(performance.now(), frame, camera)
    if (import.meta.env.DEV) window.__cost = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, textures: renderer.info.memory.textures }
  })
  return null
}

/** Draws the house once before anybody enters: pictures and programs are then on the graphics card already. */
function Prepare({ assets, onReady }: { assets: Assets; onReady: () => void }): null {
  const renderer = useThree(state => state.gl)
  const camera = useThree(state => state.camera)
  useEffect(() => {
    const world = new World(assets)
    world.update(1 / 72, VISITOR, null)
    world.scene.add(rehearsal())
    let over = false
    const done = (): void => {
      if (over) return
      world.showAll()
      renderer.render(world.scene, camera)
      onReady()
    }
    world.showAll()
    // Compiling beside the page is a kindness, not a need.
    renderer.compileAsync(world.scene, camera).then(done, done)
    return () => { over = true }
  }, [assets, renderer, camera, onReady])
  return null
}

/** The drawing surface. It is made as soon as the page opens: a headset may stop painting the page when a visit begins. */
export function Stage({ run, assets, prepared = true, failed = false, onSurface, onReady, onEnd }: Props): React.JSX.Element {
  return (
    <Canvas
      className={run ? 'stage' : 'stage idle'} dpr={[1, 1.5]} frameloop={run ? 'always' : 'demand'}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance', toneMapping: NoToneMapping }}
      camera={{ near: 0.05, far: 1000, fov: 68 }} onCreated={onSurface}
    >
      {assets && !run && <Prepare assets={assets} onReady={onReady} />}
      {run?.session && !(prepared && assets) && <Wait session={run.session} assets={assets} failed={failed} onReady={onReady} onEnd={onEnd} />}
      {run && prepared && assets && <Running {...run} assets={assets} onEnd={onEnd} />}
    </Canvas>
  )
}
