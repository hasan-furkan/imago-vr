import {
  CustomBlending, DoubleSide, FrontSide, Group, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, OneFactor, Quaternion, DataTexture, RGBAFormat, ShaderMaterial, TextureLoader, Vector3, Vector4, ZeroFactor,
  type IUniform, type Object3D, type Texture,
} from 'three'
import type { Mind } from '../core/mind'
import { shared } from './light'
import * as shaders from './mothShaders'
import type { Thrift } from './thrift'
import type { Pack } from './pack'
import { FEET_AT, LEGS, Leg, REACHING } from '../moth/leg'
import { MEET } from '../moth/meeting'
import { WingAt } from '../moth/wingAt'

export interface Shader { vertex: string; fragment: string }
/** A material that knows the lamp. `mirror`: the picture in the water. */
export function lit(shader: Shader, { mirror = false, defines = {}, uniforms = {}, double = false, coverage = false }: {
  mirror?: boolean; defines?: Record<string, string>; uniforms?: Record<string, IUniform>; double?: boolean; coverage?: boolean
} = {}): ShaderMaterial {
  // What covers a pixel in part must not be written as its transparency: the page behind would shine through.
  const keep = coverage ? { blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } : {}
  return new ShaderMaterial({
    ...keep,
    vertexShader: shader.vertex, fragmentShader: shader.fragment.replace('STRANDS', shaders.STRANDS), defines,
    uniforms: { ...shared, uMirror: { value: mirror ? 1 : 0 }, ...uniforms }, side: double ? DoubleSide : FrontSide, alphaToCoverage: coverage,
  })
}

export async function picture(url: string, anisotropy = 4): Promise<Texture> {
  const texture = await new TextureLoader().loadAsync(url)
  texture.flipY = false
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.anisotropy = anisotropy
  return texture
}

const FOOT = new Vector3(0, 1.13, 0)
const CHEST = new Vector3(0, 1.665, 0)
/** Where the claws hang in the air, on her body: the forelegs drawn up, the middle ones trailing. */
const HANGING = LEGS.map(([, , , tip], i) => i % 2 === 0 ? new Vector3(tip.x * 0.92, 1.26, 0.285) : new Vector3(tip.x * 0.80, 1.13, 0.0))
/** Her bones: see art/moth.py. */
const BONES = 10 + LEGS.length * 3
/** An antenna laid back: so far behind her and so far to its own side (radians). */
const LAY = { back: 0.80, aside: 0.16 } as const
/** Raised high an antenna goes on backwards, but hardly further towards the other one. Smooth, and the same as before up to 0.25. */
const inward = (raise: number): number => raise < 0.25 ? raise : 0.25 + 0.05 * Math.tanh((raise - 0.25) / 0.05)
/** Curled away from a finger: hardly at the root, more and more towards the tip (radians). */
const CURL = [0.38, 1.5, 2.1] as const
const NECK = new Vector3(0, 1.93, 0.02)
/** Along one antenna, right side (see art/moth.py). */
const ROOTS = [new Vector3(0.05, 2.083, 0.13), new Vector3(0.243, 2.341, 0.215), new Vector3(0.45, 2.462, 0.245)] as const
const one = new Vector3(1, 1, 1)

const turnAt = (target: Matrix4, place: Vector3, turn: Quaternion, shift: Vector3): Matrix4 => {
  scratch.makeTranslation(-place.x, -place.y, -place.z)
  return target.compose(moved.copy(place).add(shift), turn, one).multiply(scratch)
}
const scratch = new Matrix4()
const moved = new Vector3()
const none = new Vector3()

export class MothView {
  readonly group = new Group()
  readonly reflection = new Group()
  /** She herself, without the stand that waits for her at the rim. */
  private readonly her = new Group()
  private readonly herPicture = new Group()
  private readonly wings = { uBeat: { value: new Vector4() }, uRaise: { value: 0 } }
  /** Where hands press her fur, and which feet hold a finger. */
  private readonly hands = { uPress: { value: Array.from({ length: MEET.places }, () => new Vector4()) }, uWay: { value: Array.from({ length: MEET.places }, () => new Vector4()) }, uPresses: { value: 0 } }
  private readonly toes = { uGrip: { value: new Vector4() } }
  private readonly wingAt: WingAt
  private then = 0
  private readonly legs = LEGS.map(rest => new Leg(rest))
  private readonly place = new Matrix4()
  private readonly claw = new Vector3()
  private readonly hung = new Vector3()
  private readonly foot = new Vector3()
  private readonly flat = new Vector3()
  private readonly turn = new Quaternion()
  private readonly part = new Quaternion()
  private readonly axis = new Vector3()
  private readonly shift = new Vector3()
  private readonly root = new Vector3()

