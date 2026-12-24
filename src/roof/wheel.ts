import { BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, Quaternion, SphereGeometry, Vector3 } from 'three'
import { LIGHT, VERTEX_COMMON } from '../view/light'
import { lit } from '../view/moth'
import { AXES, WHEEL, type Roof } from './roof'
import { Joiner, at, dice, tube } from './shapes'

const R = WHEEL.radius
/** Of the post. */
const TOP = WHEEL.y + 0.16
const wheelIron = {
  vertex: VERTEX_COMMON + /* glsl */ `
uniform mat4 uTurn; uniform float uTurned, uShake;
attribute vec3 tone, what;
varying vec3 vNormal, vTone, vAt, vWhat;
/** what: 1 turns with the wheel; 0 iron, 1 leaf, 2 rope; how far along. */
void main() {
  mat4 m = what.x > .5 ? uTurn : mat4(1.);
  vNormal = mat3(m) * normal; vTone = tone; vAt = position; vWhat = what;
  vec3 p = (m * vec4(position, 1.)).xyz;
  // The ivy shakes when the iron does.
  if (what.y > .5 && what.y < 1.5) p += vec3(sin(uTime * 31. + p.y * 60.), sin(uTime * 27. + p.x * 70.), cos(uTime * 35. + p.y * 50.)) * .007 * uShake * smoothstep(1.7, .7, p.y);
  if (what.y > 1.5) p += vec3(sin(uTime * 1.1 + p.y * 2.), 0., cos(uTime * .9 + p.y * 1.7)) * .008 * sin(clamp((p.y - .1) / 1.2, 0., 1.) * 3.1416);
  gl_Position = seen(p);
}`,
  fragment: LIGHT + /* glsl */ `
uniform sampler2D uSky; uniform float uTurned, uGleam, uWheel;
varying vec3 vNormal, vTone, vAt, vWhat;
void main() {
  vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal); if (dot(n, v) < 0.) n = -n;
  // The cap of the lamp shades it a little less than true: it has to be found in the dark.
  vec3 l; vec3 light = min(flame(vPlace, l) * 1.15, WARM * 1.1) * uWheel; float nl = dot(n, l); vec3 h = normalize(l + v), hm = normalize(MOONWAY + v);
  vec3 c;
  if (vWhat.y < .5) {
    vec3 s = texture2D(uSky, vAt.xy * 2.3 + vAt.z * 1.7).rgb; float rust = smoothstep(.42, .60, s.g * .7 + s.r * .4), pit = s.g;
    // Hands have worn the paint off the rim, down to bright iron.
    float worn = vWhat.z * smoothstep(.55, .35, s.r);
    vec3 paint = mix(vTone * (.75 + .5 * pit), vec3(.068, .034, .019) * (.6 + .9 * pit), rust); paint = mix(paint, vec3(.24, .22, .19), worn * .8);
    float gloss = mix(.55, .10, rust) + worn * 1.3;
    c = paint * (light * max(0., nl * .9 + .1) + night(n, 1.) * 1.3);
    c += light * gloss * (.55 * pow(max(0., dot(n, h)), 46.) + .07 * pow(max(0., dot(n, h)), 7.)) * step(0., nl);
    if (uGleam >= 0. && vWhat.x > .5 && length(vAt.xy) > .14) {
      // The rim is wet: as it strains, the night in the panes runs along it once, on the side that is turned up to them.
      float off = atan(vAt.y, vAt.x) + uTurned - (3.6 - uGleam * 7.4); off -= 6.2832 * floor(off / 6.2832 + .5);
      float ends = smoothstep(0., .12, uGleam) * smoothstep(1., .88, uGleam);
      vec3 hw = normalize(normalize(vec3(-.35, .85, .25)) + v); float wet = pow(max(0., dot(n, hw)), 18.) + .12 * pow(max(0., dot(n, hw)), 3.);
      c += SILVER * ends * wet * (.85 * exp(-off * off * 26.) + .16 * exp(-off * off * 4.));
    }
    c += SILVER * uMoon * moonbeam(vPlace) * gloss * .38 * pow(max(0., dot(n, hm)), 24.);
  } else if (vWhat.y < 1.5) {
    vec3 tone = vTone * (.7 + .8 * vWhat.z);
    c = tone * (light * (max(0., nl) + .55 * max(0., -nl)) + night(n, 1.) + .5 * moonlight(vPlace, -n)) + light * .06 * pow(max(0., dot(n, h)), 26.) * step(0., nl);
  } else {
    // Twisted hemp; it runs when the wheel turns.
    float way = vWhat.z, fine = smoothstep(2.2, .5, distance(vPlace, cameraPosition));
    float twist = .5 + .5 * sin((vAt.y + way * uTurned * .05) * 420. + atan(vNormal.x, vNormal.z) * 2.);
    c = vTone * mix(.8, .45 + .7 * twist, fine) * (light * max(0., nl * .8 + .2) + night(n, 1.) * 1.3);
  }
  gl_FragColor = shown(c);
}`,
}

