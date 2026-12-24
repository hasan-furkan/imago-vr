import { AdditiveBlending, CanvasTexture, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three'
import type { Place } from '../core/grab'

const WIDE = 0.34
const HIGH = WIDE * 160 / 1024
const right = new Vector3()

/** One short line in light beside the flame, in the type of the start page. */
export class Words {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>
  private readonly shine = { value: 0 }
  private readonly at = new Vector3()
  private side = 1
  private readonly goal = new Vector3()

  constructor(text: string) {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 160
    const pen = canvas.getContext('2d')
    if (pen) {
      pen.fillStyle = '#000'
      pen.fillRect(0, 0, 1024, 160)
      pen.font = "400 104px Georgia, 'Times New Roman', serif"
      pen.textBaseline = 'middle'
      pen.fillStyle = '#fff'
      const wide = Math.min(1, 980 / pen.measureText(text).width)
      pen.translate(22, 82)
      pen.scale(wide, wide)
      pen.fillText(text, 0, 0)
    }
    const map = new CanvasTexture(canvas)
    map.anisotropy = 4
    this.mesh = new Mesh(new PlaneGeometry(WIDE, HIGH), new ShaderMaterial({
      uniforms: { uMap: { value: map }, uShine: this.shine },
      vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'precision highp float; uniform sampler2D uMap; uniform float uShine; varying vec2 vAt; void main() { gl_FragColor = vec4(vec3(.94, .84, .66) * texture2D(uMap, vAt).r * uShine, 1.); }',
      transparent: true, blending: AdditiveBlending, depthWrite: false,
    }))
    this.mesh.renderOrder = 30
    this.mesh.visible = false
  }

  /** `shine`: 0..1. Beside the flame, on the side where `she` is, as `visitor` sees it: there the eyes are. */
  update(dt: number, shine: number, flame: Place, visitor: Place, she: Place): void {
    const { mesh, at, goal } = this
    const before = mesh.visible
    mesh.visible = shine > 0.004
    if (!mesh.visible) return
    this.shine.value = shine * shine * (3 - 2 * shine) * 0.85
    right.set(flame.x - visitor.x, 0, flame.z - visitor.z).normalize()
    right.set(-right.z, 0, right.x)
    if (!before) this.side = right.x * (she.x - flame.x) + right.z * (she.z - flame.z) < 0 ? -1 : 1
    goal.set(flame.x, flame.y, flame.z).addScaledVector(right, this.side * (WIDE / 2 + 0.085))
    // It follows a carried lamp calmly, so that it can be read.
    if (before) at.lerp(goal, 1 - Math.exp(-dt * 5)); else at.copy(goal)
    mesh.position.copy(at)
    mesh.lookAt(visitor.x, visitor.y, visitor.z)
  }
}
