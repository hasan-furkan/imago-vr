import { Group, Mesh, SphereGeometry, Vector3, type CubeTexture } from 'three'
import { LAMP } from '../core/lamp'
import { LIGHT, SKY, VERTEX_COMMON } from '../view/light'
import { lit } from '../view/moth'
import { AROUND, PHOTO } from '../view/room'
import { Joiner, at, tube } from './shapes'

/**
 * The part of the dome that opens: twenty leaves of iron and glass on a ring, as in the Blender scene the house was rendered from.
 * They stand exactly where the photograph shows them and wear the photograph while they are closed, so nothing is
 * seen to change when the real ones take over. The house's shell ends at the ring from then on (room.ts).
 * No transparency: a pane works out for itself what stands behind it.
 */
const COUNT = 20
const HALF = Math.PI / COUNT * 0.97
const RING = { radius: 5.6 * Math.cos(58.4 * Math.PI / 180), height: 2.9 + 4 * Math.sin(58.4 * Math.PI / 180) } as const
/** A point of the closed roof: q 0 at the ring, 1 at the crown. */
const crown = (q: number, c: number): Vector3 => {
  const b = (58.4 + 31.6 * q) * Math.PI / 180
  return at(5.6 * Math.cos(b) * Math.cos(c), 2.9 + 4 * Math.sin(b), -5.6 * Math.cos(b) * Math.sin(c))
}
/** Where the bars across a leaf are, as parts of it, and in metres from the ring. */
const ACROSS = [0.055, 0.333, 0.643] as const
const metres = (q: number): number => {
  let sum = 0
  for (let i = 0; i < 40; i++) sum += crown(q * i / 40, 0).distanceTo(crown(q * (i + 1) / 40, 0))
  return sum
}

const MOVES = /* glsl */ `
attribute vec4 leaf; attribute vec3 pane;
varying vec3 vNormal, vRest, vPane; varying float vKind, vOwn, vLeaf;
/** leaf: angle of the hinge, number, kind (0 glass, 1 iron, 2 iron that stays). */
void main() {
  vec3 p = position, n = normal; float moved = uRoof;
  if (leaf.z < 1.5) {
    float late = .22 * (.5 + .5 * sin(leaf.y * 2.4)), k = clamp(uRoof * 1.22 - late, 0., 1.); k = k * k * (3. - 2. * k); moved = k;
    vec3 out_ = vec3(cos(leaf.x), 0., -sin(leaf.x));
    // Those behind the visitor swing outwards: nothing comes down on anybody's head.
    float a = radians(112. + 9. * sin(leaf.y * 1.7)) * k * (out_.z > .5 ? -1. : 1.) + uShake * .012 * sin(uTime * 13. + leaf.y * 5.);
    vec3 h = out_ * ${RING.radius.toFixed(4)} + vec3(0., ${RING.height.toFixed(4)}, 0.), d = p - h;
    float ca = cos(a), sa = sin(a), s = -dot(d, out_), t = d.y, ns = -dot(n, out_), nt = n.y;
    p += -out_ * (s * ca + t * sa - s) + vec3(0., -s * sa + t * ca - t, 0.);
    n += -out_ * (ns * ca + nt * sa - ns) + vec3(0., -ns * sa + nt * ca - nt, 0.);
  }
  vRest = position; vNormal = n; vPane = pane; vKind = leaf.z; vLeaf = leaf.y; vOwn = smoothstep(.01, .30, moved);
  gl_Position = seen(p);
}`

const roofLeaf = {
  vertex: VERTEX_COMMON.replace('uniform float uTime, uMirror;', 'uniform float uTime, uMirror, uRoof, uShake;') + MOVES,
  fragment: LIGHT + SKY + AROUND + PHOTO + /* glsl */ `
varying vec3 vNormal, vRest, vPane; varying float vKind, vOwn, vLeaf;
/** How much of a pixel a bar covers that is 2w wide: never less than its share, so a thin one does not flicker. */
float bar(float x, float w, float px) { return clamp((min(abs(x) + .5 * px, w) - max(abs(x) - .5 * px, -w)) / px, 0., 1.); }
vec3 iron(vec3 n, vec3 v) {
  vec3 l; vec3 light = flame(vPlace, l);
  vec3 h = normalize(MOONWAY + v);
  float shine = pow(max(0., dot(n, h)), 14.) * .30 + pow(1. - max(0., dot(n, v)), 4.) * .05;
  return vec3(.030, .032, .030) * (light * max(0., dot(n, l)) + night(n, 1.) * 1.5) + SILVER * uMoon * shine * .6;
}
void main() {
  vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal); if (dot(n, v) < 0.) n = -n;
  vec3 own;
  float px = fwidth(vPane.x), py = fwidth(vPane.y);
  if (vKind > .5) own = iron(n, v);
  else {
    vec2 hole = through(cameraPosition, -v);
    vec3 behind = v.y < 0. && length(hole) < RING ? sky(-v) : nightAt(normalize(vPlace - v * 1.8 - EYE));
    vec2 cell = vec2(floor((vPane.x / vPane.z + 1.) * 1.5), step(${metres(ACROSS[1]).toFixed(3)}, vPane.y) + step(${metres(ACROSS[2]).toFixed(3)}, vPane.y));
    float one = hash(cell + floor(vLeaf + .5) * 7.3);
    // Rain has run down from the crown for thirty years.
    vec4 dirt = texture2D(uSky, vec2(vPane.x * .55 + floor(vLeaf + .5) * .37, vPane.y * .30)); float film = smoothstep(.30, .85, dirt.b * .65 + dirt.r * .45);
    float through_ = abs(dot(n, MOONWAY));
    own = behind * vec3(.62, .74, .76) * (1. - .55 * film) * (.85 + .3 * one);
    own += SILVER * uMoon * (.012 + .085 * film) * (.25 + .75 * through_);
    // Each pane is a little out of true: one after the other it catches the moon, and the lamp, while the leaf swings.
    vec3 m = normalize(n + .05 * (vec3(one, fract(one * 7.), fract(one * 13.)) - .5)), r = reflect(-v, m);
    own += SILVER * uMoon * 1.1 * pow(max(0., dot(r, MOONWAY)), 90.);
    vec3 miss = cross(r, uLamp - vPlace); own += WARM * uPower * .09 * exp(-dot(miss, miss) * 40.) * step(0., dot(r, uLamp - vPlace));
    float lines = max(bar(abs(vPane.x) - vPane.z / 3., .010, px) * step(vPane.y, ${metres(ACROSS[2]).toFixed(3)}), max(bar(vPane.y - ${metres(ACROSS[0]).toFixed(3)}, .010, py), max(bar(vPane.y - ${metres(ACROSS[1]).toFixed(3)}, .010, py), bar(vPane.y - ${metres(ACROSS[2]).toFixed(3)}, .010, py))));
    own = mix(own, iron(n, v), lines);
  }
  vec3 c = vOwn < 1. ? mix(photo(vRest), own, vOwn) : own;
  // Glass and iron up here are as blue as the photographed ones beside them already.
  moonSeen = 0.;
  gl_FragColor = shown(c + haze(cameraPosition, vPlace));
}`,
}
const above = {
  vertex: VERTEX_COMMON + 'void main() { gl_Position = seen(position); }',
  fragment: LIGHT + SKY + 'void main() { gl_FragColor = shown(sky(normalize(vPlace - cameraPosition)) + haze(cameraPosition, vPlace)); }',
}

