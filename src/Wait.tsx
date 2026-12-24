import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { PerspectiveCamera, Quaternion, SRGBColorSpace, Vector3, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three'
import { level } from './level'
import { log } from './log'
import { shared } from './view/light'
import { rehearsal } from './view/holding'
import { Waiting } from './view/waiting'
import { VISITOR, World, type Assets } from './World'
import { attach } from './xr/session'

declare global {
  interface Window {
    /** Development only, for the tests. */
    __waiting?: Waiting | undefined
  }
}

/** So long the visitor can read why it goes back (s). */
const READ = 5
const eyes = new Vector3()
const ahead = new Vector3()
const turn = new Quaternion()

/** Makes the house ready while somebody is in the headset: in small steps, and never seen. */
class Builder {
  private readonly world: World
  private readonly textures: Texture[]
  private readonly camera = new PerspectiveCamera(68, 1, 0.05, 1000)
  private compiled: 'no' | 'busy' | 'yes' = 'no'

  constructor(private readonly renderer: WebGLRenderer, assets: Assets) {
    const { floor, stone, bark, night, paint, slope, tint } = assets.room
    this.textures = [assets.color, assets.normal, floor, stone, bark, night, paint, slope, tint, shared.uSky.value as Texture]
    this.world = new World(assets)
    this.world.update(1 / 72, VISITOR, null)
    this.world.scene.add(rehearsal())
    this.world.showAll()
    this.camera.position.set(VISITOR.x, VISITOR.y, VISITOR.z)
    this.camera.updateMatrixWorld()
  }

  /** One step in one picture; true when all is done. */
  step(): boolean {
    const { renderer, world, camera } = this
    const texture = this.textures.shift()
    if (texture) { renderer.initTexture(texture); return false }
    if (this.compiled === 'no') {
      this.compiled = 'busy'
      const done = (): void => { this.compiled = 'yes' }
      renderer.compileAsync(world.scene, camera).then(done, done)
    }
    if (this.compiled !== 'yes') return false
    // Drawn into a corner that nobody sees. It passes for the headset's own surface, so that the same programs are made.
    const target = new WebGLRenderTarget(16, 16)
    target.texture.colorSpace = SRGBColorSpace
    ;(target as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true
    const { xr } = renderer
    const [before, enabled] = [renderer.getRenderTarget(), xr.enabled]
    xr.enabled = false
    renderer.setRenderTarget(target)
    world.showAll()
    renderer.render(world.scene, camera)
    renderer.setRenderTarget(before)
    xr.enabled = enabled
    target.dispose()
    return true
  }
}

interface Props { session: XRSession; assets: Assets | null; failed: boolean; onReady: () => void; onEnd: (error?: string) => void }

/** The visitor is in the headset already, the house is not there yet. */
export function Wait({ session, assets, failed, onReady, onEnd }: Props): null {
  const renderer = useThree(state => state.gl)
  const set = useThree(state => state.set)
  const place = useRef<Waiting | null>(null)
  const builder = useRef<Builder | null>(null)
  const built = useRef(false)
  const told = useRef(0)

  useEffect(() => {
    const waiting = place.current = new Waiting()
    if (import.meta.env.DEV) window.__waiting = waiting
    set({ scene: waiting.scene as never })
    attach(renderer, session, level === 'low').catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      log('error', { message })
      onEnd(`The visit could not begin. Try again. (${message})`)
      void session.end().catch(() => undefined)
    })
    return () => {
      if (import.meta.env.DEV) window.__waiting = undefined
      place.current = null
      builder.current = null
      waiting.dispose()
    }
  }, [renderer, set, session, onEnd])

  useFrame((_, dt, frame) => {
    const waiting = place.current
    const space = renderer.xr.getReferenceSpace()
    const pose = frame && space ? frame.getViewerPose(space) : undefined
    if (!waiting || !pose) return
    const { position, orientation } = pose.transform
    eyes.set(position.x, position.y, position.z)
    ahead.set(0, 0, -1).applyQuaternion(turn.set(orientation.x, orientation.y, orientation.z, orientation.w))
    const step = Math.min(0.05, dt)
    if (waiting.update(step, eyes, ahead, failed, built.current)) { onReady(); return }
    if (failed) {
      told.current += step
      if (told.current > READ) {
        told.current = -Infinity
        onEnd('The house could not be loaded. Try again.')
        void session.end().catch(() => undefined)
      }
      return
    }
    if (!assets || built.current) return
    // Making it is the longest step: the visitor has seen the dark place by then.
    builder.current ??= new Builder(renderer, assets)
    built.current = builder.current.step()
  })
  return null
}
