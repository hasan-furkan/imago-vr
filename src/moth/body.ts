import { Matrix4, Vector3 } from 'three'

/** Her body as a hand feels it: round shapes on the bones that are drawn (the numbers are those of art/moth.py). */
export type Part = 'breast' | 'neck' | 'brow' | 'cheek' | 'eye'
interface Round { bone: 1 | 2 | 9; part: 'breast' | 'neck' | 'head' | 'eye'; at: Vector3; r: Vector3; fur: number }
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z)
const HEAD = v(0, 1.985, 0.085)
export const ROUNDS: readonly Round[] = [
  { bone: 1, part: 'breast', at: v(0, 1.665, 0), r: v(0.205, 0.275, 0.180), fur: 0.085 },
  { bone: 1, part: 'neck', at: v(0, 1.865, 0.03), r: v(0.150, 0.100, 0.140), fur: 0.085 },
  { bone: 2, part: 'head', at: HEAD, r: v(0.128, 0.118, 0.122), fur: 0.035 },
  { bone: 2, part: 'eye', at: v(-0.106, 1.993, 0.165), r: v(0.083, 0.088, 0.082), fur: 0.004 },
  { bone: 2, part: 'eye', at: v(0.106, 1.993, 0.165), r: v(0.083, 0.088, 0.082), fur: 0.004 },
  { bone: 9, part: 'breast', at: v(0, 1.33, -0.06), r: v(0.155, 0.150, 0.150), fur: 0.05 },
  { bone: 9, part: 'breast', at: v(0, 1.21, -0.24), r: v(0.115, 0.100, 0.170), fur: 0.05 },
]
/** Along one antenna, right side: root, two joints, tip; and the bone that carries each. */
const FEELER = [v(0.05, 2.083, 0.13), v(0.243, 2.341, 0.215), v(0.45, 2.462, 0.245), v(0.62, 2.49, 0.295)] as const

const q = new Vector3()

export class Body {
  private readonly inverse = new Map<number, Matrix4>([1, 2, 9].map(bone => [bone, new Matrix4()]))
  private bones: readonly Matrix4[] = []
  /** Left and right antenna: four places each. */
  readonly feelers: readonly (readonly Vector3[])[] = [0, 1].map(() => FEELER.map(() => new Vector3()))
  readonly head = new Vector3()
  readonly brow = new Vector3()
  /** The last answer of `nearest`: from the skin (m, negative inside), out of it, and which part it is. */
  far = 9
  readonly normal = new Vector3()
  part: Part = 'breast'
  /** Which side of her: -1 left, 1 right; and how long her hair is there (m). */
  side = 1
  fur = 0

  pose(bones: readonly Matrix4[]): void {
    this.bones = bones
    for (const [bone, inverse] of this.inverse) inverse.copy(bones[bone] as Matrix4).invert()
    for (const side of [0, 1] as const) FEELER.forEach((p, k) => {
      const to = (this.feelers[side] as readonly Vector3[])[k] as Vector3
      to.set(side ? p.x : -p.x, p.y, p.z).applyMatrix4(bones[3 + side * 3 + Math.min(k, 2)] as Matrix4)
    })
    this.head.copy(HEAD).applyMatrix4(bones[2] as Matrix4)
    this.brow.set(0, 2.06, 0.175).applyMatrix4(bones[2] as Matrix4)
  }

  /** The nearest of her round parts to a place in the house. */
  nearest(p: Vector3): number {
    this.far = 9
    for (const round of ROUNDS) {
      q.copy(p).applyMatrix4(this.inverse.get(round.bone) as Matrix4)
      const { x, y, z } = q
      q.sub(round.at)
      const { r } = round
      const a = Math.hypot(q.x / r.x, q.y / r.y, q.z / r.z)
      q.set(q.x / (r.x * r.x), q.y / (r.y * r.y), q.z / (r.z * r.z))
      const b = q.length()
      const far = b < 1e-6 ? -Math.min(r.x, r.y, r.z) : a * (a - 1) / b
      if (far >= this.far) continue
      this.far = far
      if (b < 1e-6) q.set(0, 0, 1)
      this.normal.copy(q).transformDirection(this.bones[round.bone] as Matrix4)
      this.fur = round.fur
      this.side = x < 0 ? -1 : 1
      this.part = round.part === 'head' ? (y > 2.03 || (z > 0.16 && y > 1.98) ? 'brow' : 'cheek') : round.part
    }
    return this.far
  }

  /** From a place to an antenna (m). */
  toFeeler(side: 0 | 1, p: Vector3): number {
    const line = this.feelers[side] as readonly Vector3[]
    let least = 9
    for (let k = 0; k < 3; k++) {
      const a = line[k] as Vector3
      const b = line[k + 1] as Vector3
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dz = b.z - a.z
      const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / (dx * dx + dy * dy + dz * dz)))
      least = Math.min(least, Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t, p.z - a.z - dz * t))
    }
    return least
  }
}
