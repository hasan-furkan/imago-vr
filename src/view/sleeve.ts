import { CustomBlending, CylinderGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, SrcAlphaFactor, Vector2, Vector3, ZeroFactor, type Group } from 'three'
import { JOINT_STRIDE, WRIST, at, type HandSide } from '../core/joints'
import { ease, smoothstep } from '../core/noise'
import { DUST, dust } from '../dust/skin'
import { LIGHT, VERTEX_COMMON } from './light'
import { lit } from './moth'

/** An arm (m). The shoulder is guessed from the eyes and from where the body faces; it is never seen. */
const ARM = { aside: 0.19, below: -0.25, behind: 0.08, upper: 0.29, fore: 0.27 } as const

/**
 * Close to the eyes, or before her face, an arm would hide what the hand came for: there only a cuff is seen, which ends
 * softly so far behind the wrist (m). `near`: all of the arm behind the cuff is kept, or none (m from the eyes).
 */
const CUFF = { from: 0.095, to: 0.15, near: [0.53, 0.43], face: { high: 0.87, ahead: 0.1, radius: 0.24, soft: 0.16 }, pace: 5 } as const

const wrist = new Vector3()
const face = new Vector3()
const point = new Vector3()
const elbow = new Vector3()
const shoulder = new Vector3()
const way = new Vector3()
const bend = new Vector3()

/** Where the elbow lies for a hand at `from`: bent downwards and a little outwards, as elbows are. `shoulder` is set, too. */
function elbowOf(side: HandSide, eye: Vector3, yaw: number, from: Vector3): Vector3 {
  const s = side === 1 ? 1 : -1
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)]
  const turned = (x: number, y: number, z: number, to: Vector3): Vector3 => to.set(x * cos + z * sin, y, z * cos - x * sin)
  turned(s * ARM.aside, ARM.below, ARM.behind, shoulder).add(eye)
  way.subVectors(from, shoulder)
  const far = Math.max(0.05, way.length())
  way.divideScalar(far)
  // Somebody who reaches further than the arm is long leans over; until the eyes follow, the sleeve gives way a little.
  const longer = Math.max(1, far / ((ARM.upper + ARM.fore) * 0.985))
  const [first, second] = [ARM.upper * longer, ARM.fore * longer]
  const along = (first ** 2 - second ** 2 + far ** 2) / (2 * far)
  const aside = Math.sqrt(Math.max(0, first ** 2 - along ** 2))
  turned(s * 0.55, -1, 0.25, bend)
  bend.addScaledVector(way, -bend.dot(way)).normalize()
  return elbow.copy(shoulder).addScaledVector(way, along).addScaledVector(bend, aside)
}

const coat = {
  vertex: VERTEX_COMMON + /* glsl */ `
uniform vec3 bow[3];
varying vec3 vN; varying float vAlong, vAround;
void main() {
  float t = position.z;
  vec3 p = mix(mix(bow[0], bow[1], t), mix(bow[1], bow[2], t), t);
  vec3 way = normalize(mix(bow[1] - bow[0], bow[2] - bow[1], t));
  vec3 right = normalize(cross(vec3(0., 1., 0.), way) + vec3(1e-4, 0., 0.)), over = cross(way, right);
  // A turned-up cuff, then slowly wider, with folds that are deepest at the elbow.
  float r = mix(.0375, .053, smoothstep(0., .7, t)) + .0045 * smoothstep(0., .012, t) * (1. - smoothstep(.095, .105, t));
  float around = atan(position.y, position.x);
  r += .0034 * (sin(t * 47. + around * 1.0 + 1.3) + .5 * sin(t * 81. - around * 2.)) * smoothstep(.12, .42, t);
  vec2 ring = position.xy * vec2(1., .9);
  vN = right * position.x + over * position.y; vAlong = t; vAround = around;
  // It ends round, as a shoulder does: nobody can look into it.
  r *= sqrt(max(0., 1. - pow(max(0., (t - .86) / .14), 2.)));
  gl_Position = seen(p + (right * ring.x + over * ring.y) * r);
}`,
  fragment: LIGHT + DUST + /* glsl */ `
uniform float uShort; uniform vec2 uEnds;
varying vec3 vN; varying float vAlong, vAround;
void main() {
  vec3 to = eyePlace() - vPlace; float dist = length(to); vec3 v = to / dist, n = normalize(vN);
  float inside = gl_FrontFacing ? 1. : .12;
  // The weave is gone before it is finer than a pixel.
  float fine = smoothstep(1.1, .35, dist);
  float weave = .5 + .5 * sin(vAlong * 330. + vAround * 40.) * sin(vAlong * 330. - vAround * 40.);
  float seam = 1. - .45 * (1. - smoothstep(.0, .006, abs(vAlong - .101)));
  // The coat of somebody who came at night: dark wool.
  vec3 tone = vec3(.050, .047, .047) * mix(1., .93 + .14 * weave, fine) * seam * inside;
  vec3 l; vec3 light = min(flame(vPlace, l), vec3(1.7, 1.13, .74)); float nl = dot(n, l);
  float rim = pow(1. - max(0., dot(n, v)), 3.);
  vec3 c = tone * light * max(0., nl * .78 + .22) + tone * (light * .10 + COLD * .05) * rim + tone * ((night(n, 1.) - moonlight(vPlace, n)) * 4.5 + moonlight(vPlace, n) * 1.3 + COLD * .012);
  // Less of the dust, and only near the hand.
  c += dusted(vec3(cos(vAround) * .045, sin(vAround) * .045, vAlong * .30), n, v, .20 * inside * smoothstep(.30, .02, vAlong));
  gl_FragColor = vec4(shown(c).rgb, smoothstep(.995, .86, vAlong) * smoothstep(.09, .15, dist) * (1. - uShort * smoothstep(uEnds.x, uEnds.y, vAlong)));
}`,
}
/** A dark coat sleeve, from the wrist round the elbow to the shoulder. */
export class Sleeve {
  readonly mesh: Mesh
  /** 0 the whole arm, 1 only a cuff; and where on the bow it ends then. */
  readonly short = { value: 0 }
  private readonly ends = { value: new Vector2(0.2, 0.3) }
  private readonly bow = [new Vector3(), new Vector3(), new Vector3()] as const

