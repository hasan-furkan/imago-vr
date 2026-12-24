import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, PointsMaterial, Scene, Vector3 } from 'three'
import { Hint } from './hint'

const MOTES = 70

/** Where the visitor is until the house is there: the dark, with a little warm dust in it that drifts. */
export class Waiting {
  readonly scene = new Scene()
  readonly hint = new Hint()
  private readonly dust: Points<BufferGeometry, PointsMaterial>
  private readonly from = new Float32Array(MOTES * 3)
  private readonly middle = new Vector3()
  private placed = false
  private time = 0
  private light = 0

  constructor(random: () => number = Math.random) {
    this.scene.background = new Color(0x020304)
    for (let i = 0; i < MOTES; i++) {
      const angle = random() * 2 * Math.PI, far = 0.9 + 1.8 * random()
      this.from.set([Math.sin(angle) * far, -0.9 + 1.5 * random(), Math.cos(angle) * far], i * 3)
    }
    const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(MOTES * 3), 3))
    this.dust = new Points(geometry, new PointsMaterial({ color: 0xf0b667, size: 0.009, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
    this.dust.frustumCulled = false
    this.scene.add(this.dust, this.hint.mesh)
  }

  /** `leaving`: the house stands, the dust goes out. Returns true when it is dark. */
  update(dt: number, eyes: Vector3, ahead: Vector3, failed: boolean, leaving: boolean): boolean {
    this.time += dt
    if (!this.placed) this.middle.copy(eyes)
    this.placed = true
    const { position } = this.dust.geometry.attributes as { position: BufferAttribute }
    for (let i = 0; i < MOTES; i++) {
      const [x, y, z] = [this.from[i * 3] as number, this.from[i * 3 + 1] as number, this.from[i * 3 + 2] as number]
      const t = this.time * 0.17 + i * 1.7
      position.setXYZ(i, this.middle.x + x + 0.12 * Math.sin(t), this.middle.y + y + 0.10 * Math.sin(t * 0.7 + 2), this.middle.z + z + 0.12 * Math.cos(t * 0.9))
    }
    position.needsUpdate = true
    this.light += ((leaving ? 0 : 1) - this.light) * (1 - Math.exp(-dt * (leaving ? 7 : 0.9)))
    this.dust.material.opacity = this.light * (0.5 + 0.12 * Math.sin(this.time * 0.8))
    this.hint.show(dt, leaving ? null : failed ? 'failed' : this.time > 2.5 ? 'loading' : null, eyes, ahead)
    return leaving && this.light < 0.03
  }

  dispose(): void {
    this.dust.geometry.dispose()
    this.dust.material.dispose()
    this.hint.dispose()
  }
}
