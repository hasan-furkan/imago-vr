import {
  AdditiveBlending, BufferGeometry, CatmullRomCurve3, DynamicDrawUsage, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh,
  PlaneGeometry, Quaternion, ShaderMaterial, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FLAME_SHAPE, flameShape } from '../breath/shape'
import { LAMP, type HangingLamp } from '../core/lamp'
import { LIGHT, VERTEX_COMMON, shared } from './light'
import { lit } from './moth'

const SIZE = 0.72
/** Heights are measured from the foot in the drawing, from the handle in the house. */
const up = (y: number): number => (y - 0.475) * SIZE
const turned = (profile: readonly (readonly [number, number])[], n = 32): BufferGeometry =>
  new LatheGeometry(profile.map(([r, y]) => new Vector2(r * SIZE, up(y))), n)
const wire = (points: readonly Vector3[], radius: number, n = 20, closed = false): BufferGeometry =>
  new TubeGeometry(new CatmullRomCurve3([...points], closed), n, radius, 6, closed)

const FOOT = [[0.0005, 0], [0.085, 0], [0.092, 0.008], [0.092, 0.018], [0.08, 0.026], [0.086, 0.04], [0.09, 0.062], [0.08, 0.078], [0.05, 0.084], [0.03, 0.088], [0.026, 0.1], [0.0005, 0.102]] as const
const CAP = [[0.07, 0.292], [0.082, 0.29], [0.086, 0.298], [0.07, 0.318], [0.04, 0.34], [0.034, 0.356], [0.042, 0.362], [0.036, 0.378], [0.012, 0.39], [0.0005, 0.392]] as const
const GLASS = [[0.052, 0.084], [0.066, 0.11], [0.078, 0.15], [0.08, 0.19], [0.074, 0.24], [0.066, 0.292]] as const
const FLAME = [[0.0005, 0.1], [0.007, 0.106], [0.0125, 0.12], [0.0135, 0.134], [0.0105, 0.152], [0.005, 0.172], [0.0005, 0.19]] as const