  constructor(private readonly side: HandSide, parent: Group) {
    const geometry = new CylinderGeometry(1, 1, 1, 22, 28, true).rotateX(Math.PI / 2).translate(0, 0, 0.5)
    // Closer together towards the round end.
    const along = geometry.getAttribute('position')
    for (let i = 0; i < along.count; i++) along.setZ(i, 1 - (1 - along.getZ(i)) ** 1.3)
    const material = lit(coat, { double: true, uniforms: { ...dust, bow: { value: this.bow }, uShort: this.short, uEnds: this.ends } })
    material.transparent = true
    material.blending = CustomBlending
    material.blendSrc = SrcAlphaFactor
    material.blendDst = OneMinusSrcAlphaFactor
    // The picture itself stays opaque: the page behind must not shine through.
    material.blendSrcAlpha = ZeroFactor
    material.blendDstAlpha = OneFactor
    this.mesh = new Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    // After the house, before the glass of the lamp and its glow.
    this.mesh.renderOrder = 10
    parent.add(this.mesh)
  }

  /** `yaw`: where the body faces. `back` points from the hand up the arm. `her`: where she stands, if she does. */
  show(dt: number, joints: Float32Array, eye: Vector3, yaw: number, back: Vector3, her: { x: number; y: number; z: number; yaw: number } | null = null): void {
    const o = WRIST * JOINT_STRIDE
    wrist.set(at(joints, o), at(joints, o + 1), at(joints, o + 2))
    elbowOf(this.side, eye, yaw, wrist)
    const [from, middle, end] = this.bow
    way.subVectors(elbow, wrist)
    const length = way.length()
    way.divideScalar(length || 1)
    // The cuff follows the hand a little: a wrist bends, but not like a hinge.
    if (back.dot(way) > -0.2) way.addScaledVector(back, 0.45).normalize()
    from.copy(wrist).addScaledVector(way, -0.004)
    // The curve cuts the corner at its middle point: that is moved out, so that the arm passes near the elbow.
    middle.copy(wrist).addScaledVector(way, length * 1.12)
    // To the shoulder, which is below and behind the eyes: so no end is seen, and nothing has to fade.
    end.copy(shoulder)
    const goal = this.hides(eye, her)
    this.short.value = this.mesh.visible ? this.short.value + (goal - this.short.value) * ease(CUFF.pace, dt) : goal
    this.mesh.visible = true
  }

  /** How much the arm behind the cuff is in the way, 0..1. */
  private hides(eye: Vector3, her: { x: number; y: number; z: number; yaw: number } | null): number {
    const [from, middle, end] = this.bow
    // A bow begins with twice the way to its middle point.
    const metre = 1 / Math.max(0.1, 2 * from.distanceTo(middle))
    this.ends.value.set(CUFF.from * metre, CUFF.to * metre)
    let [near, covers] = [9, 0]
    if (her) face.set(her.x + Math.sin(her.yaw) * CUFF.face.ahead, her.y + CUFF.face.high, her.z + Math.cos(her.yaw) * CUFF.face.ahead).sub(eye)
    const far = face.length()
    // The upper arm is beside the eyes, where nobody looks.
    for (let i = 0; i < 6; i++) {
      const t = this.ends.value.y + (0.6 - this.ends.value.y) * i / 5
      point.set(0, 0, 0).addScaledVector(from, (1 - t) ** 2).addScaledVector(middle, 2 * t * (1 - t)).addScaledVector(end, t * t).sub(eye)
      const away = point.length()
      near = Math.min(near, away)
      if (her && away < far) covers = Math.max(covers, 1 - smoothstep(0, CUFF.face.soft, point.angleTo(face) - Math.asin(Math.min(1, CUFF.face.radius / far))))
    }
    return Math.max(covers, smoothstep(CUFF.near[0], CUFF.near[1], near))
  }

  hide(): void { this.mesh.visible = false }
  dispose(): void {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as ReturnType<typeof lit>).dispose()
  }
}