function shape(): Joiner {
  const all = new Joiner()
  const rows = [0, 0.055, 0.2, 0.36, 0.52, 0.68, 0.84, 0.992] as const
  const none = [0, 0, 1] as const
  for (let i = 0; i < COUNT; i++) {
    const c = 2 * Math.PI * (i + 0.5) / COUNT + Math.PI / COUNT
    const up = rows.map(q => crown(Math.min(1, q + 0.01), c).sub(crown(Math.max(0, q - 0.01), c)).normalize())
    // Glass: one sheet, its thin bars are drawn into it.
    const first = rows.map((q, row) => [-1, 0, 1].map(f => {
      const p = crown(q, c + f * HALF)
      const n = at(-Math.sin(c), 0, -Math.cos(c)).cross(up[row] as Vector3).normalize()
      const wide = 5.6 * Math.cos((58.4 + 31.6 * q) * Math.PI / 180) * Math.sin(HALF)
      return all.point(p, n, { leaf: [c, i, 0, 0], pane: [f * wide, metres(q), Math.max(wide, 0.001)] })
    }))
    for (let row = 0; row + 1 < rows.length; row++) for (let k = 0; k < 2; k++) {
      const [a, b, d, e] = [first[row]?.[k], first[row]?.[k + 1], first[row + 1]?.[k], first[row + 1]?.[k + 1]] as [number, number, number, number]
      all.face(a, b, d)
      all.face(b, e, d)
    }
    for (const s of [-1, 1]) all.add(tube([0, 0.25, 0.5, 0.75, 0.97].map(q => crown(q, c + s * HALF)), 0.019, 5, 3), { leaf: [c, i, 1, 0], pane: none })
  }
  const stays = { leaf: [0, 0, 2, 0], pane: none }
  all.add(tube(Array.from({ length: 40 }, (_, i) => at(Math.cos(i * Math.PI / 20) * RING.radius, RING.height, Math.sin(i * Math.PI / 20) * RING.radius)), 0.036, 60, 4, true), stays)
  // The rod that carries the lamp's chain and the ropes of the wheel, under the ring.
  const { x, z } = LAMP.top
  const wide = Math.sqrt(RING.radius ** 2 - z ** 2)
  all.add(tube([at(-wide, 6.24, z), at(0, 6.24, z), at(wide, 6.24, z)], 0.014, 2, 5), stays)
  all.add(tube(Array.from({ length: 10 }, (_, i) => at(x + Math.cos(i * Math.PI / 5) * 0.045, 6.24 + Math.sin(i * Math.PI / 5) * 0.045, z)), 0.012, 14, 4, true), stays)
  return all
}

export class Dome {
  readonly group = new Group()
  private readonly shake = { value: 0 }

  constructor(house: { night: CubeTexture; paint: CubeTexture; slope: CubeTexture; tint: CubeTexture }) {
    const uniforms = { uNight: { value: house.night }, uTint: { value: house.tint }, uPaint: { value: house.paint }, uSlope: { value: house.slope }, uShake: this.shake }
    const leaves = new Mesh(shape().build(), lit(roofLeaf, { double: true, uniforms }))
    leaves.name = 'roof'
    // After the shell: only what is really open to the sky is worked out.
    // Its colour depends only on the direction. It lies behind her as long as she is drawn (LAST in moth/carriage.ts).
    const sky = new Mesh(new SphereGeometry(980, 18, 3, 0, 2 * Math.PI, 0, 1.05), lit(above, { double: true }))
    sky.name = 'sky'
    sky.renderOrder = 9
    for (const mesh of [leaves, sky]) {
      mesh.frustumCulled = false
      this.group.add(mesh)
    }
  }

  /** `speed`: how fast it moves. It is drawn only once it has begun to move: until then the photograph is enough. */
  update(open: number, speed: number): void {
    this.group.visible = open > 0
    this.shake.value = Math.min(1, speed * 7)
  }
}
