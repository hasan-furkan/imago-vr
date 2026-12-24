import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, Vector3 } from 'three'
import type { Grab } from '../core/grab'
import { palmFrame } from '../core/handBones'
import { holdBar, ringOf, type Lies } from '../core/hold'
import { HAND_FLOATS, JOINT_STRIDE, SIDES, at, type HandSide } from '../core/joints'
import { clamp, ease, smoothstep } from '../core/noise'
import { newPalm, palmOf } from '../core/palm'
import { dust } from '../dust/skin'
import { shared, type Mind, type Roof } from '../parts'
import { AXES, type RimHold } from '../roof/roof'
import { HandView, handMaterials } from './hands'
import type { LampView } from './lamp'
import { Sleeve } from './sleeve'

const bar = new Vector3()
const along = new Vector3()
const back = new Vector3()
const palm = new Matrix4()
const front = new Vector3()
const out = new Vector3()
const skin = newPalm(0)
const none = new Vector3()
const iron: RimHold = { x: 0, y: 0, z: 0, alongX: 0, alongY: 0, alongZ: 0 }
/** A hand that is not seen stays for so long where it was (s): shorter gaps are only a flicker. */
const LINGERS = 0.12

/** Both hands with their sleeves. A hand that has the lamp is shown closed round it, wherever the headset believes it is. */
export class Holding {
  readonly group = new Group()
  readonly hands = [new HandView(0), new HandView(1)] as const
  private readonly sleeves = [new Sleeve(0, this.group), new Sleeve(1, this.group)] as const
  private readonly known = [new Float32Array(HAND_FLOATS), new Float32Array(HAND_FLOATS)] as const
  private readonly shown = new Float32Array(HAND_FLOATS)
  private readonly since: [number, number] = [Infinity, Infinity]
  private readonly share: [number, number] = [0, 0]
  /** The same for the rim of the wheel, and where the fist lay on it last. */
  private readonly turns: [number, number] = [0, 0]
  private readonly rims = [{ bar: new Vector3(), along: new Vector3() }, { bar: new Vector3(), along: new Vector3() }] as const
  private readonly onLamp: readonly [Lies, Lies] = [{ sign: 0, back: null }, { sign: 0, back: null }]
  /** On the wheel the hand lies as it took it, and goes round with the iron: how it lay across it, in the directions of the rim. */
  private readonly onRim: readonly [Lies, Lies] = [{ sign: 0, back: new Vector3() }, { sign: 0, back: new Vector3() }]
  private readonly turning: [boolean, boolean] = [false, false]
  private readonly across: [readonly [number, number] | null, readonly [number, number] | null] = [null, null]
  /** Where the body faces: it follows the head late, and only when the head has turned far. */
  private body: number | null = null

  constructor() { for (const hand of this.hands) this.group.add(hand.group) }

  /** What was measured in this picture, or null. */
  measured(side: HandSide, joints: Float32Array | null, exact: boolean, budget: number, dt: number): void {
    this.since[side] = joints ? 0 : this.since[side] + dt
    if (joints) this.known[side].set(joints)
    this.hands[side].grow(joints, exact, budget)
  }

