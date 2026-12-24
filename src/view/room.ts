import { CircleGeometry, CubeTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, RepeatWrapping, type BufferGeometry, type Texture } from 'three'
import { BUMP, LIGHT, SKY, VERTEX_COMMON, shared } from './light'
import { asset } from '../asset'
import { lit, picture, type Shader } from './moth'
import { fur } from './mothShaders'
import { Pack } from './pack'
import type { Thrift } from './thrift'

const VERTEX = VERTEX_COMMON + /* glsl */ `
attribute vec4 color, extra;
varying vec3 vNormal, vColor; varying vec2 vUv, vExtra;
void main() {
  vNormal = normal; vColor = color.rgb; vUv = uv; vExtra = extra.xy;
  vec3 p = position;
  p += vec3(sin(uTime * .8 + p.x * 3. + p.z * 2.), 0., cos(uTime * .7 + p.z * 3.)) * extra.y * extra.y * (.006 + .05 * uGust);
  gl_Position = seen(p);
}`

const STONE = LIGHT + BUMP + /* glsl */ `
uniform sampler2D uStone; uniform vec3 uTone;
varying vec3 vNormal, vColor; varying vec2 vUv, vExtra;
void main() {
  vec4 s = texture2D(uStone, vUv); vec3 v = normalize(eyePlace() - vPlace);
  vec3 n = bump(normalize(vNormal), vUv, s.zw - .5, 1.7);
  float earth = 0.;
#ifdef EARTH
  earth = vColor.g;
#endif
  float moss = clamp(s.y * 1.1, 0., 1.);
  vec3 tone = mix(uTone * s.x * vColor.r, vec3(.070, .098, .022) * (.4 + 1.4 * s.x), moss);
  tone = mix(tone, vec3(.050, .038, .024) * (.4 + 1.3 * s.x), earth);
  vec3 l; vec3 light = flame(vPlace, l) * pastHer(vPlace);
  float nl = max(0., dot(n, l)); vec3 h = normalize(l + v);
  // Thirty years of damp: what is not moss shines a little.
  float wet = (1. - moss) * (1. - earth) * (.4 + s.x);
  vec3 c = tone * light * nl + light * wet * .13 * pow(max(0., dot(n, h)), 34.) * step(0., nl);
  c = c * mix(.35, 1., vExtra.x) + tone * night(n, vExtra.x);
  gl_FragColor = shown(c);
}`

const LEAF = LIGHT + /* glsl */ `
varying vec3 vNormal, vColor; varying vec2 vUv, vExtra;
void main() {
  vec3 v = normalize(eyePlace() - vPlace), n = normalize(vNormal); if (dot(n, v) < 0.) n = -n;
  float off = abs(vUv.x - .5), rib = 1. - smoothstep(.0, .05, off), side = pow(abs(cos((vUv.y - off * .45) * 40.)), 12.) * .30;
  vec3 tone = vColor * vColor * (1. + .55 * max(rib, side));
  vec3 l; vec3 light = flame(vPlace, l) * pastHer(vPlace); float nl = dot(n, l);
  vec3 c = tone * light * max(0., nl) + tone * vec3(1.5, 1.35, .5) * light * max(0., -nl) * .6;
  c += light * .07 * pow(max(0., dot(n, normalize(l + v))), 30.) * step(0., nl);
  c = c * mix(.3, 1., vExtra.x) + tone * night(n, vExtra.x) + COLD * .012 * vExtra.x * pow(1. - max(0., dot(n, v)), 4.);
  gl_FragColor = shown(c);
}`

