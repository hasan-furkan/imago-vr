import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, SphereGeometry } from 'three'
import { BONES, HandMeasure, boneFrames, restPose, type RestPose } from '../core/handBones'
import { HandField } from '../core/handField'
import { growSurface, type HandSurface } from '../core/handSurface'
import type { HandSide } from '../core/joints'
import { LIGHT, VERTEX_COMMON } from './light'
import { DUST, dust } from '../dust/skin'
import { lit } from './moth'

const skin = {
  vertex: VERTEX_COMMON + /* glsl */ `
uniform mat4 uHand[${BONES.length}];
attribute vec4 joints, weights; attribute vec2 more;
varying vec3 vNormal, vRest; varying vec2 vMore; varying float vArm;
void main() {
  vArm = position.z; vRest = position;
  mat4 m = uHand[int(joints.x)] * weights.x + uHand[int(joints.y)] * weights.y + uHand[int(joints.z)] * weights.z + uHand[int(joints.w)] * weights.w;
  vNormal = mat3(m) * normal; vMore = more;
  gl_Position = seen((m * vec4(position, 1.)).xyz);
}`,
  fragment: LIGHT + DUST + /* glsl */ `
varying vec3 vNormal, vRest; varying vec2 vMore; varying float vArm;
void main() {
  // The arm was not measured: it is in the sleeve (sleeve.ts).
  if (vArm > .022) discard;
  vec3 v = normalize(eyePlace() - vPlace), n = normalize(vNormal), l; vec3 light = flame(vPlace, l);
  light = min(light, vec3(3.));
  vec3 tone = mix(vec3(.50, .29, .19), vec3(.62, .40, .30), vMore.y);
  float nl = dot(n, l), edge = pow(1. - max(0., dot(n, v)), 2.5);
  vec3 c = tone * light * max(0., nl * .8 + .2) * .55;
  // A flame shines red through fingers.
  c += vec3(.50, .07, .02) * light * pow(max(0., -dot(v, l)), 2.) * (.10 + .55 * edge);
  c += light * (.03 + .10 * vMore.y) * pow(max(0., dot(n, normalize(l + v))), 24.) * step(0., nl);
  c += tone * night(n, 1.) * 1.6 + COLD * .010 * edge;
  // The dust keeps its colour in the moonlight, the skin under it does not.
  vec3 dusty = dusted(vRest, n, v, 1. - .75 * vMore.y);
  moonSeen *= 1. - clamp(dot(dusty, vec3(1.)) / (dot(c + dusty, vec3(1.)) + 1e-4), 0., 1.); c += dusty;
  // Dark in the mouth of the sleeve.
  c *= .15 + .85 * smoothstep(.016, -.010, vArm);
  gl_FragColor = shown(c);
}`,
}
const handle = {
  vertex: VERTEX_COMMON + 'varying vec3 vNormal; void main() { vNormal = mat3(modelMatrix) * normal; gl_Position = seen((modelMatrix * vec4(position, 1.)).xyz); }',
  fragment: LIGHT + /* glsl */ `
varying vec3 vNormal;
void main() { vec3 n = normalize(vNormal), l; vec3 light = min(flame(vPlace, l), vec3(3.)); gl_FragColor = shown(vec3(.05, .045, .04) * (light * max(0., dot(n, l) * .8 + .2) + night(n, 1.) * 2.)); }`,
}

const SAMPLES = 30
const CELL = 0.0054

/** The materials of a hand and of a controller, to have their programs made early. */
export const handMaterials = (): ReturnType<typeof lit>[] => [lit(skin, { uniforms: { ...dust, uHand: { value: BONES.map(() => new Matrix4()) } } }), lit(handle)]

/** One hand of this visitor: measured while it moves, then its skin is grown a little in every frame. */
export class HandView {
  readonly group = new Group()
  ready = false
  private measure: HandMeasure
  private work: Generator<undefined, HandSurface> | null = null
  private rest: RestPose | null = null
  private readonly inverse: Matrix4[] = []
  private readonly frames = BONES.map(() => new Matrix4())
  private readonly lengths = new Float32Array(BONES.length)
  private readonly matrices = BONES.map(() => new Matrix4())
  /** Each hand has its own dust. */
  readonly dust = { value: 0 }
  private readonly material = lit(skin, { uniforms: { uDust: this.dust, uHand: { value: this.matrices } } })
  private body: Mesh | null = null
  private readonly grip: Mesh

  constructor(private readonly side: HandSide) {
    this.measure = new HandMeasure(side)
    this.grip = new Mesh(new SphereGeometry(1, 16, 12).scale(0.022, 0.024, 0.055), lit(handle))
    this.grip.visible = this.grip.matrixAutoUpdate = false
    this.group.add(this.grip)
  }

  /** The controller in this hand, or null. */
  controller(matrix: Matrix4 | null): void {
    this.grip.visible = matrix !== null
    if (matrix) this.grip.matrix.copy(matrix)
  }

  /** The joints to show, or null. */
  pose(joints: Float32Array | null): void {
    if (!this.body) return
    this.body.visible = joints !== null
    if (!joints) return
    boneFrames(joints, this.side, this.frames, this.lengths)
    for (let i = 0; i < BONES.length; i++) (this.matrices[i] as Matrix4).multiplyMatrices(this.frames[i] as Matrix4, this.inverse[i] as Matrix4)
  }

  /** `budget` in milliseconds. */
  grow(joints: Float32Array | null, exact: boolean, budget: number): void {
    if (this.ready || budget <= 0) return
    if (!this.work) {
      if (!joints || !exact) return
      this.measure.add(joints)
      if (this.measure.samples < SAMPLES) return
      this.rest = restPose(this.measure)
      this.work = growSurface(new HandField(this.rest, this.measure.radii), CELL)
    }
    const end = performance.now() + budget
    try {
      while (performance.now() < end) {
        const next = this.work.next()
        if (!next.done) continue
        this.finish(next.value)
        return
      }
    } catch {
      // Begun again from new samples.
      this.measure = new HandMeasure(this.side)
      this.work = null
    }
  }

  private finish(s: HandSurface): void {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(s.positions, 3))
    geometry.setAttribute('normal', new BufferAttribute(s.normals, 3))
    geometry.setAttribute('joints', new BufferAttribute(new Float32Array(s.bones), 4))
    geometry.setAttribute('weights', new BufferAttribute(s.weights, 4))
    const more = new Float32Array(s.presence.length * 2)
    for (let i = 0; i < s.presence.length; i++) {
      more[i * 2] = s.presence[i] as number
      more[i * 2 + 1] = s.nail[i] as number
    }
    geometry.setAttribute('more', new BufferAttribute(more, 2))
    geometry.setIndex(new BufferAttribute(s.indices, 1))
    for (const frame of (this.rest as RestPose).frames) this.inverse.push(frame.clone().invert())
    this.body = new Mesh(geometry, this.material)
    this.body.frustumCulled = false
    this.group.add(this.body)
    this.ready = true
    this.work = null
  }

  dispose(): void {
    this.body?.geometry.dispose()
    this.material.dispose()
  }
}