  constructor(pack: Pack, color: Texture, normal: Texture, thrift: Thrift, furKind: string = 'comb') {
    const { data, shape: [h = 1, w = 1] } = pack.block('shadow')
    const shadow = new DataTexture(data as Uint8Array<ArrayBuffer>, w, h, RGBAFormat)
    shadow.minFilter = shadow.magFilter = LinearFilter
    shadow.needsUpdate = true
    shared.uShadow.value = shadow
    while (shared.uBones.value.length < BONES) shared.uBones.value.push(new Matrix4())
    this.group.add(this.her)
    this.reflection.add(this.herPicture)
    const { her, herPicture, toes } = this
    this.wingAt = new WingAt(pack.block('poses').data)
    const wing = { ...this.wings, uPoses: { value: pack.table('poses') }, uPoseNormals: { value: pack.table('poseNormals') }, uColor: { value: color }, uNormal: { value: normal } }
    const comb: Record<string, string> = furKind === 'comb' ? { COMB: '' } : {}
    const coverage = furKind === 'comb'
    const add = (to: Group, mesh: string, shader: Shader, options: Parameters<typeof lit>[1]): Mesh => {
      const object = new Mesh(pack.mesh(mesh), lit(shader, options))
      // The shader moves the points, so what three knows of the size is wrong.
      object.frustumCulled = false
      object.name = mesh
      if (options?.mirror) object.renderOrder = -4
      to.add(object)
      return object
    }
    add(her, 'eyes', shaders.eye, {})
    add(her, 'solids', shaders.solid, { double: true, uniforms: toes, defines: { TOES: '' } })
    if (furKind === 'shells') {
      const mesh = new InstancedMesh(pack.mesh('solids'), lit(shaders.shells), 16)
      mesh.frustumCulled = false
      her.add(mesh)
    } else thrift.thins(add(her, 'fur', shaders.fur, { double: true, uniforms: { ...toes, ...this.hands }, defines: { ...comb, TOES: '', PRESSED: '' }, coverage }), 0.5)
    add(her, 'shafts', shaders.solid, { double: true })
    add(her, 'barbs', shaders.barbs, { double: true })
    add(her, 'veins', shaders.sheet, { double: true, uniforms: wing, defines: { VEIN: '' } })
    add(her, 'sheet', shaders.sheet, { double: true, uniforms: wing, defines: { FINE: '' } })
    add(her, 'fringe', shaders.sheet, { double: true, uniforms: wing, defines: { FRINGE: '' }, coverage: true })
    thrift.thins(add(her, 'wingFur', shaders.wingFur, { double: true, uniforms: wing, defines: comb, coverage }), 0.5)
    add(herPicture, 'solidsLow', shaders.solid, { mirror: true, double: true })
    thrift.thins(add(herPicture, 'furLow', shaders.fur, { mirror: true, double: true }), 0.5, 0)
    add(herPicture, 'sheetLow', shaders.sheet, { mirror: true, double: true, uniforms: wing })
    add(this.group, 'perch', shaders.solid, {})
    thrift.thins(add(this.group, 'perchMoss', shaders.fur, { double: true, defines: comb, coverage }), 0.5)
    add(this.reflection, 'perchLow', shaders.solid, { mirror: true })
  }

  only(names: readonly string[]): void {
    this.group.traverse((o: Object3D) => { if (o instanceof Mesh) o.visible = names.includes(o.name) })
  }

