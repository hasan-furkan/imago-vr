import { Group, Matrix4, Quaternion, Vector3 } from 'three'
import { expect, test } from 'vitest'
import { palmFrame } from '../core/handBones'
import { poseHand } from '../core/hold'
import { HAND_FLOATS } from '../core/joints'
import { SPOTS } from '../moth/places'
import { Sleeve } from './sleeve'

const DT = 1 / 72
const joints = new Float32Array(HAND_FLOATS)
const frame = new Matrix4()
const at = (sleeve: Sleeve, side: 0 | 1, hand: Vector3, eye: Vector3): number => {
  poseHand(side, hand, new Quaternion(), 0.2, joints)
  palmFrame(joints, side, frame)
  sleeve.show(DT, joints, eye, 0, new Vector3().setFromMatrixColumn(frame, 2), SPOTS.rim)
  return sleeve.short.value
}

test('an arm before her face, or close to the eyes, is only a cuff; one that is stretched out low is whole', () => {
  for (const [eyes, low] of [[1.16 + 0.34, 0.6], [1.62, 0.6]] as const) for (const side of [0, 1] as const) {
    const eye = new Vector3(0, eyes, 2.25)
    // Her brow and eye.
    expect(at(new Sleeve(side, new Group()), side, new Vector3(-0.42, 1.72, 1.62), eye)).toBeGreaterThan(0.9)
    expect(at(new Sleeve(side, new Group()), side, new Vector3(side ? 0.4 : -0.55, eyes - low, 1.75), eye), `${eyes} ${side}`).toBeLessThan(0.35)
  }
})
test('it changes without a switch', () => {
  const sleeve = new Sleeve(1, new Group())
  const eye = new Vector3(0, 1.5, 2.25)
  let before = at(sleeve, 1, new Vector3(0.4, 1.05, 1.75), eye)
  let most = 0
  for (let t = 0; t < 2; t += DT) {
    const k = Math.min(1, t / 0.5)
    const now = at(sleeve, 1, new Vector3(0.4 - 0.82 * k, 1.05 + 0.67 * k, 1.75 - 0.13 * k), eye)
    most = Math.max(most, Math.abs(now - before))
    before = now
  }
  expect(before).toBeGreaterThan(0.95)
  expect(most).toBeLessThan(0.07)
})
