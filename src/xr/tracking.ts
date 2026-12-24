import { Matrix4, Quaternion, Vector3 } from 'three'
import { isHand, isRadius } from '../core/handBones'
import { HAND_FLOATS, JOINTS, JOINT_NAMES, JOINT_STRIDE, at, type HandSide } from '../core/joints'

const matrix = new Matrix4()
const position = new Vector3()
const rotation = new Quaternion()
const scale = new Vector3()

/** Part of WebXR Hand Input, missing in the type package. Both return false unless every joint is known. */
interface FastFrame extends XRFrame {
  fillPoses(spaces: XRSpace[], base: XRSpace, transforms: Float32Array): boolean
  fillJointRadii(joints: XRJointSpace[], radii: Float32Array): boolean
}

/** Radii of an ordinary hand (m), in the order of the joints: for a joint of which the headset never told one. */
const USUAL_RADII = [
  0.0215, 0.0194, 0.0123, 0.0098, 0.0088, 0.0212, 0.0103, 0.0085, 0.0076, 0.0066, 0.0212, 0.0112, 0.008,
  0.0076, 0.0066, 0.0191, 0.0099, 0.0076, 0.0072, 0.0062, 0.0181, 0.0085, 0.0068, 0.0064, 0.0054,
] as const

/**
 * The person's hands in this frame, in the session's space. This is the only place where joints come
 * in. What cannot be a hand counts as not seen; a radius that is none is replaced by the last good one.
 * So everything behind this line may trust that all numbers are numbers.
 */
export class HandReader {
  private readonly buffers = [new Float32Array(HAND_FLOATS), new Float32Array(HAND_FLOATS)] as const
  private readonly poses = new Float32Array(JOINTS * 16)
  private readonly radii = new Float32Array(JOINTS)
  readonly hands: [Float32Array | null, Float32Array | null] = [null, null]
  /** False if a radius had to be replaced: enough to draw and to touch with, not to measure the person by. */
  readonly exact: [boolean, boolean] = [true, true]
  /** Frames in which the headset told of a hand that was none, and of a radius that was none. */
  readonly refused: [number, number] = [0, 0]
  readonly repaired: [number, number] = [0, 0]
  private readonly goodRadii = [Float32Array.from(USUAL_RADII), Float32Array.from(USUAL_RADII)] as const
  /** Controllers are held instead of bare hands. */
  controllers = false

  read(frame: XRFrame, space: XRReferenceSpace): void {
    this.hands[0] = this.hands[1] = null
    this.controllers = false
    for (const source of frame.session.inputSources) {
      if (!source.hand) {
        if (source.targetRayMode === 'tracked-pointer' && source.gripSpace) this.controllers = true
        continue
      }
      const side = source.handedness === 'left' ? 0 : source.handedness === 'right' ? 1 : null
      if (side !== null && this.readHand(frame, space, source.hand, side)) this.hands[side] = this.buffers[side]
    }
  }

  private readonly spaces = new WeakMap<XRHand, XRJointSpace[]>()

  /** They stay the same as long as the hand object does. */
  private findJoints(hand: XRHand): XRJointSpace[] | null {
    const joints: XRJointSpace[] = []
    for (const name of JOINT_NAMES) {
      const joint = hand.get(name)
      if (!joint) return null
      joints.push(joint)
    }
    this.spaces.set(hand, joints)
    return joints
  }

  private readHand(frame: XRFrame, space: XRReferenceSpace, hand: XRHand, side: HandSide): boolean {
    const joints = this.spaces.get(hand) ?? this.findJoints(hand)
    if (!joints) return false
    const fast = frame as FastFrame
    if (!fast.fillPoses(joints, space, this.poses) || !fast.fillJointRadii(joints, this.radii)) return false
    const target = this.buffers[side]
    const good = this.goodRadii[side]
    let exact = true
    for (let j = 0; j < JOINTS; j++) {
      matrix.fromArray(this.poses, j * 16).decompose(position, rotation, scale)
      position.toArray(target, j * JOINT_STRIDE)
      rotation.toArray(target, j * JOINT_STRIDE + 3)
      const radius = at(this.radii, j)
      if (isRadius(radius)) good[j] = radius
      else exact = false
      target[j * JOINT_STRIDE + 7] = at(good, j)
    }
    if (!isHand(target)) {
      this.refused[side]++
      return false
    }
    this.exact[side] = exact
    if (!exact) this.repaired[side]++
    return true
  }
}

