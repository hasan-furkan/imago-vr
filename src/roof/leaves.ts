import { BufferGeometry, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh } from 'three'
import { clamp } from '../core/noise'
import { LIGHT, VERTEX_COMMON, shared } from '../view/light'
import { lit } from '../view/moth'
import { RING } from '../moth/places'
import { AXES, WHEEL } from './roof'
import { dice } from './shapes'

const COUNT = 300
const NOT_YET = 1e6
/** Ivy that the wheel shakes off, for so many calls; the first places in the lists. */
const IVY = 7
const CALLS = 4
const GREEN = IVY * CALLS
const ALL = GREEN + COUNT

const leaf = {
  vertex: VERTEX_COMMON + /* glsl */ `
attribute vec3 from, to; attribute vec4 kind; attribute float start;
varying vec3 vNormal; varying vec2 vAt; varying float vSeed, vGreen;
mat3 about(vec3 a, float t) { float c = cos(t), s = sin(t); vec3 d = a * (1. - c); return mat3(d.x * a + vec3(c, a.z * s, -a.y * s), d.y * a + vec3(-a.z * s, c, a.x * s), d.z * a + vec3(a.y * s, -a.x * s, c)); }
void main() {
  float t = uTime - start, whole = (from.y - to.y) / kind.y, s = clamp(t / whole, 0., 1.);
  // It lets go slowly, then sways down from side to side as dry leaves do, and lies still where it lands.
  float gone = s * s * (1.6 - .6 * s), swing = smoothstep(0., .08, s) * smoothstep(1., .86, s), w = 2.1 + 1.4 * kind.w, a = kind.x * 6.283;
  vec3 p = mix(from, to, vec3(s, gone, s));
  // Low down there is no room for wide swings.
  float room = min(1., (from.y - to.y) / 4.), beat = sin(t * w + a);
  p += vec3(cos(a), 0., sin(a)) * beat * .24 * swing * room; p.y += (.09 * beat * beat - .04) * swing * room;
  float lie = to.y < .05 && dot(to.xz, to.xz) < 2.6 ? smoothstep(.97, 1., s) : 0.;
  // On the water: a slow drift, and the little rise and fall of the waves.
  p.xz += lie * .035 * vec2(sin(uTime * .11 + a * 3.), cos(uTime * .09 + a * 5.)) * smoothstep(0., 20., t - whole);
  p.y += lie * .003 * sin(uTime * 1.3 + a * 4.);
  mat3 turn = about(vec3(-sin(a), 0., cos(a)), swing * (cos(t * w + a) * 1.15 + step(.66, kind.w) * 9. * (1. - s))) * about(vec3(0., 1., 0.), a * 3. + (1. - s) * 5. * (kind.w - .5));
  turn = about(vec3(1., 0., 0.), lie * (.05 * sin(uTime * 1.1 + a) + uGust * .22 * sin(uTime * 7. + a))) * turn;
  // No two are dried alike: some narrow, some rolled up, some almost flat.
  vec3 q = position * kind.z; q.z *= .55 + .45 * fract(kind.w * 9.1); q.y *= mix(-.5, 1.7, fract(kind.w * 3.7)) * mix(1., .6, lie);
  vNormal = turn * normal; vAt = position.xz; vSeed = kind.w; vGreen = step(from.y, 3.);
  // Not fallen yet: nothing of it is there.
  gl_Position = t < 0. ? vec4(0., 0., 2., 1.) : seen(p + turn * q);
}`,
  fragment: LIGHT + /* glsl */ `
varying vec3 vNormal; varying vec2 vAt; varying float vSeed, vGreen;
void main() {
  vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal); if (dot(n, v) < 0.) n = -n;
  vec3 tone = mix(vec3(.150, .062, .024), vec3(.235, .140, .058), fract(vSeed * 5.3)) * (.45 + .75 * fract(vSeed * 11.7));
  tone = mix(tone, vec3(.075, .17, .055) * (.7 + .5 * vSeed), vGreen);
  float rib = 1. - smoothstep(.0, .05, abs(vAt.y)), side = pow(abs(cos((vAt.x - abs(vAt.y) * .9) * 24.)), 10.); tone *= 1. + .55 * max(rib, side * .5) - .35 * smoothstep(.25, .55, length(vAt));
  vec3 l; vec3 light = min(flame(vPlace, l), vec3(4.)); float nl = dot(n, l);
  vec3 c = tone * light * (max(0., nl) + .75 * max(0., -nl)) + light * .05 * pow(max(0., dot(n, normalize(l + v))), 18.) * step(0., nl);
  c += tone * (night(n, 1.) + .8 * moonlight(vPlace, -n));
  gl_FragColor = shown(c);
}`,
}

