import { Plane, Raycaster, Vector2, Vector3, type PerspectiveCamera } from 'three'
import type { Sound } from './audio/sound'
import { LAMP } from './core/lamp'
import { emptyHand, toLamp } from './core/grab'
import type { Breath } from './parts'
import { AXES, WHEEL } from './roof/roof'
import { VISITOR, type World } from './World'

const FAR = 0.13
const forward = new Vector3()

/** The same house without a headset: drag the lamp, drag the dark to look around. */
export class Look {
  private yaw = 0
  private pitch = -0.2
  private drag: 'lamp' | 'wheel' | 'view' | null = null
  private readonly pointer = new Vector2()
  private readonly target = new Vector3()
  private readonly grip = new Vector3()
  private readonly carried = new Vector3()
  private readonly ray = new Raycaster()
  private readonly plane = new Plane()
  private readonly normal = new Vector3()

  constructor(private readonly canvas: HTMLElement, private readonly camera: PerspectiveCamera, readonly world: World, private readonly sound: Sound | null, private readonly breath: Breath | null = null) {
    canvas.addEventListener('pointerdown', this.down)
    canvas.addEventListener('pointermove', this.move)
    canvas.addEventListener('pointerup', this.up)
    canvas.addEventListener('pointercancel', this.up)
    camera.near = 0.05
    camera.far = 1000
    camera.rotation.order = 'YXZ'
  }

  private aim(e: PointerEvent): void {
    const box = this.canvas.getBoundingClientRect()
    this.pointer.set((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2)
    this.ray.setFromCamera(this.pointer, this.camera)
  }
  /** Where the pointer is, at the lamp's distance from the visitor. */
  private onPlane(to: Vector3): boolean {
    const { lamp } = this.world
    this.plane.setFromNormalAndCoplanarPoint(this.normal.set(0, 0, 1), to.set(0, 0, this.drag === 'lamp' ? LAMP.top.z - 0.08 : lamp.z))
    return this.ray.ray.intersectPlane(this.plane, to) !== null
  }
  /** Where the pointer is on the wheel's own plane; how far from its middle, in metres. */
  private onWheel(to: Vector3): number {
    const { normal } = AXES
    this.plane.setFromNormalAndCoplanarPoint(this.normal.set(normal.x, normal.y, normal.z), to.set(WHEEL.x, WHEEL.y, WHEEL.z))
    if (!this.ray.ray.intersectPlane(this.plane, to)) return Infinity
    return Math.hypot(to.x - WHEEL.x, to.y - WHEEL.y, to.z - WHEEL.z)
  }
  /** The mouse as a fist on the rim. */
  private readonly fist = emptyHand()
  private readonly hands = [null, this.fist] as const
  private turn(): void {
    const { fist, target } = this
    const far = this.drag === 'wheel' ? this.onWheel(target) : Infinity
    fist.tight = this.drag === 'wheel' ? 1 : 0
    fist.seen = this.drag === 'wheel' && far < Infinity
    if (!fist.seen) return
    // Whoever circles too wide still turns it.
    target.sub(this.normal.set(WHEEL.x, WHEEL.y, WHEEL.z)).multiplyScalar(Math.min(1, WHEEL.radius / Math.max(far, 1e-3))).add(this.normal)
    Object.assign(fist.palm, { x: target.x, y: target.y, z: target.z })
  }

  private readonly down = (e: PointerEvent): void => {
    this.aim(e)
    const { lamp } = this.world
    const hit = this.onPlane(this.target) && toLamp(this.target, lamp) < FAR
    this.drag = hit ? 'lamp' : this.world.story.step === 'wheel' && this.onWheel(this.target) < WHEEL.radius + 0.06 ? 'wheel' : 'view'
    if (hit) {
      this.grip.set(lamp.x - this.target.x, lamp.y - this.target.y, 0)
      this.sound?.taken(lamp.x, lamp.y, lamp.z)
    }
    this.canvas.setPointerCapture(e.pointerId)
  }
  private readonly move = (e: PointerEvent): void => {
    if (this.drag === 'view') {
      this.yaw += e.movementX * 0.0028
      this.pitch = Math.min(1.2, Math.max(-1.2, this.pitch + e.movementY * 0.0028))
    } else this.aim(e)
  }
  private readonly up = (): void => { this.drag = null }

  update(dt: number): void {
    const { camera, world, target } = this
    // The lamp and she must both be in view, also in a narrow window.
    const fov = Math.max(70, 2 * Math.atan(Math.tan(0.62) / camera.aspect) * 180 / Math.PI)
    if (Math.abs(camera.fov - fov) > 0.1) { camera.fov = Math.min(105, fov); camera.updateProjectionMatrix() }
    camera.position.set(VISITOR.x, VISITOR.y, VISITOR.z)
    camera.rotation.set(this.pitch, this.yaw, 0)
    camera.updateMatrixWorld()
    const held = this.drag === 'lamp' && this.onPlane(target)
    if (held) {
      target.x = Math.min(1.1, Math.max(-1.1, target.x + this.grip.x))
      target.y = Math.min(2.05, Math.max(0.6, target.y + this.grip.y))
    }
    const wanted = held ? this.carried.copy(target) : null
    this.turn()
    const step = Math.min(0.05, dt)
    this.breath?.update(step, this.sound?.output())
    world.update(step, camera.position, wanted, undefined, { blow: this.breath?.blow ?? 0, hands: this.hands })
    this.sound?.update(step, world, camera.position, camera.getWorldDirection(forward))
  }

  /** Where the lamp is in the window, or another place, in pixels. */
  onScreen(place?: { x: number; y: number; z: number }): { x: number; y: number } {
    const { lamp } = this.world
    const { x, y, z } = place ?? { x: lamp.x, y: lamp.y - 0.1, z: lamp.z }
    const box = this.canvas.getBoundingClientRect()
    const p = this.target.set(x, y, z).project(this.camera)
    return { x: box.left + (p.x + 1) / 2 * box.width, y: box.top + (1 - p.y) / 2 * box.height }
  }

  dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.down)
    this.canvas.removeEventListener('pointermove', this.move)
    this.canvas.removeEventListener('pointerup', this.up)
    this.canvas.removeEventListener('pointercancel', this.up)
  }
}
