import { Matrix4, Quaternion, Vector3, type PerspectiveCamera, type WebGLRenderer } from 'three'
import { HeartPulse } from './audio/pulse'
import type { Sound } from './audio/sound'
import { FrameWindow } from './core/frameWindow'
import { Diary } from './core/diary'
import { Strain } from './core/strain'
import { Grab, emptyHand, readHand, toLamp, type Hand } from './core/grab'
import { Guide } from './core/guide'
import { SIDES } from './core/joints'
import { ease, smoothstep } from './core/noise'
import { Palms, cupOf, nearFlame, palmOf } from './core/palm'
import { placeHouse } from './core/placing'
import { log } from './log'
import type { Bare } from './moth/meeting'
import { purrPulse } from './moth/purr'
import { shared, type Breath } from './parts'
import { WHEEL, atWheel } from './roof/roof'
import { Hint } from './view/hint'
import { Holding } from './view/holding'
import { VISITOR, type Doing, type World } from './World'
import { HandReader } from './xr/tracking'

const forward = new Vector3()
const place = new Vector3()
const way = new Vector3()
const turn = new Quaternion()
const matrix = new Matrix4()
const NAMES = ['left', 'right'] as const

const NOBODY: Hand = emptyHand()

/** A visit with the headset: where the visitor stands, what their hands do, and what is written down about it. */
export class Visit {
  readonly grab = new Grab()
  readonly hands: [Hand, Hand] = [emptyHand(), emptyHand()]
  /** Pictures since the visit began. */
  frames = 0
  private readonly reader = new HandReader()
  readonly holding = new Holding()
  private readonly meter = new FrameWindow(summary => {
    log('frames', { ...summary, step: this.world.story.step, thrift: Math.round(this.world.thrift.now * 100) / 100 })
  })
  private readonly strain = new Strain()
  private readonly diary = new Diary(log)
  private readonly tracked: [boolean, boolean] = [false, false]
  private readonly missing: [number, number] = [0, 0]
  private readonly told: [boolean, boolean] = [false, false]
  private readonly grips = [new Matrix4(), new Matrix4()] as const
  private placed = false
  private last = 0
  private held: 0 | 1 | null = null

  constructor(private readonly renderer: WebGLRenderer, readonly world: World, private readonly sound: Sound | null, private readonly floor: boolean, private readonly breath: Breath | null = null, hands = true) {
    this.guide = new Guide(hands)
    world.scene.add(this.holding.group, this.hint.mesh)
    world.story.onStep = step => { log('story', { step, second: Math.round(world.time * 10) / 10 }) }
    this.lit = world.flame.alive > 0.01
    world.mind.onStep = step => { log('step', { step, second: Math.round(world.time * 10) / 10 }) }
  }

  /** The view was re-centred, or has just begun: she stands where the visitor looks. */
  replace(): void { this.placed = false }

  update(time: number, frame: XRFrame, camera: PerspectiveCamera): void {
    const { renderer, world } = this
    if (!this.placed && !this.put(frame)) return
    const space = renderer.xr.getReferenceSpace()
    const pose = space && frame.getViewerPose(space)
    if (!space || !pose) return
    const passed = this.last ? (time - this.last) / 1000 : 1 / 72
    this.last = time
    this.frames++
    this.meter.frame(passed)
    this.ease(passed)
    this.late(passed)
    const began = performance.now()
    // After a pause the lamp does not fall through a second at once.
    const dt = Math.min(0.05, Math.max(0.001, passed))
    const { position, orientation } = pose.transform
    place.set(position.x, position.y, position.z)
    turn.set(orientation.x, orientation.y, orientation.z, orientation.w)
    camera.position.copy(place)
    camera.quaternion.copy(turn)

    this.readHands(dt, frame, space)
    // A hand on the wheel does not take the lamp.
    for (const side of SIDES) this.near[side] = side !== this.grab.side && world.wantsWheel(side, this.hands[side]) ? NOBODY : this.hands[side]
    const holds = this.grab.update(dt, this.near, world.lamp)
    if (this.grab.side !== this.held) this.changed()
    if (!holds) this.brush(dt)
    world.update(dt, place, holds ? this.grab.target : null, holds ? this.grab.twist : undefined, this.act(dt))
    this.beat(dt, frame)
    this.wheelTaken()
    this.footTold()
    this.write(passed)
    this.ear(passed)
    if (this.lit && world.flame.alive <= 0.01) {
      this.lit = false
      log('flame-out', { second: Math.round(world.time * 10) / 10, blow: Math.round((this.doing.blow ?? 0) * 100) / 100, cupped: Math.round((this.doing.cupped ?? 0) * 100) / 100, draught: Math.round(world.story.draught * 100) / 100 })
    }
    forward.set(0, 0, -1).applyQuaternion(turn)
    this.holding.show(dt, this.grab, world.lampView, place, Math.atan2(-forward.x, -forward.z), this.cups, world.roof, world.mind)
    this.sound?.update(dt, world, place, forward.set(0, 0, -1).applyQuaternion(turn))
    this.hint.show(dt, this.guide.update(dt, this.hands[0].seen || this.hands[1].seen), place, forward)
    this.worked = performance.now() - began
  }

