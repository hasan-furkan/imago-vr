import { Matrix4, Vector3 } from 'three'
import { palmFrame } from '../core/handBones'
import { JOINT_STRIDE, TIPS, WRIST, distanceBetween, type HandSide } from '../core/joints'
import { clamp, smoothstep } from '../core/noise'
import type { Palm } from './touch'

const frame = new Matrix4()
const skin = new Vector3()
const out = new Vector3()

/** The skin in the middle of a palm, from the measured joints, and how clearly it is offered: flat, and turned up. */
export function palmOf(joints: ArrayLike<number>, side: HandSide, to: Palm): Palm {
  const size = palmFrame(joints, side, frame)
  // Wrist to knuckle is `size`; the skin of the palm lies a finger's breadth under the bones.
  skin.set(0, -0.20 * size, -0.62 * size).applyMatrix4(frame)
  out.setFromMatrixColumn(frame, 1)
  let far = 0
  for (const j of TIPS) if (j !== TIPS[0]) far += distanceBetween(joints, WRIST, joints, j * JOINT_STRIDE) / 4 / size
  to.x = skin.x
  to.y = skin.y
  to.z = skin.z
  to.open = clamp((far - 1.25) / 0.45) * smoothstep(-0.15, 0.35, -out.y)
  to.nx = -out.x
  to.ny = -out.y
  to.nz = -out.z
  to.side = side
  return to
}