  /** After the lamp has moved. */
  show(dt: number, grab: Grab, lamp: LampView, eye: Vector3, yaw: number, cups?: readonly [number, number], roof?: Roof, her?: Mind): void {
    this.body ??= yaw
    let off = yaw - this.body
    off -= Math.round(off / (2 * Math.PI)) * 2 * Math.PI
    this.body += (off - clamp(off, -0.45, 0.45)) * ease(6, dt) + off * ease(0.8, dt)
    for (const side of SIDES) {
      const holds = grab.side === side
      this.share[side] = clamp(this.share[side] + (holds ? dt / 0.16 : -dt / 0.2))
      const hand = this.hands[side]
      const rim = this.rims[side]
      const turns = roof?.rim(side, iron) != null
      // Taken anew: it lies as it lies now.
      if (turns && !this.turning[side]) this.across[side] = null
      this.turning[side] = turns
      if (turns) {
        rim.bar.set(iron.x, iron.y, iron.z)
        rim.along.set(iron.alongX, iron.alongY, iron.alongZ)
      }
      this.turns[side] = clamp(this.turns[side] + (turns ? dt / 0.16 : -dt / 0.2))
      // A hand never sinks into her: it is shown where she lets it be; and the dust of her wings stays on it.
      const off = holds || turns ? none : her?.meeting.off[side] ?? none
      hand.group.position.copy(off)
      hand.dust.value = Math.max(dust.uDust.value, 0.6 * (her?.feeling.dusted[side] ?? 0))
      if (this.since[side] === Infinity || !hand.ready || (!holds && !turns && this.since[side] > LINGERS)) {
        hand.pose(null)
        this.sleeves[side].hide()
        if (!holds) this.share[side] = 0
        if (!turns) { this.turns[side] = 0; this.across[side] = null }
        continue
      }
      const { shown } = this
      shown.set(this.known[side])
      if (this.share[side] > 0) {
        const up = grab.onChain
        lamp.handle(Math.max(grab.high, 0) * up, bar)
        lamp.bar(up, along)
        holdBar(shown, side, bar, along, smoothstep(0, 1, this.share[side]), this.onLamp[side])
        if (import.meta.env.DEV) this.gaps[side] = ringOf(shown, back).distanceTo(bar)
      }
      else this.onLamp[side].sign = 0
      if (this.turns[side] > 0) {
        this.lay(side)
        holdBar(shown, side, rim.bar, rim.along, smoothstep(0, 1, this.turns[side]), this.onRim[side])
        if (import.meta.env.DEV) this.gaps[side] = ringOf(shown, back).distanceTo(rim.bar)
      } else this.across[side] = null
      if (!holds && cups && cups[side] > 0) this.round(side, cups[side])
      // The skin is posed in the house itself, not in its group.
      if (off !== none) for (let o = 0; o < HAND_FLOATS; o += JOINT_STRIDE) { shown[o] = at(shown, o) + off.x; shown[o + 1] = at(shown, o + 1) + off.y; shown[o + 2] = at(shown, o + 2) + off.z }
      hand.pose(shown)
      palmFrame(shown, side, palm)
      const face = her && !her.carriage.flying ? her.root : null
      this.sleeves[side].show(dt, shown, eye, this.body, back.setFromMatrixColumn(palm, 2), face)
    }
  }

  private lay(side: HandSide): void {
    const lies = this.onRim[side]
    out.crossVectors(this.rims[side].along, front.set(AXES.normal.x, AXES.normal.y, AXES.normal.z))
    let across = this.across[side]
    if (!across) {
      palmFrame(this.shown, side, palm)
      back.setFromMatrixColumn(palm, 2)
      across = this.across[side] = [back.dot(front), back.dot(out)]
      lies.sign = 0
    }
    lies.back?.set(0, 0, 0).addScaledVector(front, across[0]).addScaledVector(out, across[1])
  }

  /** A hand that closes the flame in lies against the glass, not in it. */
  private round(side: HandSide, cup: number): void {
    const { shown } = this
    palmOf(shown, side, skin)
    const dx = skin.x - shared.uLamp.value.x
    const dz = skin.z - shared.uLamp.value.z
    const far = Math.hypot(dx, dz) || 1
    const out = Math.max(0, 0.066 - far) / far * smoothstep(0, 0.4, cup)
    for (let o = 0; o < HAND_FLOATS; o += JOINT_STRIDE) {
      shown[o] = at(shown, o) + dx * out
      shown[o + 2] = at(shown, o + 2) + dz * out
    }
  }

  /** For the tests: how far the shown fist is from what it holds (m). */
  gap(side: HandSide): number { return this.gaps[side] }
  private readonly gaps: [number, number] = [Infinity, Infinity]

  /** The controller was taken up: the bare hand is not there any more. */
  forget(side: HandSide): void { this.since[side] = Infinity }

  dispose(): void {
    for (const hand of this.hands) hand.dispose()
    for (const sleeve of this.sleeves) sleeve.dispose()
  }
}

/** One of each thing that appears only later in a visit, without size: so that its program is made before anybody enters. */
export function rehearsal(): Group {
  const group = new Group()
  const point = new BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['joints', 4], ['weights', 4], ['more', 2]] as const) point.setAttribute(name, new BufferAttribute(new Float32Array(size * 3), size))
  for (const material of handMaterials()) group.add(new Mesh(point, material))
  new Sleeve(1, group).mesh.visible = true
  for (const o of group.children) o.frustumCulled = false
  return group
}