/** An ivy leaf, folded along its middle, 1 m from the stem to the tip. */
function ivy(): BufferGeometry {
  const outline = [[0, 0], [0.18, 0.40], [0.40, 0.24], [0.58, 0.34], [1, 0], [0.58, -0.34], [0.40, -0.24], [0.18, -0.40]] as const
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([0.38, 0, 0, ...outline.flatMap(([x, y]) => [x, y, 0.35 * Math.abs(y) - 0.10 * x * x])], 3))
  geometry.setIndex(outline.flatMap((_, i) => [0, 1 + i, 1 + (i + 1) % outline.length]))
  geometry.computeVertexNormals()
  return geometry
}

function shape(): Joiner {
  const all = new Joiner()
  const roll = dice(97)
  const paint = [0.20, 0.235, 0.17] as const
  const dark = [0.075, 0.085, 0.078] as const
  const iron = (turns: number, worn = 0): readonly number[] => [turns, 0, worn]
  const ring = (r: number, z: number, n: number): Vector3[] => Array.from({ length: n }, (_, i) => at(Math.cos(i / n * 2 * Math.PI) * r, Math.sin(i / n * 2 * Math.PI) * r, z))
  // The wheel, in its own directions: x right, y up, z towards the visitor.
  all.add(tube(ring(R, 0, 24), 0.0125, 48, 8, true), { tone: paint, what: iron(1, 1) })
  all.add(tube(ring(0.032, 0, 10), 0.013, 14, 6, true), { tone: paint, what: iron(1) })
  for (let i = 0; i < 5; i++) {
    const a = 2 * Math.PI * i / 5 + 0.3
    const bent = (u: number): Vector3 => { const r = 0.03 + (R - 0.03) * u; const b = a + 0.38 * Math.sin(u * Math.PI); return at(Math.cos(b) * r, Math.sin(b) * r, 0) }
    all.add(tube([0, 0.17, 0.33, 0.5, 0.67, 0.83, 1].map(bent), 0.0078, 12, 6), { tone: paint, what: iron(1) })
    const peg = (z: number): Vector3 => at(Math.cos(a) * R, Math.sin(a) * R, z)
    all.add(tube([peg(0), peg(0.02), peg(0.045)], 0.0095, 2, 7), { tone: paint, what: iron(1, 1) })
    all.add(new SphereGeometry(0.0145, 9, 6), { tone: paint, what: iron(1, 1) }, new Matrix4().setPosition(peg(0.05)))
  }
  all.add(tube([at(0, 0, 0.03), at(0, 0, -0.1), at(0, 0, -0.22)], 0.0145, 2, 8), { tone: dark, what: iron(1) })
  all.add(new SphereGeometry(0.023, 10, 6), { tone: paint, what: iron(1, 1) }, new Matrix4().makeScale(1, 1, 0.7).setPosition(0, 0, 0.026))
  // What stays: the drum, the post with its foot, the ropes up to the rod in the roof.
  const { normal, right } = AXES
  const back = at(WHEEL.x - normal.x * 0.2, WHEEL.y - normal.y * 0.2, WHEEL.z - normal.z * 0.2)
  const away = (from: Vector3, side: number, to = 0): Vector3 => from.clone().add(at(right.x * side + normal.x * to, right.y * side + normal.y * to, right.z * side + normal.z * to))
  all.add(tube([away(back, 0, 0.055), back, away(back, 0, -0.035)], 0.040, 2, 12), { tone: dark, what: iron(0) })
  for (const end of [0.055, -0.035]) all.add(tube([away(back, 0, end - 0.004), away(back, 0, end + 0.004)], 0.056, 1, 14), { tone: dark, what: iron(0) })
  const post = at(back.x - normal.x * 0.06, 0, back.z - normal.z * 0.06)
  all.add(tube([post, post.clone().setY(TOP / 2), post.clone().setY(TOP)], 0.0165, 3, 8), { tone: dark, what: iron(0) })
  all.add(new SphereGeometry(0.027, 9, 7), { tone: dark, what: iron(0) }, new Matrix4().setPosition(post.x, TOP + 0.015, post.z))
  for (const [y, r] of [[0.012, 0.075], [0.035, 0.045], [0.07, 0.027]] as const) all.add(tube([post.clone().setY(y - 0.012), post.clone().setY(y + 0.012)], r, 1, 10), { tone: dark, what: iron(0) })
  // Down the post, round a block at its foot, along the floor to the wall: up through the air they would hang in her wings.
  const block = at(post.x + away(at(0, 0, 0), 0, 0.045).x, 0.075, post.z + away(at(0, 0, 0), 0, 0.045).z)
  const outward = at(-0.62, 0, 0.785)
  const ropes = [-1, 1].map(side => [away(back, 0.041 * side), away(block, 0.036 * side)] as const)
  all.add(tube([away(block, 0, -0.02), block, away(block, 0, 0.02)], 0.036, 2, 12), { tone: dark, what: iron(0) })
  for (const [i, [high, low]] of ropes.entries()) {
    const hemp = { tone: [0.15, 0.115, 0.07], what: [0, 2, i ? 1 : -1] }
    all.add(tube([high, high.clone().lerp(low, 0.5), low], 0.0052, 12, 5), hemp)
    all.add(tube([0, 0.35, 0.7, 1].map(u => low.clone().addScaledVector(outward, u * 2.6).setY(0.05 - 0.03 * Math.sin(u * Math.PI))), 0.0052, 12, 5), hemp)
  }

  // Nobody has turned it for thirty years: ivy has climbed the post, one rope, and a part of the rim.
  const leaf = (p: Vector3, out: Vector3, size: number, turns: number): void => {
    const x = out.clone().add(at(roll(-0.5, 0.5), roll(-0.9, 0.2), roll(-0.5, 0.5))).normalize()
    const z = out.clone().add(at(roll(-0.4, 0.4), roll(0.1, 0.8), roll(-0.4, 0.4)))
    z.addScaledVector(x, -z.dot(x)).normalize()
    const m = new Matrix4().makeBasis(x, z.clone().cross(x), z).scale(at(size, size, size)).setPosition(p)
    const shade = roll(0.55, 1.15)
    all.add(ivy(), { tone: [0.075 * shade, 0.17 * shade, 0.055 * shade], what: [turns, 1, roll(0.2, 0.7)] }, m)
  }
  const vine = (points: Vector3[], every: number, size: number, turns: number, outward: (p: Vector3) => Vector3): void => {
    all.add(tube(points, 0.0028, points.length, 3), { tone: [0.085, 0.07, 0.035], what: [turns, 1, 0.3] })
    for (let i = 0; i < points.length; i += every) {
      const p = points[Math.floor(i)] as Vector3
      leaf(p, outward(p), size * roll(0.6, 1.2), turns)
    }
  }
  const round = (low: Vector3, high: Vector3, r: number, turns: number, n: number, from = 0): Vector3[] => Array.from({ length: n }, (_, i) => {
    const u = i / (n - 1)
    return low.clone().lerp(high, u).add(at(Math.cos(from + u * turns * 6.283) * r, 0, Math.sin(from + u * turns * 6.283) * r))
  })
  vine(round(post.clone().setY(0.02), post.clone().setY(TOP - 0.02), 0.022, 3.2, 30), 1, 0.062, 0, p => at(p.x - post.x, 0.004, p.z - post.z).normalize())
  vine(round(post.clone().setY(0.02), post.clone().setY(0.8), 0.022, -2.1, 18, 2), 1, 0.055, 0, p => at(p.x - post.x, 0.004, p.z - post.z).normalize())
  const [high, low] = ropes[1] as readonly [Vector3, Vector3]
  vine(round(low, low.clone().lerp(high, 0.6), 0.011, 4, 24), 1, 0.05, 0, p => at(Math.sin(p.y * 31), 0.1, Math.cos(p.y * 31)).normalize())
  const onRim = Array.from({ length: 13 }, (_, i) => { const a = 2.5 + i * 0.13; const b = i * 1.5; const r = R + Math.cos(b) * 0.0145; return at(Math.cos(a) * r, Math.sin(a) * r, Math.sin(b) * 0.0145) })
  vine(onRim, 1.4, 0.046, 1, p => at(p.x, p.y, 0.09).normalize())
  return all
}