export const AROUND = /* glsl */ `
uniform samplerCube uNight, uTint;
/** The pictures were taken as one looks at them from inside; the graphics card counts cubes from outside. */
vec3 nightAt(vec3 d) {
  vec4 c = textureCube(uNight, vec3(-d.x, d.yz)); vec3 closed = pow(c.rgb, vec3(1.55)) * vec3(.74, .88, 1.) * .21;
  // The same house with the roof open and the moon in it: its brightness lies in the fourth channel, its colour in a small picture.
  if (uMoon > 0.) closed = mix(closed, pow(c.a, 1.75) * 2. * textureCube(uTint, vec3(-d.x, d.yz)).rgb * vec3(.80, .94, 1.) * .27, uMoon);
  return closed;
}
`
/** The house as it was rendered (here called the photograph), with the lamp's light on it. `where`: the place on the shell. */
export const PHOTO = /* glsl */ `
uniform samplerCube uPaint, uSlope;
const vec3 EYE = vec3(0., 1.62, 2.25);
vec3 photo(vec3 where) {
  vec3 d = normalize(where - EYE), q = vec3(-d.x, d.yz);
  vec3 c = nightAt(d);
  vec4 paint = textureCube(uPaint, q); vec3 n = normalize(textureCube(uSlope, q).xyz - .5);
  float back = smoothstep(-.15, .25, d.z);
  vec3 p = EYE + d / max(paint.a, .05);
  vec3 l; vec3 light = flame(p, l) * pastHer(p); float nl = dot(n, l);
  c += paint.rgb * paint.rgb * light * (max(0., nl) + .35 * max(0., -nl)) * 1.6;
  // The lamp again in the old panes, each a little out of true.
  float r = length(p.xz);
  if (r > 5.0 || p.y > 3.2) {
    vec3 inward = normalize(vec3(-p.x, p.y > 2.9 ? -(p.y - 2.9) * 1.4 : 0., -p.z));
    vec2 pane = floor(vec2(atan(p.x, p.z) * 9.55, p.y * 1.7)); float a = hash(pane + 7.), b = hash(pane + 31.);
    vec3 m = normalize(inward + .014 * vec3(a - .5, b - .5, a - b)); vec3 v = normalize(where - eyePlace());
    vec3 miss = cross(reflect(v, m), uLamp - p);
    c += WARM * uPower * (.10 * exp(-dot(miss, miss) * 160.) + .0035 * exp(-dot(miss, miss) * 5.)) * smoothstep(.02, .10, paint.g + .05) * (1. - back);
  }
  return c;
}
`
/** Everything out of reach: a picture rendered from the Blender scene that still knows how far each leaf is and where it faces. */
const shell: Shader = {
  vertex: VERTEX_COMMON + 'void main() { vec3 p = position; p.y -= .16 * (1. - smoothstep(.0, .5, p.y)); gl_Position = seen(p); }',
  fragment: LIGHT + AROUND + PHOTO + /* glsl */ `
void main() {
  if (dot(vPlace.xz, vPlace.xz) < 9. && vPlace.y < .3) discard;
  // The photograph ends at the ring as soon as the roof moves: what is above it is real then (src/roof/view.ts).
  if (uRoof > 0.) { vec3 d = vPlace - EYE; if (d.y > 0. && length(EYE.xz + d.xz / d.y * (HIGH - EYE.y)) < RING) discard; }
  gl_FragColor = shown(photo(vPlace) + haze(cameraPosition, vPlace));
}`,
}
const water: Shader = {
  vertex: VERTEX_COMMON + 'void main() { gl_Position = seen(position); }',
  fragment: LIGHT + SKY + AROUND + /* glsl */ `
void main() {
  vec3 v = normalize(vPlace - cameraPosition); vec2 w = waves(vPlace.xz);
  vec3 n = normalize(vec3(-w.x, 1., -w.y)), r = reflect(v, n);
  float back = mix(.10, .62, pow(1. - clamp(abs(v.y), 0., 1.), 2.2));
  vec3 up = normalize(r + vec3(0., .02, 0.));
  vec3 c = nightAt(up) * back;
  if (uRoof > 0.) {
    // The open sky lies in the pool, where the photograph has the opening: it is mirrored as from the visitor's eyes, too.
    // The moon is much brighter than the water can throw back at this angle, so it stays bright.
    float in_ = 1. - smoothstep(-.10, .04, length(through(vec3(0., 1.62, 2.25), r)) - gate());
    // Fine ripples break the moon into strips: whole it would lie there like a thing that floats.
    vec2 p = vPlace.xz; float fine = .5 + .5 * smoothstep(3.5, 1.2, distance(vPlace, cameraPosition));
    r = normalize(r + fine * vec3(.030 * sin(p.y * 118. + 2.2 * sin(p.x * 21. + uTime * .7) + uTime * 2.3), 0., .055 * sin(p.y * 83. + 1.7 * sin(p.x * 34. - uTime * .9) - uTime * 1.9) + .03 * sin(p.x * 61. + uTime * 1.4)));
    vec3 above = sky(r); c = mix(c, above * (back + .16 * smoothstep(.25, .9, above.g)), in_);
  }
  // Little sparks where a wave turns the flame towards the eye.
  vec3 miss = cross(r, uLamp - vPlace); c += WARM * uPower * .30 * back * exp(-dot(miss, miss) * 420.);
  vec3 l; vec3 light = flame(vPlace, l); c += vec3(.0045, .0060, .0040) * light * max(0., l.y);
  gl_FragColor = shown(c);
}`,
}

