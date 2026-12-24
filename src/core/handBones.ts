import { Matrix4, Quaternion, Vector3 } from 'three'
import { FINGER_BASES, JOINTS, JOINT_STRIDE, WRIST, at, distanceBetween, type HandSide } from './joints'

/**
 * Bones from recorded joints. Each bone gets a frame from two joint positions and the recorded hinge
 * axis. The same rule is used for the resting hand and for every replayed frame, so the surface
 * follows the recorded joints exactly, whatever small differences the headset has between where a
 * joint points and where the next one is.
 */
export interface Bone { joint: number; next: number }
export const chain = (first: number, length: number): Bone[] =>
  Array.from({ length }, (_, i) => ({ joint: first + i, next: first + i + 1 }))

/** Bones 0 (hand root), 1 (forearm), then thumb (3) and four fingers (4 each). */
export const BONES: readonly Bone[] = [
  { joint: WRIST, next: 11 }, { joint: WRIST, next: 11 },
  ...chain(1, 3), ...FINGER_BASES.flatMap(base => chain(base, 4)),
]
export const ROOT = 0
export const FOREARM = 1
export const boneOf = (joint: number): number => BONES.findIndex((b, i) => i > 1 && b.joint === joint)

const INDEX_KNUCKLE = 6
const MIDDLE_KNUCKLE = 11
const LITTLE_KNUCKLE = 21

const hinge = new Vector3()
const turn = new Quaternion()
const zAxis = new Vector3()
const yAxis = new Vector3()
const a = new Vector3()
const b = new Vector3()
const c = new Vector3()
const d = new Vector3()

/** Frame at `origin` with -z towards `next`; `x` is made perpendicular. Returns the bone's length. */
export function frameFrom(origin: Vector3, next: Vector3, x: Vector3, target: Matrix4): number {
  zAxis.subVectors(origin, next)
  const length = zAxis.length() || 1e-4
  zAxis.divideScalar(length)
  x.addScaledVector(zAxis, -x.dot(zAxis))
  if (x.lengthSq() < 1e-8) x.set(1, 0, 0).addScaledVector(zAxis, -zAxis.x)
  x.normalize()
  yAxis.crossVectors(zAxis, x)
  target.makeBasis(x, yAxis, zAxis).setPosition(origin)
  return length
}

const joint = (hand: ArrayLike<number>, j: number, target: Vector3): Vector3 =>
  target.set(at(hand, j * JOINT_STRIDE), at(hand, j * JOINT_STRIDE + 1), at(hand, j * JOINT_STRIDE + 2))

/**
 * Frame of the palm: origin at the wrist, -z to the middle knuckle, y out of the back of the hand.
 * Returns the distance from wrist to knuckle.
 */
export function palmFrame(hand: ArrayLike<number>, side: HandSide, target: Matrix4): number {
  joint(hand, WRIST, a)
  joint(hand, MIDDLE_KNUCKLE, b)
  joint(hand, INDEX_KNUCKLE, c)
  joint(hand, LITTLE_KNUCKLE, d)
  // Across the knuckles, pointing to the person's right when the back of the hand is up.
  return frameFrom(a, b, side === 1 ? hinge.subVectors(d, c) : hinge.subVectors(c, d), target)
}

/** Frames of all bones for one recorded hand. Lengths along the bones are returned in `lengths`. */
export function boneFrames(hand: ArrayLike<number>, side: HandSide, frames: Matrix4[], lengths: Float32Array): void {
  const root = frames[ROOT] as Matrix4
  lengths[ROOT] = palmFrame(hand, side, root)
  // The forearm was not recorded. It continues the hand, but a bent wrist must not put it into the desk.
  const e = root.elements
  d.set(e[8], Math.max(e[9], 0.08), e[10]).normalize()
  lengths[FOREARM] = frameFrom(a, b.copy(a).sub(d), hinge.set(e[0], e[1], e[2]), frames[FOREARM] as Matrix4)
  for (let i = 2; i < BONES.length; i++) {
    const bone = BONES[i] as Bone
    const q = bone.joint * JOINT_STRIDE + 3
    turn.set(at(hand, q), at(hand, q + 1), at(hand, q + 2), at(hand, q + 3))
    hinge.set(1, 0, 0).applyQuaternion(turn)
    lengths[i] = frameFrom(joint(hand, bone.joint, a), joint(hand, bone.next, b), hinge, frames[i] as Matrix4)
  }
}

/** The person's own measures, averaged over frames: joints in the frame of the hand root. */
export class HandMeasure {
  readonly positions = Array.from({ length: JOINTS }, () => new Vector3())
  readonly radii = new Float32Array(JOINTS)
  readonly lengths = new Float32Array(BONES.length)
  readonly thumbHinge = new Vector3()
  samples = 0
  private readonly frames = BONES.map(() => new Matrix4())
  private readonly now = new Float32Array(BONES.length)

  constructor(readonly side: HandSide) {}

