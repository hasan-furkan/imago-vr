import { Vector3 } from 'three'
import { FOREARM, ROOT, boneOf, chain, type RestPose } from './handBones'
import { FINGER_BASES, WRIST, at } from './joints'

/** Distance to a cone with round ends: two spheres and the skin between them. */
export class RoundCone {
  private readonly dx: number
  private readonly dy: number
  private readonly dz: number
  private readonly l2: number
  private readonly rr: number
  private readonly a2: number
  private readonly il2: number
  readonly radius: number

  constructor(readonly a: Vector3, readonly b: Vector3, private readonly r1: number, private readonly r2: number) {
    this.dx = b.x - a.x
    this.dy = b.y - a.y
    this.dz = b.z - a.z
    this.l2 = Math.max(1e-10, this.dx ** 2 + this.dy ** 2 + this.dz ** 2)
    this.rr = r1 - r2
    this.a2 = this.l2 - this.rr * this.rr
    this.il2 = 1 / this.l2
    this.radius = Math.max(r1, r2)
  }

  distance(x: number, y: number, z: number): number {
    const px = x - this.a.x
    const py = y - this.a.y
    const pz = z - this.a.z
    if (this.a2 <= 0) {
      // One sphere swallows the other.
      return this.rr > 0 ? Math.hypot(px, py, pz) - this.r1 : Math.hypot(px - this.dx, py - this.dy, pz - this.dz) - this.r2
    }
    const along = px * this.dx + py * this.dy + pz * this.dz
    const rest = along - this.l2
    const qx = px * this.l2 - this.dx * along
    const qy = py * this.l2 - this.dy * along
    const qz = pz * this.l2 - this.dz * along
    const x2 = qx * qx + qy * qy + qz * qz
    const y2 = along * along * this.l2
    const z2 = rest * rest * this.l2
    const k = Math.sign(this.rr) * this.rr * this.rr * x2
    if (Math.sign(rest) * this.a2 * z2 > k) return Math.sqrt(x2 + z2) * this.il2 - this.r2
    if (Math.sign(along) * this.a2 * y2 < k) return Math.sqrt(x2 + y2) * this.il2 - this.r1
    return (Math.sqrt(x2 * this.a2 * this.il2) + along * this.rr) * this.il2 - this.r1
  }
}

/** Union of two distances with a soft seam of width `k`. */
const melt = (p: number, q: number, k: number): number => {
  const h = Math.max(k - Math.abs(p - q), 0) / k
  return Math.min(p, q) - h * h * k * 0.25
}

export const FOREARM_LENGTH = 0.25

interface BoneCone { cone: RoundCone; bone: number }

/** The resting hand as a distance field: negative inside. */
export class HandField {
  private readonly palm: RoundCone[] = []
  private readonly web: RoundCone[]
  private readonly arm: [RoundCone, RoundCone]
  /** Phalanges, thumb first. */
  readonly fingers: BoneCone[][]
  /** Metacarpals, thumb first. */
  private readonly roots: BoneCone[]
  readonly min = new Vector3(Infinity, Infinity, Infinity)
  readonly max = new Vector3(-Infinity, -Infinity, -Infinity)

