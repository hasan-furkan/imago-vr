import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector3 } from 'three'
import type { Need } from '../core/guide'

/** What can be said in the headset: what the visitor needs to know, and what is with the house. */
export type Line = Need | 'loading' | 'failed'
const LINES: Record<Line, readonly [string, string]> = {
  'show-hands': ['Hold up your hands,', 'or pick up the controllers.'],
  'pick-up': ['Hand tracking is off.', 'Pick up the controllers.'],
  'trigger': ['Hand tracking is off.', 'Hold things with the trigger.'],
  'loading': ['The house is loading.', 'It takes a moment.'],
  'failed': ['The house could not be loaded.', 'You will be taken back.'],
}
const FAR = 1.1
const goal = new Vector3()

/** Two lines before the visitor's eyes, only when something must be said. Made when it is needed. */
export class Hint {
  readonly mesh = new Mesh(new PlaneGeometry(0.66, 0.66 * 280 / 1024), new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }))
  need: Line | null = null

  constructor() {
    this.mesh.renderOrder = 40
    this.mesh.frustumCulled = false
    this.mesh.visible = false
  }

  /** `ahead`: where the visitor looks. */
  show(dt: number, need: Line | null, eyes: Vector3, ahead: Vector3): void {
    const { mesh } = this
    const before = mesh.visible
    if (need && need !== this.need) this.write(LINES[need])
    this.need = need
    mesh.visible = need !== null
    if (!need) return
    goal.set(ahead.x, 0, ahead.z)
    if (goal.lengthSq() < 0.01) goal.set(0, 0, -1)
    goal.normalize().multiplyScalar(FAR).add(eyes)
    goal.y -= 0.12
    // It comes after the head calmly, so that it can be read.
    if (before) mesh.position.lerp(goal, 1 - Math.exp(-dt * 3)); else mesh.position.copy(goal)
    mesh.lookAt(eyes)
  }

  private write(lines: readonly string[]): void {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 280
    const pen = canvas.getContext('2d')
    if (pen) {
      pen.font = "400 76px Georgia, 'Times New Roman', serif"
      pen.textAlign = 'center'
      pen.textBaseline = 'middle'
      pen.fillStyle = '#efe6d2'
      lines.forEach((line, i) => { pen.fillText(line, 512, 90 + i * 100) })
    }
    const { material } = this.mesh
    material.map?.dispose()
    material.map = new CanvasTexture(canvas)
    material.map.colorSpace = SRGBColorSpace
    material.needsUpdate = true
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.mesh.material.map?.dispose()
    this.mesh.material.dispose()
  }
}