const brass = {
  vertex: VERTEX_COMMON + /* glsl */ `
varying vec3 vN, vLocal;
void main() { vLocal = position; vN = mat3(modelMatrix) * normal; gl_Position = seen((modelMatrix * vec4(position, 1.)).xyz); }`,
  fragment: LIGHT + /* glsl */ `
varying vec3 vN, vLocal;
void main() {
  vec3 v = normalize(eyePlace() - vPlace), n = normalize(vN), r = reflect(-v, n);
  vec3 d = uLamp - vPlace; float l2 = dot(d, d); vec3 l = d / sqrt(l2);
  float spots = .5 + .25 * (sin(vLocal.x * 190. + sin(vLocal.y * 90.) * 2.) + sin(vLocal.z * 170. + vLocal.y * 130.));
  vec3 metal = mix(vec3(.46, .25, .09), vec3(.20, .10, .045), .5 * spots);
  // It stands in its own light: bright where it faces the flame, warm glass above and below, night elsewhere.
  vec3 c = metal * WARM * uPower * .013 / (l2 + .004) * max(0., dot(n, l) * .8 + .2);
  float miss = length(cross(r, d)); c += metal * WARM * uPower * .55 * exp(-miss * miss * 700.) * step(0., dot(r, d));
  c += metal * WARM * uPower * .035 * smoothstep(-.4, .9, dot(r, l));
  c += metal * COLD * (.012 + .10 * pow(max(0., dot(r, MOON)), 6.));
  gl_FragColor = shown(c);
}`,
}
const glass = {
  vertex: brass.vertex,
  fragment: LIGHT + /* glsl */ `
varying vec3 vN, vLocal;
void main() {
  vec3 v = normalize(eyePlace() - vPlace), n = normalize(vN);
  float edge = pow(1. - abs(dot(n, v)), 3.);
  float soot = smoothstep(-.32, -.17, vLocal.y);
  vec3 c = WARM * uPower * (  .10 * edge + .014 + .05 * soot * edge) + COLD * .02 * edge;
  gl_FragColor = vec4(shown(c).rgb, 1.);
}`,
}
const fire = {
  vertex: VERTEX_COMMON + FLAME_SHAPE + /* glsl */ `
varying float vUp; varying vec3 vN;
void main() {
  vec3 p = position; float h = clamp((p.y + .270) / .065, 0., 1.); vUp = h; vN = mat3(modelMatrix) * normal;
  float w = h * h; p.x += w * .007 * (sin(uTime * 9.1) + .6 * sin(uTime * 15.7 + 1.)); p.z += w * .006 * sin(uTime * 11.3 + 2.); p.y += w * .010 * (sin(uTime * 7.3) * .5 + sin(uTime * 13.1) * .5);
  p = flamed(p, h, -.270);
  gl_Position = seen((modelMatrix * vec4(p, 1.)).xyz);
}`,
  fragment: LIGHT + /* glsl */ `
varying float vUp; varying vec3 vN;
void main() {
  vec3 c = mix(vec3(.25, .30, .9) * .4, vec3(1., .62, .22) * 6., smoothstep(.0, .22, vUp)) * mix(1., .55, smoothstep(.55, 1., vUp));
  gl_FragColor = shown(c * (.75 + .25 * uPower));
}`,
}
/** What the eye makes of a flame in the dark: a soft light around it. */
const glow = {
  vertex: /* glsl */ `
uniform float uMirror; varying vec2 vAt;
void main() {
  vAt = position.xy * 2.; vec4 p = modelMatrix * vec4(0., 0., 0., 1.); if (uMirror > .5) p.y = -p.y;
  vec4 c = viewMatrix * p; c.xy += position.xy * .62; gl_Position = projectionMatrix * c;
}`,
  fragment: /* glsl */ `
precision highp float; uniform float uPower, uMirror, uTime; varying vec2 vAt;
void main() {
  float r = length(vAt); float f = max(0., 1. - r);
  float g = .30 * exp(-r * r * 90.) + .085 * f * f * f + .05 * f * f;
  vec3 c = vec3(1., .60, .28) * g * uPower * (uMirror > .5 ? .25 : 1.);
  float n = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) - .5;
  gl_FragColor = vec4(max(vec3(0.), c + n / 255.), 1.);
}`,
}

const LINKS = 146
const GAP = 0.0345