  /** Without hands and without controllers nothing could be done here: then it is said. */
  private readonly guide: Guide
  readonly hint = new Hint()
  private readonly near: [Hand, Hand] = [NOBODY, NOBODY]
  readonly palms = new Palms()
  private readonly her = { x: 0, y: 0, z: 0 }
  /** Where she looks from, nearly: a palm is held out to this, not to her feet. */
  private chest(): { x: number; y: number; z: number } {
    const { root } = this.world.mind
    return Object.assign(this.her, { x: root.x, y: root.y + 0.55, z: root.z })
  }
  /** How much each hand closes the flame in. */
  readonly cups: [number, number] = [0, 0]
  private readonly doing: Doing = {}
  private readonly bare: [Bare, Bare] = [{ joints: null, x: 0, y: 0, z: 0 }, { joints: null, x: 0, y: 0, z: 0 }]
  private readonly touching: [Bare | null, Bare | null] = [null, null]
  private readonly free: [Hand, Hand] = [emptyHand(), emptyHand()]

  /** A hand at the wheel is not held out to her. A foot that lies in it already stays a little longer. */
  private atWheel(): readonly [boolean, boolean] {
    const { roof, mind } = this.world
    for (const side of SIDES) this.wheels[side] = roof.holds(side) || atWheel(this.palms.both[side], mind.resting > 0 && mind.palm?.side === side)
    return this.wheels
  }
  private readonly wheels: [boolean, boolean] = [false, false]

  /** What the hands and the breath do besides carrying the lamp. */
  private act(dt: number): Doing {
    const { doing, hands, grab, free } = this
    this.breath?.update(dt, this.sound?.output())
    doing.blow = this.breath?.blow ?? 0
    doing.stir = this.breath?.stir ?? 0
    doing.hears = this.breath?.hears ?? false
    doing.cupped = Math.max(...this.cups)
    doing.palm = this.palms.update(dt, hands, grab.side, place, this.chest(), this.atWheel())
    for (const side of SIDES) Object.assign(free[side], hands[side], { seen: hands[side].seen && grab.side !== side })
    doing.hands = free
    // A hand that holds nothing may touch her.
    for (const side of SIDES) {
      const hand = hands[side]
      const bare = this.bare[side]
      Object.assign(bare, { joints: this.reader.hands[side], x: hand.x, y: hand.y, z: hand.z })
      this.touching[side] = hand.seen && grab.side !== side && !this.world.roof.holds(side) ? bare : null
    }
    doing.bare = this.touching
    return doing
  }

  /** Her heart in the controller of the hand that she touches: two short pushes for each beat. */
  private beat(dt: number, frame: XRFrame): void {
    // Her trembling in the controller that lies in her fur.
    for (const source of frame.session.inputSources) {
      if (source.hand || source.handedness === 'none') continue
      purrPulse(source, this.world.mind.feeling.felt[source.handedness === 'left' ? 0 : 1], this.world.time)
    }
    const { resting, palm, carriage } = this.world.mind
    // On the lamp nobody can feel it.
    const heart = carriage.touch.lamp ? 0 : this.world.mind.heart
    if (heart > 0.5 && !this.beating) this.beats++
    this.beating = heart > 0.5
    const strength = this.pulse.update(dt, this.beats, resting)
    if (strength === 0) return
    for (const source of frame.session.inputSources) {
      if (source.hand || source.handedness !== (palm?.side === 0 ? 'left' : 'right')) continue
      HeartPulse.give(source, strength)
      this.pulses++
    }
  }
  private readonly pulse = new HeartPulse()
  private beats = 0
  private beating = false
  private lit = true
  pulses = 0

  /** Too much for the headset: the edges of the view are drawn more coarsely at once, and the fur thins out slowly. */
  private ease(passed: number): void {
    if (!this.strain.frame(passed) || this.world.thrift.wanted) return
    this.world.thrift.wanted = true
    this.renderer.xr.setFoveation(1)
    log('eased', { second: Math.round(this.world.time * 10) / 10, step: this.world.story.step })
  }

