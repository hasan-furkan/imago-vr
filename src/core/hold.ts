import { Matrix4, Quaternion, Vector3 } from 'three'
import { palmFrame } from './handBones'
import { HAND_FLOATS, JOINTS, JOINT_STRIDE, WRIST, at, distanceBetween, type HandSide } from './joints'
import poses from './poses.json'

/** How a hand looks that is closed round something thin. The poses come from the emulator package, not from a person. */
const sided = (pose: readonly number[], side: HandSide): Float32Array => {
  const result = Float32Array.from(pose)
  if (side === 0) {
    for (let o = 0; o < HAND_FLOATS; o += JOINT_STRIDE) {
      result[o] = -at(result, o)
      result[o + 4] = -at(result, o + 4)
      result[o + 5] = -at(result, o + 5)
    }
  }
  return result
}
const OPEN = [sided(poses.open, 0), sided(poses.open, 1)] as const
export const openHand = (side: HandSide): Float32Array => OPEN[side]

const p = new Vector3()
const q = new Quaternion()
const r = new Quaternion()
const x = new Vector3()
const y = new Vector3()
const z = new Vector3()
const matrix = new Matrix4()
const palm = new Matrix4()

function mix(a: Float32Array, b: Float32Array, share: number, target: Float32Array): Float32Array {
  for (let o = 0; o < HAND_FLOATS; o += JOINT_STRIDE) {
    for (let k = 0; k < 3; k++) target[o + k] = at(a, o + k) + (at(b, o + k) - at(a, o + k)) * share
    q.fromArray(a, o + 3).slerp(r.fromArray(b, o + 3), share).toArray(target, o + 3)
    target[o + 7] = at(a, o + 7) + (at(b, o + 7) - at(a, o + 7)) * share
  }
  return target
}
/** Tighter than round a controller, as the handle is a wire. In the frame of its own palm. */
const CLOSED = ([0, 1] as const).map(side => {
  const pose = mix(sided(poses.grip, side), sided(poses.fist, side), 0.55, new Float32Array(HAND_FLOATS))
  palmFrame(pose, side, palm)
  return place(pose, palm.clone().invert(), 1, pose)
}) as [Float32Array, Float32Array]

function place(pose: Float32Array, by: Matrix4, size: number, target: Float32Array): Float32Array {
  r.setFromRotationMatrix(by)
  for (let o = 0; o < JOINTS * JOINT_STRIDE; o += JOINT_STRIDE) {
    p.fromArray(pose, o).multiplyScalar(size).applyMatrix4(by).toArray(target, o)
    q.fromArray(pose, o + 3).premultiply(r).toArray(target, o + 3)
    target[o + 7] = at(pose, o + 7)
  }
  return target
}

const RING = [6, 11, 16, 8, 13, 18] as const
/** Middle of the ring that closed fingers make: between the knuckles and the last finger joints. */
export function ringOf(joints: ArrayLike<number>, target: Vector3): Vector3 {
  target.set(0, 0, 0)
  for (const j of RING) {
    target.x += at(joints, j * JOINT_STRIDE) / RING.length
    target.y += at(joints, j * JOINT_STRIDE + 1) / RING.length
    target.z += at(joints, j * JOINT_STRIDE + 2) / RING.length
  }
  return target
}
const HOLLOW = CLOSED.map(pose => ringOf(pose, new Vector3())) as [Vector3, Vector3]
export const palmLength = (joints: ArrayLike<number>): number => distanceBetween(joints, WRIST, joints, 11 * JOINT_STRIDE) || 0.09
const LENGTH = palmLength(CLOSED[1])

interface Place { x: number; y: number; z: number }
/** Where the hollow of the fist is or would be, and the line through it. Fingers that are measured badly do not move it. */
export function gripOf(joints: ArrayLike<number>, side: HandSide, hollow: Place, axis: Place): void {
  const size = palmFrame(joints, side, palm) / LENGTH
  p.copy(HOLLOW[side]).multiplyScalar(size).applyMatrix4(palm)
  hollow.x = p.x
  hollow.y = p.y
  hollow.z = p.z
  p.setFromMatrixColumn(palm, 0)
  axis.x = p.x
  axis.y = p.y
  axis.z = p.z
}

/** How a fist lies on what it holds: which way round (0: not known yet), and, if it must not turn at all, where the hand's own z points. */
export interface Lies { sign: number; back: Vector3 | null }

const closed = new Float32Array(HAND_FLOATS)
/**
 * The hand as it is shown: closed round the line `along` at `bar`, turned round it as the real hand is, in the real
 * hand's size. `share` leads over from the tracked hand.
 */
export function holdBar(joints: Float32Array, side: HandSide, bar: Vector3, along: Vector3, share: number, lies?: Lies): void {
  if (share <= 0) return
  const size = palmFrame(joints, side, palm) / LENGTH
  x.setFromMatrixColumn(palm, 0)
  z.setFromMatrixColumn(palm, 2)
  const dot = x.dot(along)
  if (lies) {
    // Once closed, a fist does not turn over: measured fingers behind iron may.
    if (lies.sign === 0 || (!lies.back && dot * lies.sign < -0.5)) lies.sign = dot < 0 ? -1 : 1
    if (lies.back) z.copy(lies.back)
  }
  const sign = lies ? lies.sign : dot < 0 ? -1 : 1
  x.copy(along).multiplyScalar(sign)
  z.addScaledVector(x, -z.dot(x))
  if (z.lengthSq() < 0.05) z.set(0, 0, 1).addScaledVector(x, -x.z)
  z.normalize()
  y.crossVectors(z, x)
  matrix.makeBasis(x, y, z).setPosition(0, 0, 0)
  p.copy(HOLLOW[side]).multiplyScalar(size).applyMatrix4(matrix)
  matrix.setPosition(p.subVectors(bar, p))
  place(CLOSED[side], matrix, size, closed)
  mix(joints, closed, Math.min(1, share), joints)
}

/** A hand for pictures and tests: `amount` closed, its hollow at `at`, turned by `turn` (palm down, fingers along -z). */
export function poseHand(side: HandSide, hollow: Vector3, turn: Quaternion, amount: number, target: Float32Array): Float32Array {
  palmFrame(OPEN[side], side, palm)
  const open = place(OPEN[side], palm.invert(), 1, new Float32Array(HAND_FLOATS))
  mix(open, CLOSED[side], amount, closed)
  matrix.makeRotationFromQuaternion(turn)
  p.copy(HOLLOW[side]).applyMatrix4(matrix)
  matrix.setPosition(p.subVectors(hollow, p))
  return place(closed, matrix, 1, target)
}
