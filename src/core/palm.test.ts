import { Euler, Quaternion, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { Grab, emptyHand, readHand } from './grab'
import { poseHand } from './hold'
import { SPOTS } from '../moth/places'
import { HAND_FLOATS } from './joints'
import { HangingLamp } from './lamp'
import { Palms, cupOf, newPalm, palmOf, type Palm } from './palm'

const dt = 1 / 72
const eye = { x: 0, y: 1.62, z: 2.25 }
const her = { x: SPOTS.rim.x, y: SPOTS.rim.y + 0.55, z: SPOTS.rim.z }
const lamp = new HangingLamp()
/** A hand at `at`, turned (radians, YXZ), `closed` 0..1, for `seconds`; what she sees of it at the end. */
function hold(palms: Palms, side: 0 | 1, at: (t: number) => Vector3, turn: Euler, closed: number, seconds: number, seen: (t: number) => boolean = () => true, busy: 0 | 1 | null = null): Palm | null {
  const joints = new Float32Array(HAND_FLOATS)
  const hands: [ReturnType<typeof emptyHand>, ReturnType<typeof emptyHand>] = [emptyHand(), emptyHand()]
  let palm: Palm | null = null
  for (let t = 0; t < seconds; t += dt) {
    hands[side].seen = false
    if (seen(t)) {
      poseHand(side, at(t), new Quaternion().setFromEuler(turn), closed, joints)
      readHand(joints, side, lamp, hands[side])
      palmOf(joints, side, palms.both[side])
    }
    palm = palms.update(dt, hands, busy, eye, her)
  }
  return palm
}
const still = (): Vector3 => new Vector3(0.05, 1.15, 1.9)
const UP = new Euler(0, 0, Math.PI, 'YXZ')
const DOWN = new Euler(0, 0, 0, 'YXZ')

it('an open palm held out is seen for both hands, facing up or towards her', () => {
  for (const side of [0, 1] as const) {
    const up = hold(new Palms(), side, still, UP, 0, 1)
    expect(up?.open).toBeGreaterThan(0.9)
    expect(up?.ny).toBeGreaterThan(0.9)
    expect(up?.side).toBe(side)
    // Fingers up, the palm forward, as one shows somebody an empty hand.
    expect(hold(new Palms(), side, still, new Euler(1.2, 0, 0, 'YXZ'), 0, 1)?.open).toBeGreaterThan(0.6)
  }
})

it('a fist, a palm facing down, a waving hand, a hand at the face and the one with the lamp are not', () => {
  const none = (palm: Palm | null): void => { expect(palm?.open ?? 0).toBeLessThan(0.3) }
  none(hold(new Palms(), 1, still, UP, 1, 1))
  none(hold(new Palms(), 1, () => new Vector3(0.05, 1.15, 1.95), DOWN, 0, 1))
  none(hold(new Palms(), 1, t => new Vector3(0.05 + 0.2 * Math.sin(t * 7), 1.15, 1.9), UP, 0, 1))
  none(hold(new Palms(), 1, () => new Vector3(0.02, 1.55, 2.2), UP, 0, 1))
  none(hold(new Palms(), 1, still, UP, 0, 1, () => true, 1))
})

it('a hand at the wheel is never held out to her, however open it lies there', () => {
  const palms = new Palms()
  const joints = poseHand(0, still(), new Quaternion().setFromEuler(UP), 0, new Float32Array(HAND_FLOATS))
  const hand = { ...emptyHand(), seen: true, palm: still() }
  const run = (wheel: boolean): Palm | null => {
    let palm: Palm | null = null
    for (let t = 0; t < 1.5; t += 1 / 72) { palmOf(joints, 0, palms.both[0]); palm = palms.update(1 / 72, [hand, emptyHand()], null, { x: 0, y: 1.5, z: 2.25 }, { x: -0.47, y: 1.37, z: 1.45 }, [wheel, false]) }
    return palm
  }
  expect(run(true)?.open ?? 0).toBe(0)
  expect(run(false)?.open).toBeGreaterThan(0.9)
  expect(run(true)?.open ?? 0).toBeLessThan(0.05)
})

it('it stays through a short loss and goes after a long one', () => {
  // Out of sight there is no palm (she waits by herself), but back again it is at once as open as before.
  expect(hold(new Palms(), 1, still, UP, 0, 1.4, t => t < 1.1)).toBe(null)
  expect(hold(new Palms(), 1, still, UP, 0, 1.5, t => t < 1.05 || t > 1.48)?.open).toBeGreaterThan(0.9)
  expect(hold(new Palms(), 1, still, UP, 0, 2.6, t => t < 1)?.open ?? 0).toBeLessThan(0.1)
})

it('a hand closed round the flame cups it, one beside it or with its back to it does not', () => {
  const joints = new Float32Array(HAND_FLOATS)
  const flame = { x: 0.33, y: 1.1, z: 1.69 }
  const cup = (x: number, roll: number): number => cupOf(palmOf(poseHand(1, new Vector3(x, 1.1, 1.72), new Quaternion().setFromEuler(new Euler(0, 0, roll, 'YXZ')), 0.4, joints), 1, newPalm(1)), flame)
  // Thumb up, the palm to the left, the flame left of it.
  expect(cup(0.39, -Math.PI / 2)).toBeGreaterThan(0.7)
  expect(cup(0.39, Math.PI / 2)).toBeLessThan(0.1)
  expect(cup(0.62, -Math.PI / 2)).toBeLessThan(0.1)
})

it('a hand that cups the flame does not take the lamp', () => {
  const grab = new Grab()
  const right = { ...emptyHand(), seen: true, tight: 0, x: lamp.x, y: lamp.y - 0.2, z: lamp.z }
  right.palm = { x: right.x, y: right.y, z: right.z }
  const hands = [emptyHand(), right] as const
  grab.update(dt, hands, lamp)
  Object.assign(right, { tight: 1, cups: true })
  for (let i = 0; i < 100; i++) expect(grab.update(dt, hands, lamp)).toBe(false)
})