  /** What was going on when a picture took much too long: without this the next search is guesswork again. */
  private late(passed: number): void {
    const { time } = this.world
    if (passed > 0.03 && this.frames > 1) log('long-picture', { ms: Math.round(passed * 1000), second: Math.round(time * 10) / 10, ownWorkMs: Math.round(this.worked * 10) / 10, picture: this.frames, lastTook: this.took ? Math.round((time - this.took) * 100) / 100 : null, grew: this.growing })
  }
  private worked = 0
  private took = 0
  private growing = false

  private put(frame: XRFrame): boolean {
    const { xr } = this.renderer
    const base = this.base ??= xr.getReferenceSpace()
    const pose = base && frame.getViewerPose(base)
    if (!base || !pose) return false
    const { position, orientation } = pose.transform
    turn.set(orientation.x, orientation.y, orientation.z, orientation.w)
    forward.set(0, 0, -1).applyQuaternion(turn)
    const o = placeHouse(position, Math.atan2(-forward.x, -forward.z), VISITOR, this.floor)
    turn.setFromAxisAngle(forward.set(0, 1, 0), o.yaw)
    xr.setReferenceSpace(base.getOffsetReferenceSpace(new XRRigidTransform({ x: o.x, y: o.y, z: o.z }, { x: turn.x, y: turn.y, z: turn.z, w: turn.w })))
    this.placed = true
    log('placed', { eyes: Math.round(position.y * 100) / 100, lowered: Math.round(o.y * 100) / 100 })
    return true
  }
  private base: XRReferenceSpace | null = null

  private readHands(dt: number, frame: XRFrame, space: XRReferenceSpace): void {
    const { reader, hands, holding, world } = this
    const views = holding.hands
    reader.read(frame, space)
    for (const side of SIDES) {
      const joints = reader.hands[side]
      const hand = hands[side]
      hand.seen = false
      hand.cups = false
      // Two hands at one lamp hide each other from the cameras: a hand that lay on the glass is believed for a moment.
      if (joints || this.missing[side] > 0.8) this.cups[side] = 0
      if (joints) {
        readHand(joints, side, world.lamp, hand)
        this.cup(side, cupOf(palmOf(joints, side, this.palms.both[side]), shared.uLamp.value))
      }
      views[side].controller(null)
      // One hand grows at a time, and only a little per picture.
      holding.measured(side, joints, reader.exact[side], side === 0 || views[0].ready || !reader.hands[0] ? 1.2 : 0, dt)
      if (views[side].ready && !this.told[side]) {
        this.told[side] = true
        log('hand-ready', { hand: NAMES[side], second: Math.round(world.time * 10) / 10 })
      }
    }
    this.growing = SIDES.some(side => reader.hands[side] !== null && !views[side].ready)
    for (const source of frame.session.inputSources) {
      if (source.hand || !source.gripSpace || source.handedness === 'none') continue
      const side = source.handedness === 'left' ? 0 : 1
      const pose = frame.getPose(source.gripSpace, space)
      if (!pose) continue
      const hand = hands[side]
      matrix.fromArray(pose.transform.matrix)
      this.grips[side].copy(matrix)
      const buttons = source.gamepad?.buttons
      hand.x = pose.transform.position.x
      hand.y = pose.transform.position.y
      hand.z = pose.transform.position.z
      hand.tight = Math.max(buttons?.[0]?.value ?? 0, buttons?.[1]?.value ?? 0)
      Object.assign(hand.palm, { x: hand.x, y: hand.y, z: hand.z })
      Object.assign(hand.axis, { x: 1, y: 0, z: 0 })
      hand.seen = true
      // A controller has no palm: whoever holds one out without pressing anything means it so.
      const palm = this.palms.both[side]
      Object.assign(palm, { x: hand.x, y: hand.y + 0.04, z: hand.z, nx: 0, ny: 1, nz: 0 })
      this.cup(side, nearFlame(hand, shared.uLamp.value))
      holding.forget(side)
      views[side].controller(this.grips[side])
    }
    for (const side of SIDES) {
      const { seen } = hands[side]
      this.missing[side] = seen ? 0 : this.missing[side] + dt
      if (seen && !this.tracked[side]) {
        this.tracked[side] = true
        log('tracking-found', { hand: NAMES[side], by: reader.hands[side] ? 'hand' : 'controller' })
      } else if (this.tracked[side] && this.missing[side] > 0.2) {
        this.tracked[side] = false
        log('tracking-lost', { hand: NAMES[side], holding: this.grab.side === side })
      }
    }
  }

  /** Only when it is time to put the lamp out: before, a hand at the glass wants to take it. */
  private cup(side: 0 | 1, much: number): void {
    if (this.world.story.step !== 'dark' || this.grab.side === side) { this.cups[side] = 0; return }
    this.cups[side] = much
    this.hands[side].cups = much > 0.2
  }

