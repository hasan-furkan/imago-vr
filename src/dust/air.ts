import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial, Vector4, type WebGLRenderer } from 'three'

const GRAINS = 260
/** A grain is seen for so long (s). */
const LASTS = 14
const view = new Vector4()

const drift = {
  vertex: /* glsl */ `
attribute vec4 born; attribute vec3 seed;
uniform float uNow, uHigh; varying float vSeen;
void main() {
  float age = uNow - born.w, t = age / ${LASTS.toFixed(1)};
  vec3 p = born.xyz;
  // Carried on by the wing for a moment, then it sinks, rocking, each grain at its own pace.
  float slow = 1. - exp(-age * 1.3);
  p += (seed - .5) * vec3(1.1, .8, 1.1) * slow;
  p.y += .22 * slow - age * (.030 + .035 * seed.x);
  p.x += .05 * sin(age * (.5 + seed.y) + seed.z * 40.); p.z += .05 * cos(age * (.4 + seed.z) + seed.x * 40.);
  vec4 c = viewMatrix * vec4(p, 1.);
  float size = (.0022 + .0022 * seed.y) * projectionMatrix[1][1] * uHigh / max(.05, -c.z);
  // Each turns slowly and shows its bright side now and then, softly.
  float side = .35 + .65 * pow(.5 + .5 * sin(age * (.7 + 1.3 * seed.z) + seed.y * 60.), 3.);
  vSeen = smoothstep(0., .06, t) * (1. - smoothstep(.45, 1., t)) * side * min(1., size * size / 4.) * smoothstep(.12, .35, -c.z);
  gl_PointSize = clamp(size, 2., 9.);
  gl_Position = age < 0. || t > 1. || p.y < .02 ? vec4(2., 2., 2., 1.) : projectionMatrix * c;
}`,
  fragment: /* glsl */ `
precision highp float;
uniform float uCold; varying float vSeen;
void main() {
  vec2 d = gl_PointCoord * 2. - 1.;
  gl_FragColor = vec4(vec3(.55, .78, 1.) * max(0., 1. - dot(d, d)) * vSeen * (.34 + .30 * uCold), 1.);
}`,
}

/** A little of her dust in the air where she passed. One draw call while any of it is there, otherwise none. */
export class AirDust {
  readonly points: Points
  private readonly born = new BufferAttribute(new Float32Array(GRAINS * 4).fill(-1e6), 4)
  private readonly uniforms = { uNow: { value: 0 }, uHigh: { value: 880 }, uCold: { value: 0 } }
  private next = 0
  private owed = 0
  private last = -1e6

  constructor(private readonly random: () => number = Math.random) {
    const geometry = new BufferGeometry()
    const seed = new Float32Array(GRAINS * 3)
    for (let i = 0; i < seed.length; i++) seed[i] = random()
    this.born.setUsage(DynamicDrawUsage)
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(GRAINS * 3), 3))
    geometry.setAttribute('born', this.born)
    geometry.setAttribute('seed', new BufferAttribute(seed, 3))
    const material = new ShaderMaterial({ vertexShader: drift.vertex, fragmentShader: drift.fragment, uniforms: this.uniforms, transparent: true, blending: AdditiveBlending, depthWrite: false })
    this.points = new Points(geometry, material)
    this.points.frustumCulled = false
    this.points.renderOrder = 23
    this.points.visible = false
    this.points.onBeforeRender = renderer => { this.uniforms.uHigh.value = (renderer as WebGLRenderer).getCurrentViewport(view).w / 2 }
  }

  /** `from`: where she sheds it now, or null. `much`: grains in a second. `cold`: how much moonlight falls in. */
  update(dt: number, from: { x: number; y: number; z: number } | null, much = 90, cold = 0): void {
    const now = this.uniforms.uNow.value += dt
    this.uniforms.uCold.value = cold
    if (from) {
      this.owed += much * dt
      while (this.owed >= 1) {
        this.owed--
        const r = this.random
        this.born.setXYZW(this.next, from.x + (r() - 0.5) * 0.5, from.y + (r() - 0.5) * 0.4, from.z + (r() - 0.5) * 0.4, now)
        this.next = (this.next + 1) % GRAINS
        this.born.needsUpdate = true
        this.last = now
      }
    }
    this.points.visible = now - this.last < LASTS
  }

  /** Is any of it still in the air? */
  get there(): boolean { return this.points.visible }

  dispose(): void {
    this.points.geometry.dispose()
    ;(this.points.material as ShaderMaterial).dispose()
  }
}
