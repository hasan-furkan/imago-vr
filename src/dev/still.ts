import { CustomBlending, Euler, Mesh, type Matrix4, OneFactor, PerspectiveCamera, Quaternion, type ShaderMaterial, NoToneMapping, Vector3, WebGLRenderer } from 'three'
import { frameOf, score, type Frame } from '../audio/rehearsal'
import { GRAB, Grab, emptyHand, readHand, type Hand } from '../core/grab'
import { openHand, poseHand } from '../core/hold'
import { HAND_FLOATS } from '../core/joints'
import { smoothstep } from '../core/noise'
import { cupOf, newPalm, palmOf } from '../core/palm'
import { shared } from '../parts'
import { AXES, WHEEL } from '../roof/roof'
import { palmOnRim } from '../roof/wheel'
import type { Bare } from '../moth/meeting'
import { Holding } from '../view/holding'
import { VISITOR, World, loadAssets, wantedStep, type Doing } from '../World'

/** Development only: the scene without a clock, for pictures that can be taken again (scripts/shot.mjs). */
export interface Still {
  world: World
  /** Runs the scene for `seconds`; the hand goes in a straight line to `hand` or stays away. */
  run(seconds: number, hand?: [number, number, number] | null, from?: [number, number, number]): void
  /** One picture later: the hand is at `hand`. */
  step(seconds: number, hand: [number, number, number] | null): void
  /** Shows a SYNTHETIC hand on the lamp while it is carried: which one, and how it is turned (radians, YXZ). `upright`: round the chain. */
  hold(side: 0 | 1 | null, turn?: [number, number, number], upright?: boolean): void
  /** How near a hand that does not hold the lamp is to it: 0 out of sight, 1 on it. */
  reach(side: 0 | 1, near: number): void
  /** What SYNTHETIC hands do besides, 0..1: an open palm for her (left), a fist going round the wheel, a hand round the flame (right). */
  act: { palm: number; wheel: number; cup: number }
  /** A SYNTHETIC hand that touches her: where its middle finger ends (`tip`) or its palm is, how it is turned (radians, YXZ), how closed; or null. */
  touch: [Touching | null, Touching | null]
  /** Her bones as they are drawn. */
  bones: readonly Matrix4[]
  /** What the visitor does from now on besides carrying the lamp. */
  doing: Doing
  /** The visitor's eyes are there from now on: for the picture, the arms and her. */
  stand(x: number, y: number, z: number): void
  look(yaw: number, pitch: number, place?: [number, number, number], fov?: number): void
  take(type?: string, quality?: number): string
  /** How many see-through layers lie over each other in the middle of the view: all, and those that survive the depth test. */
  layers(): { all: number[]; drawn: number[] }
  /** Notes what the sound would read in this picture; `score` makes the sound of all of them. */
  note(taken: boolean): void
  score(fps: number): Promise<string>
  cost(): { calls: number; triangles: number; textures: number }
}
interface Touching { at: [number, number, number]; turn: [number, number, number]; closed: number; by: 'tip' | 'palm' }
declare global { interface Window { __still?: Still } }