  update(mind: Mind): void {
    const { carriage } = mind
    this.her.visible = this.herPicture.visible = carriage.visible
    if (!carriage.visible) return
    const stand = carriage.root
    this.wings.uBeat.value.set(carriage.beat[0], carriage.beat[1], carriage.drag[0], carriage.drag[1])
    this.wings.uRaise.value = carriage.raise
    const bones = shared.uBones.value
    const at = (i: number): Matrix4 => bones[i] as Matrix4
    shared.uOpen.value.set(mind.open[0], mind.open[1])
    shared.uLag.value.set(mind.lag[0], mind.lag[1])
    shared.uShiver.value = mind.shiver
    shared.uBreath.value = mind.breath
    const { turn, part, axis, shift, root } = this
    // The feet stay; the body leans over them.
    const leanX = mind.leanX + carriage.leanX
    const leanZ = mind.leanZ + carriage.leanZ
    turn.setFromAxisAngle(axis.set(leanZ, 0, -leanX).normalize(), Math.hypot(leanX, leanZ) / 0.7)
    turnAt(at(1), FOOT, turn, shift.set(carriage.slideX, -mind.sink - carriage.sink + mind.breath * 0.004 + carriage.heart * 0.0022, carriage.slideZ))
    // In the air she turns about her chest.
    turn.setFromAxisAngle(axis.set(0, 0, 1), carriage.bank).multiply(part.setFromAxisAngle(axis.set(1, 0, 0), carriage.pitch))
    at(1).premultiply(turnAt(this.place, CHEST, turn, none))
    // From the frame she was modelled in to where she is.
    turn.setFromAxisAngle(axis.set(0, 1, 0), stand.yaw + carriage.twist)
    at(1).premultiply(this.place.compose(moved.set(stand.x, stand.y, stand.z), turn, one).multiply(scratch.makeTranslation(0, -FEET_AT, 0)))
    // Abdomen: it pumps a little with the breath.
    turnAt(at(9), root.set(0, 1.35, -0.03), turn.setFromAxisAngle(axis.set(1, 0, 0), 0.035 * mind.breath), none).premultiply(at(1))
    turn.setFromAxisAngle(axis.set(0, 1, 0), mind.yaw).multiply(part.setFromAxisAngle(axis.set(1, 0, 0), mind.pitch)).multiply(part.setFromAxisAngle(axis.set(0, 0, 1), mind.roll))
    turnAt(at(2), NECK, turn, none).premultiply(at(1))
    for (const side of [0, 1] as const) {
      const feeler = mind.antennae[side]
      const s = side === 0 ? -1 : 1
      const first = 3 + side * 3
      for (let k = 0; k < 3; k++) {
        const share = k === 0 ? 1 : 0.45
        const raise = (k === 0 ? feeler.raise : feeler.bend) * share
        turn.setFromAxisAngle(axis.set(0, 0, 1), inward(raise) * s * 0.75 - feeler.lay * s * LAY.aside * share).multiply(part.setFromAxisAngle(axis.set(1, 0, 0), -raise * 0.75 + feeler.dip * share - (feeler.lay * LAY.back + feeler.curl * CURL[k as 0]) * share)).multiply(part.setFromAxisAngle(axis.set(0, 1, 0), feeler.turn * share))
        root.copy(ROOTS[k] as Vector3)
        root.x *= s
        turnAt(at(first + k), root, turn, none).premultiply(at(k === 0 ? 2 : first + k - 1))
      }
    }
    this.stand(mind, at)
    shared.uThorax.value.set(0, 1.665, 0).applyMatrix4(at(1))
    shared.uHead.value.set(0, 1.985, 0.085).applyMatrix4(at(2))
    this.meet(mind, bones)
  }

  /** Now that her bones are known: who touches her where. She feels it in the next picture. */
  private meet(mind: Mind, bones: readonly Matrix4[]): void {
    const { meeting, feeling, time } = mind
    meeting.wings = this.wingAt
    meeting.update(Math.min(0.1, Math.max(0, time - this.then)), bones, mind)
    this.then = time
    const { uPress, uWay, uPresses } = this.hands
    uPress.value = meeting.press
    uWay.value = meeting.way
    uPresses.value = meeting.count
    this.toes.uGrip.value.set(...feeling.grip)
  }

  /** Every leg goes from the hip, which the body carries, to where its claws are. */
  private stand({ carriage }: Mind, at: (i: number) => Matrix4): void {
    const { legs, claw, hung, foot, flat, turn, axis } = this
    const { root, tuck, touch } = carriage
    legs.forEach((leg, i) => {
      const spot = carriage.feet[i] as { x: number; y: number; z: number }
      claw.set(spot.x, spot.y, spot.z)
      turn.setFromAxisAngle(axis.set(0, 1, 0), root.yaw)
      foot.copy(leg.instep).applyQuaternion(turn)
      if (i === REACHING[touch.side] && carriage.flat > 0) {
        // On a palm the last joint is laid down, and points the way the leg came.
        const { normal } = touch
        flat.set(claw.x - leg.hip.x, 0, claw.z - leg.hip.z).normalize()
        flat.addScaledVector(axis.set(normal.x, normal.y, normal.z), -flat.dot(axis) - 0.10).normalize().multiplyScalar(foot.length())
        foot.lerp(flat, carriage.flat).setLength(flat.length())
        claw.addScaledVector(axis, 0.0065 * carriage.flat)
      }
      if (tuck > 0) {
        claw.lerp(hung.copy(HANGING[i] as Vector3).applyMatrix4(at(1)), tuck)
        foot.lerp(flat.copy(leg.instep).transformDirection(at(1)).multiplyScalar(foot.length()), tuck)
      }
      leg.solve(at(1), claw, foot)
      for (let k = 0; k < 3; k++) at(10 + i * 3 + k).copy(leg.bones[k as 0 | 1 | 2])
    })
  }
}
