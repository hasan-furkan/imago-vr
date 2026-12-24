import { Matrix4, Vector3 } from 'three'

/** Joints of the four legs as they were modelled (art/moth.py): left fore, left middle, right fore, right middle. */
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z)
const FORE = [v(0.113, 1.5533, 0.1237), v(0.2153, 1.456, 0.2383), v(0.1527, 1.1719, 0.2313), v(0.1407, 1.1361, 0.267)] as const
const MIDDLE = [v(0.161, 1.4853, 0.0363), v(0.3033, 1.4147, 0.1213), v(0.2308, 1.1655, 0.1077), v(0.2315, 1.1339, 0.1467)] as const
const mirrored = (p: Vector3): Vector3 => v(-p.x, p.y, p.z)
type Joints = readonly [hip: Vector3, knee: Vector3, ankle: Vector3, tip: Vector3]
export const LEGS: readonly Joints[] = [FORE.map(mirrored), MIDDLE.map(mirrored), FORE, MIDDLE] as unknown as readonly Joints[]
/** Which leg reaches out to the left (0) and to the right (1). */
export const REACHING = [0, 2] as const
export const FEET_AT = 1.13

const direction = new Vector3()
const side = new Vector3()
const up = new Vector3()
/** A frame at `from` with y along the bone; `bend` lies in the plane of the leg. */
function frame(from: Vector3, to: Vector3, bend: Vector3, target: Matrix4): Matrix4 {
  direction.subVectors(to, from).normalize()
  side.crossVectors(direction, bend)
  if (side.lengthSq() < 1e-10) side.set(1, 0, 0).cross(direction)
  side.normalize()
  up.crossVectors(side, direction)
  return target.makeBasis(side, direction, up).setPosition(from)
}
/** Which way the knee stands out of the line from hip to ankle. */
function outward(hip: Vector3, knee: Vector3, ankle: Vector3, target: Vector3): Vector3 {
  direction.subVectors(ankle, hip).normalize()
  target.subVectors(knee, hip)
  return target.addScaledVector(direction, -target.dot(direction)).normalize()
}

export class Leg {
  /** For the skin: upper, lower, foot. */
  readonly bones = [new Matrix4(), new Matrix4(), new Matrix4()] as const
  readonly hip = new Vector3()
  readonly knee = new Vector3()
  readonly ankle = new Vector3()
  readonly tip = new Vector3()
  /** Without stretching, from the hip to the ankle (m). */
  readonly reach: number
  private readonly upper: number
  private readonly lower: number
  private readonly bend = new Vector3()
  private readonly pole = new Vector3()
  private readonly still: readonly [Matrix4, Matrix4, Matrix4]
  private readonly foot = new Vector3()

  constructor(private readonly rest: Joints) {
    const [hip, knee, ankle, tip] = rest
    this.upper = hip.distanceTo(knee)
    this.lower = knee.distanceTo(ankle)
    this.reach = (this.upper + this.lower) * 0.995
    outward(hip, knee, ankle, this.bend)
    this.still = [frame(hip, knee, this.bend, new Matrix4()).invert(), frame(knee, ankle, this.bend, new Matrix4()).invert(), frame(ankle, tip, this.bend, new Matrix4()).invert()]
  }

  /**
   * Puts the claws at `tip` (house), or as near as the leg can without stretching. `body` carries the hip, `foot` points
   * from the ankle to the claws.
   */
  solve(body: Matrix4, tip: Vector3, foot: Vector3): void {
    const { hip, knee, ankle, upper, lower, pole, bones, still } = this
    hip.copy(this.rest[0]).applyMatrix4(body)
    pole.copy(this.bend).transformDirection(body)
    ankle.subVectors(tip, foot)
    direction.subVectors(ankle, hip)
    const far = direction.length() || 1e-6
    const d = Math.min(this.reach, Math.max(Math.abs(upper - lower) * 1.05, far))
    direction.divideScalar(far)
    ankle.copy(hip).addScaledVector(direction, d)
    this.tip.copy(ankle).add(foot)
    pole.addScaledVector(direction, -pole.dot(direction))
    if (pole.lengthSq() < 1e-6) pole.set(0, 1, 0).addScaledVector(direction, -direction.y)
    pole.normalize()
    const along = (d * d + upper * upper - lower * lower) / (2 * d)
    knee.copy(hip).addScaledVector(direction, along).addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - along * along)))
    frame(hip, knee, pole, bones[0]).multiply(still[0])
    frame(knee, ankle, pole, bones[1]).multiply(still[1])
    frame(ankle, this.tip, pole, bones[2]).multiply(still[2])
  }

  /** From the ankle to the claws as modelled. */
  get instep(): Vector3 { return this.foot.subVectors(this.rest[3], this.rest[2]) }
}
