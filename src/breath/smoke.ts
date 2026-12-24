import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, type IUniform } from 'three'
import { lit } from '../view/moth'
import type { Flame } from './flame'

const JOINTS = 72
/** The thread leaves the lamp's own frame at once: it stands still in the air while the lamp swings away under it. */
const thread = {
  vertex: /* glsl */ `
uniform vec3 uLamp; uniform float uTime, uSmoke, uAge, uEmber;
attribute vec2 at;
varying vec2 vAt; varying float vThin;
void main() {
  float h = at.y;
  // It rises about 0.22 m in a second, and is not longer than it is old.
  float high = h * min(.62, uAge * .22);
  // Smooth at first, then it loses its hold and curls.
  float loose = smoothstep(.16, .55, high);
  vec3 p = uLamp + vec3(0., high - .055, 0.);
  float s = high * 9. - uTime * 1.9;
  p.x += .0016 * sin(uTime * 1.1 + high * 5.) + loose * (.030 * sin(s) + .014 * sin(s * 2.3 + 1.)) + high * high * .10;
  p.z += loose * (.026 * cos(s * .9 + 2.) + .012 * sin(s * 1.9));
  vec4 c = viewMatrix * vec4(p, 1.);
  // Never thinner than about a pixel: there it becomes fainter instead.
  float w = mix(.0018, .015, loose), least = -c.z * .0011;
  vThin = min(1., w / least); w = max(w, least);
  if (h < .02) w = max(.0028, least);
  c.x += at.x * w; vAt = at;
  gl_Position = projectionMatrix * c;
}`,
  fragment: /* glsl */ `
precision highp float;
uniform float uSmoke, uEmber, uCold; varying vec2 vAt; varying float vThin;
void main() {
  float across = exp(-vAt.x * vAt.x * 3.2) - .04;
  float along = smoothstep(.0, .05, vAt.y) * pow(1. - vAt.y, 1.4);
  vec3 c = vec3(.50, .66, .95) * (.17 + .22 * uCold) * uSmoke * along * vThin;
  // What still glows on the wick lights the first centimetre.
  c += vec3(1., .22, .05) * uEmber * (.75 * step(vAt.y, .02) + .16 * exp(-vAt.y * 40.));
  gl_FragColor = vec4(max(vec3(0.), c * across), 1.);
}`,
}

/** The thread of smoke after the flame, with the last red of the wick. One draw call, and none when there is nothing to see. */
export class Smoke {
  readonly mesh: Mesh
  /** `cold`: how much moonlight falls in (0..1). */
  readonly uniforms: { uSmoke: IUniform<number>; uAge: IUniform<number>; uEmber: IUniform<number>; uCold: IUniform<number> } = { uSmoke: { value: 0 }, uAge: { value: 0 }, uEmber: { value: 0 }, uCold: { value: 0 } }

  constructor() {
    const at = new Float32Array(JOINTS * 4)
    const index: number[] = []
    for (let i = 0; i < JOINTS; i++) {
      at.set([-1, i / (JOINTS - 1), 1, i / (JOINTS - 1)], i * 4)
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('at', new BufferAttribute(at, 2))
    // three asks for it; the shader does not.
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(JOINTS * 6), 3))
    geometry.setIndex(index)
    const material = lit(thread, { double: true, uniforms: this.uniforms })
    material.transparent = true
    material.blending = AdditiveBlending
    material.depthWrite = false
    this.mesh = new Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 22
    this.mesh.visible = false
  }

  update(flame: Flame, cold = 0): void {
    const { uniforms: u } = this
    u.uSmoke.value = flame.smoke
    u.uAge.value = flame.since
    u.uEmber.value = flame.ember
    u.uCold.value = cold
    this.mesh.visible = flame.smoke > 0.002 || flame.ember > 0.01
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as ReturnType<typeof lit>).dispose()
  }
}