/** A leaf with five lobes that dried and curled, one metre from the stem to the tip. */
function shape(): BufferGeometry {
  const points: number[] = [0.02, 0, 0]
  const index: number[] = []
  // From the tip round one side to the stem: angle in degrees and distance.
  const half = [[0, 0.66], [20, 0.40], [44, 0.56], [70, 0.38], [104, 0.45], [146, 0.33]] as const
  const outline = [...half, [180, 0.30] as const, ...half.slice(1).reverse().map(([a, r]) => [360 - a, r * 0.94] as const)]
  const n = outline.length
  outline.forEach(([degrees, r], i) => {
    const a = degrees * Math.PI / 180
    points.push(Math.cos(a) * r, 0.62 * r * r * (0.55 + 0.45 * Math.cos(a * 2 + 0.5)), Math.sin(a) * r * 0.88)
    index.push(0, 1 + (i + 1) % n, 1 + i)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** Where a leaf may come to rest: not in her, not on the visitor, not in the wheel. */
function free(x: number, z: number): boolean {
  if (Math.hypot(x, z) < 0.52) return false
  if (Math.abs(z) < 0.32 && Math.abs(x) < 1.35) return false
  if (Math.hypot(x, z - 2.3) < 0.52) return false
  if (Math.hypot(x - WHEEL.x, z - WHEEL.z) < 0.3) return false
  // Where she sits on the rim before the visitor.
  return Math.hypot(x - RING.x, z - RING.z) > RING.radius + 0.05
}

/** Thirty autumns that lay on the roof. The graphics card moves them; the processor only says when each one lets go. */
export class Leaves {
  readonly mesh: Mesh
  /** For each leaf, sorted: how far the roof is open when it lets go. */
  private readonly when: number[]
  private readonly start = new InstancedBufferAttribute(new Float32Array(ALL).fill(NOT_YET), 1)
  private next = 0
  private shaken = 0

  constructor() {
    const roll = dice(4711)
    // They slip in heaps: one goes and takes its neighbours along.
    this.when = Array.from({ length: COUNT }, () => clamp((Math.floor(roll() * 9) + 0.5) / 9 + roll(-0.09, 0.05) * roll(), 0.02, 0.96)).sort((a, b) => a - b)
    const from = new Float32Array(ALL * 3)
    const to = new Float32Array(ALL * 3)
    const kind = new Float32Array(ALL * 4)
    for (let i = 0; i < GREEN; i++) {
      let x = 0
      let z = 0
      do {
        x = WHEEL.x + roll(-0.24, 0.2)
        z = WHEEL.z + roll(-0.2, 0.2)
      } while (Math.abs(Math.hypot(x, z) - 1.93) < 0.05)
      to.set([x, Math.hypot(x, z) < 1.93 ? 0.205 : 0.022, z], i * 3)
      const a = roll(1.9, 4.4)
      const out = WHEEL.radius + 0.02
      from.set([WHEEL.x + (AXES.right.x * Math.cos(a) + AXES.above.x * Math.sin(a)) * out, WHEEL.y + (AXES.right.y * Math.cos(a) + AXES.above.y * Math.sin(a)) * out, WHEEL.z + (AXES.right.z * Math.cos(a) + AXES.above.z * Math.sin(a)) * out], i * 3)
      kind.set([roll(), roll(0.55, 0.85), roll(0.045, 0.07), roll(0, 0.6)], i * 4)
    }
    for (let i = GREEN; i < ALL; i++) {
      let x = 0
      let z = 0
      do {
        const a = roll(0, 2 * Math.PI)
        // Most into the pool, some onto its rim and the stones around it.
        const r = roll() < 0.66 ? 1.55 * Math.sqrt(roll(0.08, 1)) : roll(1.68, 3.3)
        x = r * Math.sin(a)
        z = r * Math.cos(a)
      } while (!free(x, z) || Math.abs(Math.hypot(x, z) - 1.62) < 0.06 || Math.abs(Math.hypot(x, z) - 1.93) < 0.06)
      const r = Math.hypot(x, z)
      to.set([x, r < 1.6 ? 0.016 : r < 1.93 ? 0.205 : 0.022, z], i * 3)
      // It fell from the leaf of the roof above it, a little further out.
      const far = Math.min(2.8, r + roll(0.1, 1.1)) / Math.max(r, 0.01)
      from.set([x * far + roll(-0.2, 0.2), roll(6.15, 6.6), z * far + roll(-0.2, 0.2)], i * 3)
      kind.set([roll(), roll(0.85, 1.5), roll(0.07, 0.14), roll()], i * 4)
    }
    const geometry = new InstancedBufferGeometry()
    const one = shape()
    geometry.index = one.index
    geometry.attributes = { ...one.attributes }
    geometry.instanceCount = GREEN
    geometry.setAttribute('from', new InstancedBufferAttribute(from, 3))
    geometry.setAttribute('to', new InstancedBufferAttribute(to, 3))
    geometry.setAttribute('kind', new InstancedBufferAttribute(kind, 4))
    this.start.setUsage(DynamicDrawUsage)
    geometry.setAttribute('start', this.start)
    this.mesh = new Mesh(geometry, lit(leaf, { double: true }))
    this.mesh.name = 'falling leaves'
    this.mesh.frustumCulled = false
    this.mesh.visible = false
  }

  /** `calls`: how often the wheel has called (Roof.calls). */
  update(open: number, calls = 0): void {
    const first = this.next + this.shaken
    while (this.shaken < Math.min(calls, CALLS)) {
      for (let k = 0; k < IVY; k++) this.start.setX(this.shaken * IVY + k, shared.uTime.value + 0.15 + k * 0.17)
      this.shaken++
    }
    while (this.next < COUNT && (this.when[this.next] as number) <= open) this.start.setX(GREEN + this.next++, shared.uTime.value)
    if (this.next + this.shaken === first) return
    this.start.needsUpdate = true
    // Those that have not let go are not even asked.
    ;(this.mesh.geometry as InstancedBufferGeometry).instanceCount = GREEN + this.next
    this.mesh.visible = true
  }
}