  private write(passed: number): void {
    const { story, mind, roof } = this.world
    forward.set(0, 0, -1).applyQuaternion(turn)
    way.set(WHEEL.x, WHEEL.y, WHEEL.z).sub(place)
    const { palm } = this.doing
    this.diary.update(passed, {
      step: story.step, blow: this.doing.blow ?? 0, palm: story.act === 'offer' && (palm?.open ?? 0) > 0.5, resting: mind.resting, onLamp: mind.carriage.touch.lamp,
      turns: roof.held, toWheel: forward.angleTo(way) * 180 / Math.PI,
    })
  }

  /** Whenever the lamp is near the face, and while a breath is waited for: what the microphone hears, in numbers only, and why it was not one. */
  private ear(passed: number): void {
    const { breath, world } = this
    if (!breath) return
    const waits = breath.sense.wanted = world.listens
    if (waits && this.listened === 0) breath.sense.told()
    if (waits) this.listened += passed
    // Also a short moment near the face is told, when it is over.
    if (waits ? this.listened < 2 : this.listened < 0.3) { if (!waits) this.listened = 0; return }
    this.listened = waits ? 1e-6 : 0
    log('ear', { step: world.story.step, second: Math.round(world.time * 10) / 10, face: Math.round(world.face * 100) / 100, ...breath.told(), cup: Math.round(Math.max(...this.cups) * 100) / 100, words: this.world.signs.words > 0.5 })
  }
  private listened = 0

  /** How far she came with her foot, and why not further. */
  private footTold(): void {
    const { touch } = this.world.mind.carriage
    if (touch.phase === this.footWas) return
    this.footWas = touch.phase
    log('foot', { phase: touch.phase, second: Math.round(this.world.time * 10) / 10, step: this.world.story.step, on: touch.lamp ? 'lamp' : 'palm', ...touch.phase === 'drawing-back' && { why: touch.why }, asks: touch.asks })
  }
  private footWas = 'waiting'

  private wheelTaken(): void {
    const { roof } = this.world
    for (const side of SIDES) {
      const holds = roof.holds(side)
      if (holds && !this.turned[side]) log('wheel-taken', { hand: NAMES[side], step: this.world.story.step, tight: Math.round(this.hands[side].tight * 100) / 100, second: Math.round(this.world.time * 10) / 10 })
      this.turned[side] = holds
    }
  }
  private readonly turned: [boolean, boolean] = [false, false]

  private changed(): void {
    const { lamp } = this.world
    this.took = this.world.time
    if (this.grab.side !== null) {
      log('lamp-taken', { hand: NAMES[this.grab.side], height: Math.round(lamp.y * 100) / 100 })
      this.sound?.taken(lamp.x, lamp.y, lamp.z)
    } else {
      const { x, y, z } = this.grab.thrown
      lamp.throw(this.grab.thrown)
      log('lamp-let-go', { why: this.grab.why, height: Math.round(lamp.y * 100) / 100, speed: Math.round(Math.hypot(x, y, z) * 10) / 10 })
    }
    this.held = this.grab.side
  }

  /** A hand that sweeps against the lamp, or that the lamp swings against, makes it swing away; one that comes to take it does not. */
  private brush(dt: number): void {
    const { lamp } = this.world
    for (const side of SIDES) {
      const hand = this.near[side]
      const from = this.swept[side]
      const known = this.sweeps[side]
      this.sweeps[side] = hand.seen
      const quick = known ? Math.hypot((hand.x - from.x) / dt - lamp.vx, (hand.y - from.y) / dt - lamp.vy, (hand.z - from.z) / dt - lamp.vz) : 0
      from.set(hand.x, hand.y, hand.z)
      this.sweep[side] += (Math.min(quick, 3) - this.sweep[side]) * ease(20, dt)
      if (!hand.seen || hand.cups) continue
      const hits = smoothstep(0.35, 0.95, this.sweep[side])
      const deep = 0.085 - toLamp(hand, lamp)
      if (deep <= 0) continue
      const dx = lamp.x - hand.x
      const dz = lamp.z - hand.z
      const l = Math.hypot(dx, dz) || 1
      lamp.nudge(dx / l * deep * 70 * hits * dt, dz / l * deep * 70 * hits * dt)
    }
  }
  private readonly swept = [new Vector3(), new Vector3()] as const
  private readonly sweeps: [boolean, boolean] = [false, false]
  private readonly sweep: [number, number] = [0, 0]

  ended(): void {
    this.meter.finish()
    this.diary.finish()
    log('session-end', { seconds: Math.round(this.world.time), pictures: this.frames })
  }

  dispose(): void {
    this.world.mind.onStep = this.world.story.onStep = null
    this.world.scene.remove(this.holding.group, this.hint.mesh)
    this.hint.dispose()
    this.holding.dispose()
  }
}