async function cube(name: string, folder = 'house'): Promise<CubeTexture> {
  const [right, left, up, front, back] = await Promise.all([0, 1, 2, 3, 4].map(k => picture(asset(`${folder}/${name}-${k}.webp`))))
  const image = (t: Texture | undefined): HTMLImageElement => t?.image as HTMLImageElement
  const empty = document.createElement('canvas')
  empty.width = empty.height = image(right).width
  const texture = new CubeTexture([image(left), image(right), image(up), empty, image(back), image(front)] as HTMLImageElement[])
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.generateMipmaps = true
  texture.flipY = false
  texture.needsUpdate = true
  return texture
}

export interface RoomAssets { room: Pack; shell: Pack; floor: Texture; stone: Texture; bark: Texture; night: CubeTexture; paint: CubeTexture; slope: CubeTexture; tint: CubeTexture }
export async function loadRoom(): Promise<RoomAssets> {
  const tiled = async (name: string): Promise<Texture> => {
    const t = await picture(asset(`${name}.webp`), 8)
    t.wrapS = t.wrapT = RepeatWrapping
    return t
  }
  const [room, shellPack, floor, stone, bark, night, paint, slope, tint, sky] = await Promise.all([
    Pack.load(asset('room.bin')), Pack.load(asset('house/shell.bin')), tiled('floor'), tiled('stone'), tiled('bark'), cube('night'), cube('paint'), cube('slope'), cube('tint', 'roof'), tiled('roof/sky')])
  shared.uSky.value = sky
  return { room, shell: shellPack, floor, stone, bark, night, paint, slope, tint }
}

export class RoomView {
  readonly group = new Group()

  constructor(assets: RoomAssets, thrift: Thrift) {
    const add = (geometry: BufferGeometry, material: ReturnType<typeof lit>, name: string, order = 0): Mesh => {
      const mesh = new Mesh(geometry, material)
      mesh.frustumCulled = false
      mesh.renderOrder = order
      mesh.name = name
      this.group.add(mesh)
      return mesh
    }
    const { room } = assets
    const stone = (texture: Texture, tone: readonly [number, number, number]): Record<string, { value: unknown }> => ({ uStone: { value: texture }, uTone: { value: tone } })
    const around = { uNight: { value: assets.night }, uTint: { value: assets.tint } }
    const disc = new CircleGeometry(1.65, 48)
    disc.rotateX(-Math.PI / 2)
    // First, and without depth: whatever is upside down below it is drawn over it.
    const surface = lit(water, { uniforms: around, defines: { WATER: '' } })
    surface.depthWrite = false
    add(disc, surface, 'water', -10)
    // Then the water closes: only its depth, so that nothing behind it is drawn over the picture.
    const lid = new MeshBasicMaterial({ colorWrite: false })
    const cover = new Mesh(disc, lid)
    cover.renderOrder = -3
    this.group.add(cover)
    const bark = room.mesh('stump')
    const wood = stone(assets.bark, [0.34, 0.25, 0.17])
    add(bark, lit({ vertex: VERTEX, fragment: STONE }, { mirror: true, double: true, uniforms: wood }), 'stump in the water', -5)
    add(bark, lit({ vertex: VERTEX, fragment: STONE }, { uniforms: wood }), 'stump')
    add(room.mesh('rim'), lit({ vertex: VERTEX, fragment: STONE }, { double: true, uniforms: stone(assets.stone, [0.30, 0.285, 0.24]) }), 'rim')
    add(room.mesh('floor'), lit({ vertex: VERTEX, fragment: STONE }, { double: true, defines: { EARTH: '' }, uniforms: stone(assets.floor, [0.24, 0.235, 0.20]) }), 'floor', 5)
    add(room.mesh('greens'), lit({ vertex: VERTEX, fragment: LEAF }, { double: true }), 'greens')
    thrift.thins(add(room.mesh('moss'), lit(fur, { double: true, defines: { COMB: '' }, coverage: true }), 'moss'), 0.5)
    // Last: most of it is hidden behind something nearer.
    add(assets.shell.mesh('shell'), lit(shell, { double: true, uniforms: { ...around, uPaint: { value: assets.paint }, uSlope: { value: assets.slope } } }), 'shell', 8)
  }
}
