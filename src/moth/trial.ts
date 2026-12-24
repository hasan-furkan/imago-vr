import { Group, Mesh, MeshBasicMaterial, CircleGeometry, Quaternion, Euler, Vector3, type ShaderMaterial } from 'three'
import type { Act, Mind } from '../core/mind'
import { Grab } from '../core/grab'
import { openHand, poseHand } from '../core/hold'
import { HAND_FLOATS, JOINT_STRIDE } from '../core/joints'
import { Holding } from '../view/holding'
import type { LampView } from '../view/lamp'
import { shared } from '../view/light'
import { palmOf } from './palm'
import { MOON } from './places'
import type { Palm } from './touch'

const ACTS: readonly Act[] = ['stump', 'to-rim', 'offer', 'restless', 'stay', 'away', 'gone']
const middle = new Vector3()
const there = new Vector3()

/**
 * Development only: one act without the rest of the story. A SYNTHETIC left hand, palm up, goes where it is told
 * (mouse or script); a plain disc stands in for the moon.   ?act=offer
 */
export class Trial {
  readonly group = new Group()
  readonly act: Act | null
  /** Where the palm should be, or null: no hand. */
  hand: { x: number; y: number; z: number } | null = null
  /** The hand is there but not seen by the headset. */
  unseen = false
  private readonly holding = new Holding()
  private readonly grab = new Grab()
  private readonly joints = new Float32Array(HAND_FLOATS)
  private readonly palm: Palm = { x: 0, y: 0, z: 0, open: 0 }
  private readonly turn = new Quaternion().setFromEuler(new Euler(-0.12, -0.35, Math.PI + 0.12, 'YXZ'))
  private readonly moon = new Mesh(new CircleGeometry(2.6, 40), new MeshBasicMaterial({ color: 0xcfd8e6 }))
  private begun = false

  constructor(name: string | null) {
    this.act = ACTS.find(act => act === name) ?? null
    this.group.add(this.holding.group, this.moon)
    this.moon.position.set(MOON.x * 57, 1.62 + MOON.y * 57, 2.25 + MOON.z * 57)
    this.moon.lookAt(0, 1.62, 2.25)
    this.moon.visible = false
    for (let i = 0; i < 400 && !this.holding.hands[0].ready; i++) this.holding.measured(0, openHand(0), true, 50, 0)
    this.holding.forget(0)
  }

  /** Before the world moves. */
  before(dt: number, mind: Mind): void {
    if (this.act && !this.begun) { this.begun = true; mind.act(this.act) }
    if (this.act === 'stay') mind.moon = Math.min(1, mind.moon + dt / 5)
    if (this.act === 'away') mind.moon = 1
    // No roof opens here: the picture of the house goes behind everything, so that she can be seen outside.
    const shell = this.group.parent?.getObjectByName('shell') ?? this.group.parent?.children[0]?.getObjectByName('shell')
    if (shell instanceof Mesh) { shell.renderOrder = mind.moon > 0.5 ? -20 : 8; (shell.material as ShaderMaterial).depthWrite = mind.moon <= 0.5 }
    shared.uMoon.value = shared.uRoof.value = mind.moon
    this.moon.visible = mind.moon > 0.5
    if (!this.hand) { mind.palm = null; this.holding.forget(0); return }
    // The model places a fist's hollow; the palm is somewhere else: once to measure, once to place.
    there.set(this.hand.x, this.hand.y, this.hand.z)
    middle.copy(there)
    for (let i = 0; i < 2; i++) {
      poseHand(0, middle, this.turn, 0.12, this.joints)
      palmOf(this.joints, 0, this.palm)
      middle.x += there.x - this.palm.x
      middle.y += there.y - this.palm.y
      middle.z += there.z - this.palm.z
    }
    poseHand(0, middle, this.turn, 0.12, this.joints)
    mind.palm = this.unseen ? null : palmOf(this.joints, 0, this.palm)
    this.holding.measured(0, this.joints, true, 0, dt)
  }
  after(dt: number, lamp: LampView, eye: Vector3): void { this.holding.show(dt, this.grab, lamp, eye, 0) }
  /** For pictures: the wrist. */
  get wrist(): number[] { return [...this.joints.slice(0, JOINT_STRIDE)] }
}