  constructor(readonly rest: RestPose, readonly radii: Float32Array) {
    const p = (j: number): Vector3 => rest.positions[j] as Vector3
    const r = (j: number): number => at(radii, j)
    const cone = (i: number, j: number, ri = r(i), rj = r(j)): RoundCone => new RoundCone(p(i), p(j), ri, rj)
    // A palm joint's radius reaches through half the palm; used sideways it would make the hand too wide.
    const thick = (j: number): number => Math.min(r(j), 0.0175)
    const thumb = cone(1, 2, thick(1), r(2) * 1.08)
    const rays = FINGER_BASES.map(base => cone(base, base + 1, thick(base) * 0.9, r(base + 1) * 1.05))
    this.roots = [{ cone: thumb, bone: boneOf(1) }, ...rays.map((ray, f) => ({ cone: ray, bone: boneOf(FINGER_BASES[f] as number) }))]
    this.palm.push(...rays, ...FINGER_BASES.map(base => cone(WRIST, base, r(WRIST) * 0.6, thick(base) * 0.8)))
    for (let f = 0; f < 3; f++) {
      const i = FINGER_BASES[f] as number
      const j = FINGER_BASES[f + 1] as number
      this.palm.push(cone(i + 1, j + 1, r(i + 1) * 0.9, r(j + 1) * 0.9), cone(i, j, thick(i) * 0.85, thick(j) * 0.85))
    }
    this.web = [
      thumb, cone(WRIST, 1, r(WRIST) * 0.58, thick(1) * 0.85),
      new RoundCone(p(1).clone().lerp(p(2), 0.75), p(5).clone().lerp(p(6), 0.6), r(2) * 0.75, r(6) * 0.75),
    ]
    const phalanges = (first: number, count: number): BoneCone[] =>
      chain(first, count).map(bone => ({ cone: cone(bone.joint, bone.next), bone: boneOf(bone.joint) }))
    this.fingers = [phalanges(2, 2), ...FINGER_BASES.map(base => phalanges(base + 1, 3))]
    const w = r(WRIST)
    const half = (s: number): RoundCone => {
      const start = p(WRIST).clone().add(new Vector3(s * w * 0.5, 0, 0))
      return new RoundCone(start, start.clone().add(new Vector3(s * w * 0.3, 0, FOREARM_LENGTH)), w * 0.74, w * 1.3)
    }
    this.arm = [half(-1), half(1)]
    for (const each of [...this.palm, ...this.web, ...this.arm, ...this.fingers.flat().map(f => f.cone)]) {
      for (const end of [each.a, each.b]) {
        this.min.min(end.clone().subScalar(each.radius))
        this.max.max(end.clone().addScalar(each.radius))
      }
    }
  }

  armDistance(x: number, y: number, z: number): number {
    return melt(this.arm[0].distance(x, y, z), this.arm[1].distance(x, y, z), 0.02)
  }

  distance(x: number, y: number, z: number): number {
    let palm = this.armDistance(x, y, z)
    for (const cone of this.palm) palm = melt(palm, cone.distance(x, y, z), 0.011)
    for (const cone of this.web) palm = melt(palm, cone.distance(x, y, z), 0.014)
    let result = palm
    for (let f = 0; f < this.fingers.length; f++) {
      let finger = Infinity
      for (const { cone } of this.fingers[f] as BoneCone[]) finger = Math.min(finger, cone.distance(x, y, z))
      // Fingers melt into the palm, never into each other.
      result = Math.min(result, melt(palm, finger, f === 0 ? 0.01 : 0.007))
    }
    return result
  }

  /** The (at most four) bones that move a point of the skin, with shares that add up to 1. */
  weights(x: number, y: number, z: number): [number, number][] {
    const t = Math.min(1, Math.max(0, (z + 0.004) / 0.034))
    const armShare = t * t * (3 - 2 * t)
    if (armShare >= 1) return [[FOREARM, 1]]
    const distances = this.fingers.map(finger => Math.min(...finger.map(f => f.cone.distance(x, y, z))))
    const nearest = distances.indexOf(Math.min(...distances))
    const candidates: [bone: number, distance: number, spread: number][] = []
    this.fingers.forEach((finger, f) => {
      // Between two fingers the skin belongs to both; on a finger it belongs to that finger alone.
      const spread = f === nearest ? 0.01 : 0.0035
      for (const { cone, bone } of finger) candidates.push([bone, cone.distance(x, y, z), spread])
    })
    for (const { cone, bone } of this.roots) candidates.push([bone, cone.distance(x, y, z), 0.012])
    for (let i = FINGER_BASES.length; i < this.palm.length; i++) {
      candidates.push([ROOT, (this.palm[i] as RoundCone).distance(x, y, z) + 0.004, 0.012])
    }
    const least = Math.min(this.armDistance(x, y, z) + 0.004, ...candidates.map(each => each[1]))
    const shares = new Map<number, number>([[ROOT, 1e-4]])
    for (const [bone, distance, spread] of candidates) {
      const w = Math.max(0, 1 - (distance - least) / spread) ** 2
      if (w > 0) shares.set(bone, Math.max(shares.get(bone) ?? 0, w))
    }
    const strongest = [...shares].sort((p, q) => q[1] - p[1]).slice(0, armShare > 0 ? 3 : 4)
    const sum = strongest.reduce((s, [, w]) => s + w, 0)
    const result = strongest.map(([bone, w]): [number, number] => [bone, (w / sum) * (1 - armShare)])
    if (armShare > 0) result.push([FOREARM, armShare])
    return result
  }
}