export async function still(query: URLSearchParams): Promise<void> {
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.toneMapping = NoToneMapping
  renderer.setSize(Number(query.get('w') ?? 1680), Number(query.get('h') ?? 1760))
  document.body.replaceChildren(renderer.domElement)
  let n = 7
  const world = new World(await loadAssets(), () => (n = n * 16807 % 2147483647) / 2147483647, query.get('fur') ?? undefined)
  const first = wantedStep(location.search)
  if (first) world.skip(first)
  const camera = new PerspectiveCamera(96, renderer.domElement.width / renderer.domElement.height, 0.05, 1000)
  const visitor = { ...VISITOR }
  camera.rotation.order = 'YXZ'
  const holding = new Holding()
  world.scene.add(holding.group)
  for (const side of [0, 1] as const) for (let i = 0; i < 400 && !holding.hands[side].ready; i++) holding.measured(side, openHand(side), true, 50, 0)
  for (const side of [0, 1] as const) holding.forget(side)
  const grab = new Grab()
  let wanted: 0 | 1 | null = null
  const near: [number, number] = [0, 0]
  let wish = 0
  const turns = [new Quaternion().setFromEuler(new Euler(0.55, -0.35, 0, 'YXZ')), new Quaternion().setFromEuler(new Euler(0.55, 0.35, 0, 'YXZ'))] as const
  const hollow = new Vector3()
  const joints = new Float32Array(HAND_FLOATS)
  const frames: Frame[] = []
  const eye = new Vector3(VISITOR.x, VISITOR.y, VISITOR.z)
  const free: [Hand, Hand] = [emptyHand(), emptyHand()]
  const palm = newPalm(0)
  const cup = newPalm(1)
  const cups: [number, number] = [0, 0]
  const touching = [0, 1].map(() => ({ joints: new Float32Array(HAND_FLOATS), x: 0, y: 0, z: 0 })) as unknown as [Bare & { joints: Float32Array }, Bare & { joints: Float32Array }]
  const bare: [Bare | null, Bare | null] = [null, null]
  const spun = new Quaternion()
  let angle = 0.6
  const along = new Vector3()
  const { right, above } = AXES
  const rimAt = (a: number, to: Vector3): Vector3 => to.set(WHEEL.x, WHEEL.y, WHEEL.z).addScaledVector(right as Vector3, WHEEL.radius * Math.cos(a)).addScaledVector(above as Vector3, WHEEL.radius * Math.sin(a))
  const rimAlong = (a: number, to: Vector3): Vector3 => to.set(0, 0, 0).addScaledVector(right as Vector3, -Math.sin(a)).addScaledVector(above as Vector3, Math.cos(a))
  /** Poses the hands that do something else than carry the lamp. Returns what comes of it. */
  const busy = (dt: number): Doing => {
    const { palm: offered, wheel, cup: closed } = api.act
    for (const side of [0, 1] as const) {
      const t = api.touch[side]
      const own = touching[side]
      bare[side] = null
      if (!t) continue
      spun.setFromEuler(new Euler(...t.turn, 'YXZ'))
      hollow.set(...t.at)
      for (let i = 0; i < 2; i++) {
        poseHand(side, hollow, spun, t.closed, own.joints)
        if (t.by === 'palm') palmOf(own.joints, side, palm)
        else Object.assign(palm, { x: own.joints[14 * 8], y: own.joints[14 * 8 + 1], z: own.joints[14 * 8 + 2] })
        if (i === 0) hollow.set(hollow.x + t.at[0] - palm.x, hollow.y + t.at[1] - palm.y, hollow.z + t.at[2] - palm.z)
      }
      holding.measured(side, own.joints, true, 0, dt)
      bare[side] = own
    }
    for (const hand of free) hand.seen = false
    const doing: Doing = { hands: free, bare }
    cups[1] = 0
    if (offered > 0.02) {
      const off = 1 - offered
      poseHand(0, hollow.set(-0.3 - 0.1 * off, 1.10 - 0.35 * off, 2.02 + 0.2 * off), spun.setFromEuler(new Euler(0.15, 0.15, Math.PI * 0.94, 'YXZ')), 0.12, joints)
      holding.measured(0, joints, true, 0, dt)
      palmOf(joints, 0, palm).open = offered > 0.8 ? 1 : 0
      doing.palm = palm
    }
    if (wheel > 0.02) {
      if (wheel > 0.95) angle += dt * 2.6
      const off = 1 - wheel
      poseHand(0, rimAt(angle, hollow).add(along.set(0, -0.35 * off, 0.2 * off)), palmOnRim(rimAlong(angle, along), 0), wheel > 0.9 ? 0.9 : 0.2, joints)
      holding.measured(0, joints, true, 0, dt)
      readHand(joints, 1, world.lamp, free[0])
      free[0].seen = wheel > 0.95
    }
    if (closed > 0.02) {
      const { value: flame } = shared.uLamp
      const off = 1 - closed
      poseHand(1, hollow.set(flame.x + 0.055 + 0.18 * off, flame.y - 0.25 * off, flame.z + 0.045 + 0.2 * off), spun.setFromEuler(new Euler(0.35, 0.35, -Math.PI / 2, 'YXZ')), 0.35, joints)
      holding.measured(1, joints, true, 0, dt)
      doing.cupped = cups[1] = cupOf(palmOf(joints, 1, cup), flame)
    }
    return doing
  }
  const go = (dt: number, hand: { x: number; y: number; z: number } | null): void => {
    world.update(dt, visitor, hand, hand && wanted !== null ? grab.twist : undefined, { ...busy(dt), ...api.doing })
    let by = wish - grab.twist
    by -= Math.round(by / Math.PI) * Math.PI
    grab.twist += by * Math.min(1, dt * 9)
    grab.side = hand ? wanted : null
    if (grab.side !== null) {
      const { lamp } = world
      poseHand(grab.side, hollow.set(lamp.x, lamp.y + GRAB.above * grab.chain, lamp.z), turns[grab.side], 1, joints)
      holding.measured(grab.side, joints, true, 0, dt)
    }
    for (const side of [0, 1] as const) {
      if (side === grab.side) continue
      const { lamp } = world
      const off = 1 - near[side]
      if (api.touch[side]) continue
      if (side ? api.act.cup > 0.02 : api.act.palm > 0.02 || api.act.wheel > 0.02) continue
      if (off >= 1) { holding.forget(side); continue }
      poseHand(side, hollow.set(lamp.x + (side ? 0.10 : -0.10) * off, lamp.y + GRAB.above * grab.chain - 0.42 * off, lamp.z + 0.30 * off), turns[side], smoothstep(0.82, 1, near[side]), joints)
      holding.measured(side, joints, true, 0, dt)
    }
    holding.show(dt, grab, world.lampView, eye, 0, cups, world.roof, world.mind)
  }
  camera.position.set(VISITOR.x, VISITOR.y, VISITOR.z)
  const api: Still = window.__still = {
    world,
    act: { palm: 0, wheel: 0, cup: 0 },
    doing: {},
    touch: [null, null],
    bones: shared.uBones.value,
    run(seconds, hand = null, from) {
      const steps = Math.max(1, Math.round(seconds * 72))
      const start = from ?? [world.lamp.x, world.lamp.y, world.lamp.z]
      for (let i = 1; i <= steps; i++) {
        const t = i / steps
        const k = t * t * (3 - 2 * t)
        go(1 / 72, hand && { x: start[0] + (hand[0] - start[0]) * k, y: start[1] + (hand[1] - start[1]) * k, z: start[2] + (hand[2] - start[2]) * k })
      }
    },
    step(seconds, hand) {
      const at = hand && { x: hand[0], y: hand[1], z: hand[2] }
      for (let i = 0; i < 3; i++) go(seconds / 3, at)
    },
    hold(side, angles = side ? [0.55, 0.35, 0] : [0.55, -0.35, 0], upright = false) {
      wanted = side
      if (side === null) return
      const turn = turns[side].setFromEuler(new Euler(...angles, 'YXZ'))
      grab.chain = upright ? 1 : 0
      grab.high = upright ? GRAB.above : 0
      const axis = new Vector3(1, 0, 0).applyQuaternion(turn)
      if (Math.abs(axis.y) < 0.9) wish = Math.atan2(-axis.z, axis.x)
    },
    reach(side, value) { near[side] = value },
    stand(...place) {
      camera.position.set(...place)
      eye.set(...place)
      Object.assign(visitor, { x: place[0], y: place[1], z: place[2] })
    },
    look(yaw, pitch, place, fov) {
      camera.rotation.set(pitch, yaw, 0)
      if (place) camera.position.set(...place)
      if (fov) { camera.fov = fov; camera.updateProjectionMatrix() }
    },
    take(type = 'image/png', quality) {
      renderer.render(world.scene, camera)
      return renderer.domElement.toDataURL(type, quality)
    },
    layers() {
      const changed: [Mesh, Mesh['material'], boolean][] = []
      const count = (depth: boolean): number[] => {
        world.scene.traverse(o => {
          if (!(o instanceof Mesh)) return
          const own = o.material as ShaderMaterial
          changed.push([o, own, o.visible])
          if (!own.alphaToCoverage || o.name === 'moss') { o.visible = false; return }
          const plain = own.clone()
          plain.uniforms = own.uniforms
          plain.fragmentShader = own.fragmentShader.replace(/gl_FragColor = vec4\(shown\(c\)\.rgb, cover\);|gl_FragColor\.a = cover;/, 'gl_FragColor = vec4(vec3(2. / 255.), cover);')
          plain.setValues({ blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, depthTest: depth, depthWrite: depth, alphaToCoverage: depth })
          o.material = plain
        })
        renderer.render(world.scene, camera)
        for (const [mesh, material, visible] of changed.splice(0)) { mesh.material = material; mesh.visible = visible }
        const gl = renderer.getContext()
        const w = Math.round(gl.drawingBufferWidth * 0.14)
        const h = Math.round(gl.drawingBufferHeight * 0.14)
        const data = new Uint8Array(w * h * 4)
        gl.readPixels(Math.round((gl.drawingBufferWidth - w) / 2), Math.round((gl.drawingBufferHeight - h) / 2), w, h, gl.RGBA, gl.UNSIGNED_BYTE, data)
        const found = data.filter((_, i) => i % 4 === 0).sort()
        const at = (part: number): number => (found[Math.min(found.length - 1, Math.floor(found.length * part))] ?? 0) / 2
        return [at(0.5), at(0.95), at(1)]
      }
      return { all: count(false), drawn: count(true) }
    },
    note(taken) {
      const { x, y, z } = camera.getWorldDirection(along)
      frames.push(frameOf(world, { x, y, z }, taken))
    },
    score: fps => score(frames, fps),
    cost() {
      renderer.render(world.scene, camera)
      return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, textures: renderer.info.memory.textures }
    },
  }
}
