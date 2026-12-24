import { XRDevice, metaQuest3, type HandAnchor } from 'iwer'
import { Euler, Quaternion, Vector3 } from 'three'
import { LAMP } from '../core/lamp'
import { AXES, WHEEL } from '../roof/roof'
import { VISITOR } from '../World'

/**
 * Development only: an EMULATED headset with SYNTHETIC hands. It says nothing about tracking, comfort or the real
 * frame rate.   ?emulate&sit&controllers&stereo&turned&nohands
 */
export interface Emulator {
  device: XRDevice
  /** Takes the lamp with the right hand and lifts it by `up` metres in `seconds`. It stays in the hand. */
  raise(up: number, seconds: number): Promise<void>
  /** Carries the hand on: metres from where it is. */
  carry(x: number, y: number, z: number, seconds: number): Promise<void>
  letGo(): void
  /** The right hand takes the rim of the wheel and goes round with it: `angle` radians in `seconds`. It stays on it. */
  crank(angle: number, seconds: number): Promise<void>
  /** The left hand, open, comes to her breast and strokes it. */
  pet(seconds: number): Promise<void>
  /** The left hand, open and turned up, is held out before her breast, its finger tips in her fur, in `seconds`; it stays there. */
  offer(seconds: number): Promise<void>
  /** The right hand with the lamp brings the flame before the eyes. */
  toFace(seconds: number): Promise<void>
  /** The head turns: radians to the left, and up. */
  look(yaw: number, pitch: number, seconds: number): Promise<void>
  /** The left hand goes to the rim of the wheel, closes and turns it. */
  leftTurns(angle: number, seconds: number): Promise<void>
  /** The left hand takes the lamp out of the right one, which then opens and goes away. */
  pass(): Promise<void>
  /** The right hand as a real one is measured: fingers that flicker for `seconds`, half open at times. */
  waver(seconds: number): Promise<void>
  seen(right: boolean): void
}
declare global { interface Window { __emulator?: Emulator } }