  /** A sample that cannot be a hand never enters the averages: one number that is none would spoil them for good. */
  add(hand: ArrayLike<number>): boolean {
    if (!isMeasurable(hand)) return false
    boneFrames(hand, this.side, this.frames, this.now)
    const n = ++this.samples
    const inverse = (this.frames[ROOT] as Matrix4).clone().invert()
    for (let j = 0; j < JOINTS; j++) {
      joint(hand, j, a).applyMatrix4(inverse)
      ;(this.positions[j] as Vector3).lerp(a, 1 / n)
      this.radii[j] = at(this.radii, j) + (at(hand, j * JOINT_STRIDE + 7) - at(this.radii, j)) / n
    }
    for (let i = 0; i < BONES.length; i++) this.lengths[i] = at(this.lengths, i) + (at(this.now, i) - at(this.lengths, i)) / n
    const thumb = (this.frames[2] as Matrix4).elements
    a.set(thumb[0], thumb[1], thumb[2]).transformDirection(inverse)
    this.thumbHinge.lerp(a, 1 / n)
    return true
  }
}

/** Bones of people, children included, and the thickness of their fingers and palms (m). */
const BONE = { least: 0.004, most: 0.16 }
const PALM_LEAST = 0.04
const RADIUS = { least: 0.002, most: 0.045 }
export const isRadius = (radius: number): boolean => radius >= RADIUS.least && radius <= RADIUS.most

/** All joints are where a hand can have them, as far as one can tell from one moment. */
export function isHand(hand: ArrayLike<number>): boolean {
  for (let o = 0; o < JOINTS * JOINT_STRIDE; o += JOINT_STRIDE) {
    let turns = 0
    for (let c = 0; c < 7; c++) {
      const value = hand[o + c] as number
      if (!Number.isFinite(value)) return false
      if (c > 2) turns += value * value
    }
    if (turns < 0.5) return false
  }
  return distanceBetween(hand, WRIST, hand, MIDDLE_KNUCKLE * JOINT_STRIDE) > PALM_LEAST
}

/** Good enough to take the person's own measures from it. */
export function isMeasurable(hand: ArrayLike<number>): boolean {
  if (!isHand(hand)) return false
  for (let j = 0; j < JOINTS; j++) if (!isRadius(at(hand, j * JOINT_STRIDE + 7))) return false
  for (const { joint: from, next } of BONES) {
    const length = distanceBetween(hand, from * JOINT_STRIDE, hand, next * JOINT_STRIDE)
    if (length < BONE.least || length > BONE.most) return false
  }
  return true
}

export interface RestPose {
  positions: Vector3[]
  frames: Matrix4[]
  lengths: Float32Array
}

/** Own bone lengths and palm, fingers straight and spread, so that the skin can be grown around them. */
export function restPose(m: HandMeasure): RestPose {
  const positions = m.positions.map(p => p.clone())
  const p = (j: number): Vector3 => positions[j] as Vector3
  const frames = BONES.map(() => new Matrix4())
  const frame = (j: number): Matrix4 => frames[boneOf(j)] as Matrix4
  const length = (j: number): number => at(m.lengths, boneOf(j))

  // Angles of the four fingers seen from above, positive to the right.
  const angles = FINGER_BASES.map(base => Math.atan2(p(base + 1).x, -p(base + 1).z) * 0.9)
  const fromLeft = m.side === 1 ? [0, 1, 2, 3] : [3, 2, 1, 0]
  const least = 0.17
  for (let pass = 0; pass < 6; pass++) {
    for (let k = 0; k < 3; k++) {
      const left = fromLeft[k] as number
      const right = fromLeft[k + 1] as number
      const missing = least - ((angles[right] as number) - (angles[left] as number))
      if (missing > 0) {
        angles[left] = (angles[left] as number) - missing / 2
        angles[right] = (angles[right] as number) + missing / 2
      }
    }
  }
  FINGER_BASES.forEach((base, f) => {
    const direction = new Vector3(Math.sin(angles[f] as number), 0, -Math.cos(angles[f] as number))
    for (let j = base + 1; j < base + 4; j++) p(j + 1).copy(p(j)).addScaledVector(direction, length(j))
    for (let j = base; j < base + 4; j++) frameFrom(p(j), p(j + 1), new Vector3(1, 0, 0), frame(j))
  })

  // The thumb keeps its own plane, turned away from the index finger far enough to stay separate.
  const thumbSide = m.side === 1 ? -1 : 1
  const direction = p(2).clone().sub(p(1)).normalize()
  const hingeAxis = m.thumbHinge.clone()
  const open = (Math.atan2(direction.x, -direction.z) - (angles[0] as number)) * thumbSide
  if (open < 0.8) {
    const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -(0.8 - open) * thumbSide)
    direction.applyQuaternion(rotation)
    hingeAxis.applyQuaternion(rotation)
  }
  for (let j = 1; j < 4; j++) p(j + 1).copy(p(j)).addScaledVector(direction, length(j))
  for (let j = 1; j < 4; j++) frameFrom(p(j), p(j + 1), hingeAxis.clone(), frame(j))
  return { positions, frames, lengths: m.lengths.slice() }
}