export class WheelView {
  readonly mesh: Mesh
  private readonly turn = new Matrix4()
  private readonly turned = { value: 0 }
  private readonly shake = { value: 0 }
  private readonly gleam = { value: -1 }
  private readonly still = new Matrix4()
  private readonly spin = new Matrix4()

  constructor() {
    const v = (a: { x: number; y: number; z: number }): Vector3 => at(a.x, a.y, a.z)
    this.still.makeBasis(v(AXES.right), v(AXES.above), v(AXES.normal)).setPosition(WHEEL.x, WHEEL.y, WHEEL.z)
    this.mesh = new Mesh(shape().build(), lit(wheelIron, { double: true, uniforms: { uTurn: { value: this.turn }, uTurned: this.turned, uShake: this.shake, uGleam: this.gleam } }))
    this.mesh.name = 'wheel'
    this.mesh.frustumCulled = false
  }

  update(roof: Roof, time: number): void {
    // When it creaks by itself it strains against the ratchet: light runs along the iron.
    const tremble = roof.jolt * (0.028 * Math.sin(time * 23) + 0.02 * Math.sin(time * 37 + 1))
    const shown = roof.turned + roof.sway + tremble
    this.turned.value = shown
    this.shake.value = roof.jolt
    this.gleam.value = roof.gleam
    this.turn.multiplyMatrices(this.still, this.spin.makeRotationZ(shown))
  }
}
/** How a hand is turned that holds the rim there: for pictures and tests. */
export const palmOnRim = (along: Vector3, side: 0 | 1): Quaternion => {
  const n = at(AXES.normal.x, AXES.normal.y, AXES.normal.z)
  const x = along.clone().multiplyScalar(along.x * (side ? 1 : 1) < 0 ? -1 : 1).normalize()
  // The back of the hand looks at the visitor and up; the fingers go over the rim and away from them.
  const back = n.clone().multiplyScalar(0.5).add(at(0, 0.85, 0))
  back.addScaledVector(x, -back.dot(x)).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, back, x.clone().cross(back)))
}