export async function emulateHeadset(query: URLSearchParams): Promise<void> {
  const device = new XRDevice(metaQuest3)
  device.installRuntime({ forceInstall: true })
  // A headset whose hand tracking is off or was refused: the visit begins without it.
  const { xr } = navigator
  if (query.has('nohands') && xr) {
    const ask = xr.requestSession.bind(xr)
    Object.defineProperty(xr, 'requestSession', { value: (mode: XRSessionMode, wish?: XRSessionInit) => ask(mode, { ...wish, optionalFeatures: wish?.optionalFeatures?.filter(f => f !== 'hand-tracking') ?? [] }) })
  }
  device.ipd = 0.063
  device.stereoEnabled = query.has('stereo')
  const bare = !query.has('controllers') && !query.has('nohands')
  device.primaryInputMode = bare ? 'hand' : 'controller'
  const eyes = query.has('sit') ? 1.2 : VISITOR.y
  // Somebody who does not face the way the room was set up.
  const yaw = query.has('turned') ? 2 : 0
  const facing = new Quaternion().setFromEuler(new Euler(0, yaw, 0))
  device.position.set(0.3, eyes, -0.2)
  device.quaternion.set(facing.x, facing.y, facing.z, facing.w)

  const right = device.hands.right
  const left = device.hands.left
  const controller = device.controllers.right
  if (!right || !left || !controller) throw new Error('the emulator has no hands')
  right.poseId = left.poseId = 'default'
  const lowered = eyes - Math.min(1.72, Math.max(1.5, eyes))
  const at = new Vector3()
  const now = new Vector3(0.35, 1.15, 2.0)
  const turn = new Quaternion()
  const head = new Euler(0, 0, 0, 'YXZ')
  /** From the house to the room of the emulated headset. */
  const plain = new Euler(-0.3, 0.2, 0, 'YXZ')
  const put = (hand: typeof right, p: Vector3, as = plain): void => {
    at.set(p.x - VISITOR.x, p.y + lowered, p.z - VISITOR.z).applyQuaternion(facing)
    at.x += 0.3
    at.z -= 0.2
    turn.copy(facing).multiply(new Quaternion().setFromEuler(as))
    if (bare) hand.setPin({ anchor: 'grasp' as HandAnchor, target: [at.x, at.y, at.z], wristRotation: [turn.x, turn.y, turn.z, turn.w] })
    else controller.position.set(at.x, at.y, at.z)
  }
  const leftAt = new Vector3(-0.3, 1.1, 2.0)
  put(left, leftAt)
  // A controller is held where the hand would be, not at the wheel.
  if (device.controllers.left) device.controllers.left.position.set(at.x, at.y, at.z)
  put(right, now)
  const squeeze = (value: number): void => {
    if (bare) right.poseId = value > 0.5 ? 'grip' : 'open'
    else controller.updateButtonValue('squeeze', value)
  }
  const animate = (seconds: number, step: (t: number) => void): Promise<void> => new Promise(resolve => {
    const start = performance.now()
    const next = (): void => {
      const t = Math.min(1, (performance.now() - start) / 1000 / seconds)
      step(t * t * (3 - 2 * t))
      if (t < 1) requestAnimationFrame(next)
      else resolve()
    }
    next()
  })
  const go = (to: Vector3, seconds: number): Promise<void> => {
    const from = now.clone()
    return animate(seconds, t => { put(right, now.lerpVectors(from, to, t)) })
  }
  window.__emulator = {
    device,
    async raise(up, seconds) {
      squeeze(0)
      const handle = new Vector3(LAMP.top.x, LAMP.rest, LAMP.top.z)
      await go(handle, 0.6)
      await animate(0.25, squeeze)
      await go(handle.clone().add(new Vector3(0.06, up, -0.02)), seconds)
    },
    carry: (x, y, z, seconds) => go(now.clone().add(new Vector3(x, y, z)), seconds),
    letGo() { squeeze(0) },
    async crank(angle, seconds) {
      const rim = (a: number): Vector3 => new Vector3(WHEEL.x, WHEEL.y, WHEEL.z)
        .addScaledVector(AXES.right as Vector3, WHEEL.radius * Math.cos(a)).addScaledVector(AXES.above as Vector3, WHEEL.radius * Math.sin(a))
      const first = 1.2
      squeeze(0)
      await go(rim(first), 0.7)
      await animate(0.25, squeeze)
      await animate(0.3, () => undefined)
      await animate(seconds, t => { put(right, now.copy(rim(first + angle * t))) })
    },
    async pet(seconds) {
      const from = leftAt.clone()
      const to = new Vector3(-0.36, 1.37, 1.59)
      left.poseId = 'open'
      await animate(0.9, t => { put(left, leftAt.lerpVectors(from, to, t)) })
      const start = performance.now()
      await animate(seconds, () => { put(left, leftAt.copy(to).add(new Vector3(0, 0.045 * Math.sin((performance.now() - start) / 480), 0))) })
    },
    async offer(seconds) {
      const from = leftAt.clone()
      const to = new Vector3(-0.33, 1.15, 1.72)
      const up = new Euler(0.35, 0.45, Math.PI, 'YXZ')
      left.poseId = 'open'
      await animate(seconds, t => { put(left, leftAt.lerpVectors(from, to, t), up) })
    },
    toFace: seconds => go(new Vector3(0.12, eyes - lowered - 0.1 + LAMP.flame, VISITOR.z - 0.42), seconds),
    async look(yaw, pitch, seconds) {
      const from = head.clone()
      const to = new Euler(pitch, yaw, 0, 'YXZ')
      await animate(seconds, t => {
        head.set(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, 0, 'YXZ')
        turn.copy(facing).multiply(new Quaternion().setFromEuler(head))
        device.quaternion.set(turn.x, turn.y, turn.z, turn.w)
      })
    },
    async leftTurns(angle, seconds) {
      const rim = (a: number): Vector3 => new Vector3(WHEEL.x, WHEEL.y, WHEEL.z)
        .addScaledVector(AXES.right as Vector3, WHEEL.radius * Math.cos(a)).addScaledVector(AXES.above as Vector3, WHEEL.radius * Math.sin(a))
      const from = leftAt.clone()
      await animate(0.9, t => { put(left, leftAt.lerpVectors(from, rim(2.4), t)) })
      left.poseId = 'grip'
      await animate(0.4, () => undefined)
      await animate(seconds, t => { put(left, leftAt.copy(rim(2.4 + angle * t))) })
    },
    async pass() {
      const from = new Vector3(-0.3, 1.1, 2.0)
      const to = now.clone().add(new Vector3(-0.03, -0.05, 0))
      left.poseId = 'open'
      const p = new Vector3()
      await animate(0.7, t => { put(left, p.lerpVectors(from, to, t)) })
      left.poseId = 'grip'
      await animate(0.4, () => undefined)
      squeeze(0)
      await go(now.clone().add(new Vector3(0.3, -0.2, 0.2)), 0.5)
    },
    async waver(seconds) {
      await animate(seconds, () => {
        const beat = performance.now() % 420
        right.poseId = beat < 90 ? 'open' : beat < 200 ? 'cup' : 'grip'
        put(right, new Vector3(now.x + Math.sin(beat) * 0.004, now.y + Math.cos(beat * 1.7) * 0.004, now.z))
      })
      right.poseId = 'grip'
    },
    seen(value) { if (bare) right.connected = value; else controller.connected = value },
  }
}