export class LampView {
  readonly group = new Group()
  readonly reflection = new Group()
  private readonly bodies: Group[] = []
  private readonly chains: InstancedMesh[] = []
  private readonly place = new Vector3()
  private readonly turn = new Quaternion()
  private readonly way = new Vector3()
  private readonly matrix = new Matrix4()
  private readonly spin = new Quaternion()
  private readonly one = new Vector3(1, 1, 1)
  private readonly down = new Vector3(0, 1, 0)
  private readonly quarter = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2)

  constructor() {
    const wires: BufferGeometry[] = []
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.785
      const at = (r: number, y: number): Vector3 => new Vector3(Math.cos(a) * r * SIZE, up(y), Math.sin(a) * r * SIZE)
      wires.push(wire([at(0.09, 0.06), at(0.098, 0.17), at(0.084, 0.298)], 0.003, 8))
    }
    wires.push(wire(Array.from({ length: 16 }, (_, i) => new Vector3(Math.cos(i * Math.PI / 8) * 0.098 * SIZE, up(0.17), Math.sin(i * Math.PI / 8) * 0.098 * SIZE)), 0.003, 40, true))
    wires.push(wire(Array.from({ length: 13 }, (_, i) => new Vector3(Math.cos(i * Math.PI / 12) * 0.088 * SIZE, up(0.31 + 0.165 * Math.sin(i * Math.PI / 12)), 0)), 0.0036, 28))
    const strip = (g: BufferGeometry): BufferGeometry => { g.deleteAttribute('uv'); return g }
    const metal = mergeGeometries([turned(FOOT), turned(CAP), ...wires].map(strip))
    const shell = strip(turned(GLASS, 28))
    const flame = strip(turned(FLAME, 12))
    const link = strip(new TorusGeometry(0.0105, 0.0027, 3, 6).scale(0.78, 1.85, 1))
    link.computeVertexNormals()
    for (const mirror of [false, true]) {
      const to = mirror ? this.reflection : this.group
      const body = new Group()
      const add = (g: BufferGeometry, m: ShaderMaterial, order = 0): Mesh => {
        const mesh = new Mesh(g, m)
        mesh.frustumCulled = false
        mesh.renderOrder = mirror ? order - 4 : order
        body.add(mesh)
        return mesh
      }
      add(metal, lit(brass, { mirror, double: true }))
      const fires = add(flame, lit(fire, { mirror, double: true, uniforms: flameShape }))
      this.burning.push(fires)
      const adding = { transparent: true, blending: AdditiveBlending, depthWrite: false }
      if (!mirror) add(shell, Object.assign(lit(glass, { mirror, double: true }), adding), 20)
      const light = new Mesh(new PlaneGeometry(1, 1), Object.assign(new ShaderMaterial({ vertexShader: glow.vertex, fragmentShader: glow.fragment, uniforms: { uPower: shared.uPower, uTime: shared.uTime, uMirror: { value: mirror ? 1 : 0 } } }), adding))
      light.position.y = -LAMP.flame
      light.frustumCulled = false
      light.renderOrder = mirror ? -3.5 : 21
      body.add(light)
      this.burning.push(light)
      to.add(body)
      this.bodies.push(body)
      if (!mirror) {
        const chain = new InstancedMesh(link, lit({ vertex: brass.vertex.replaceAll('modelMatrix', '(modelMatrix * instanceMatrix)'), fragment: brass.fragment }, { mirror }), LINKS)
        chain.instanceMatrix.setUsage(DynamicDrawUsage)
        chain.frustumCulled = false
        to.add(chain)
        this.chains.push(chain)
      }
    }
  }

  /** A point `high` metres above the handle, on the chain. */
  handle(high: number, to: Vector3): Vector3 { return to.copy(this.at).addScaledVector(this.way, high) }
  /** The line a hand closes round: the handle (0), or the chain (1). */
  bar(chain: number, to: Vector3): Vector3 {
    to.set(1, 0, 0).applyQuaternion(this.hang)
    if (to.dot(this.way) < 0) to.negate()
    return to.multiplyScalar(1 - chain).addScaledVector(this.way, chain).normalize()
  }
  private readonly at = new Vector3()
  private readonly hang = new Quaternion()

  private readonly burning: Mesh[] = []
  /** `alive`: 1 burning, 0 out. How the flame shrinks and bends is told to its shader by `flameShape`. */
  update(lamp: HangingLamp, alive = 1): void {
    for (const mesh of this.burning) {
      mesh.visible = alive > 0.01
    }
    const { place, turn, way, matrix, spin, one } = this
    turn.set(-lamp.swingZ * 0.5, 0, lamp.swingX * 0.5, 1).normalize().multiply(spin.setFromAxisAngle(this.down, lamp.twist))
    this.hang.copy(turn)
    this.at.set(lamp.x, lamp.y, lamp.z)
    place.set(lamp.x, lamp.y, lamp.z)
    for (const body of this.bodies) {
      body.position.copy(place)
      body.quaternion.copy(turn)
    }
    shared.uLamp.value.set(0, -LAMP.flame, 0).applyQuaternion(turn).add(place)
    shared.uLampTurn.value.setFromMatrix4(matrix.makeRotationFromQuaternion(spin.copy(turn).invert()))
    way.set(LAMP.top.x, LAMP.top.y, LAMP.top.z).sub(place).normalize()
    spin.setFromUnitVectors(this.down, way)
    const [chain] = this.chains
    if (!chain) return
    for (let i = 0; i < LINKS; i++) {
      const t = 0.012 + i * GAP
      matrix.compose(place.set(lamp.x + way.x * t, lamp.y + way.y * t, lamp.z + way.z * t), i % 2 ? turn.copy(spin) : turn.copy(spin).multiply(this.quarter), one)
      chain.setMatrixAt(i, matrix)
    }
    chain.instanceMatrix.needsUpdate = true
  }
}
