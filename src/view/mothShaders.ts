import { LIGHT as HOUSE, VERTEX_COMMON } from './light'

/** Close to the lamp her white would burn out. What she gets on the stump lies below `knee` and stays as it is. */
const LIGHT = HOUSE + /* glsl */ `
/** As the eye does: with the lamp close to her everything is taken down together, so that light and shade keep their distance. */
float adapted() { vec3 d = uLamp - uThorax; return min(1., (dot(d, d) + .05) / 1.75); }
vec3 eased(vec3 light, float knee) { light *= adapted(); float m = max(light.r, 1e-4), over = max(0., m - knee); return light * (min(m, knee) + over / (1. + over * .9)) / m; }
`

const BONES = /* glsl */ `
uniform mat4 uBones[22];
uniform float uBreath;
attribute vec4 bone;
varying float vHead;
vec3 breathed(vec3 p) {
  float k = exp(-pow((p.y - 1.56) / .20, 2.)) * uBreath;
  return p + vec3(p.x * .035, .006, (p.z + .02) * .055) * k * step(.5, bone.x);
}
#ifdef TOES
uniform vec4 uGrip;
/** A foot that holds a finger bends round it, more and more towards the claws. The joints are those of src/moth/leg.ts. */
vec3 closed(vec3 p) {
  float b = floor(bone.y + .5) - 12.;
  if (b < 0. || mod(b, 3.) > .5) return p;
  int leg = int(b / 3. + .5); float grip = uGrip[leg];
  if (grip < .004) return p;
  bool fore = leg == 0 || leg == 2; float s = leg < 2 ? -1. : 1.;
  vec3 a = fore ? vec3(.1527 * s, 1.1719, .2313) : vec3(.2308 * s, 1.1655, .1077), t = fore ? vec3(.1407 * s, 1.1361, .2670) : vec3(.2315 * s, 1.1339, .1467);
  vec3 d = t - a, q = p - a; float along = clamp(dot(q, d) / dot(d, d), 0., 1.4);
  float w = grip * 1.25 * along * along;
  return a + vec3(q.x, q.y * cos(w) - q.z * sin(w), q.y * sin(w) + q.z * cos(w));
}
#else
vec3 closed(vec3 p) { return p; }
#endif
mat4 carried() { return uBones[int(bone.x + .5)] * (1. - bone.z / 255.) + uBones[int(bone.y + .5)] * (bone.z / 255.); }
`

/** The table of poses, read at a place on the sheet. */
const WING = /* glsl */ `
uniform highp sampler3D uPoses, uPoseNormals;
uniform mat4 uBones[22];
uniform vec2 uOpen, uLag;
uniform float uShiver;
/** Right, left: the stroke, and how far the tips stay behind it. Both tipped back by uRaise (radians). */
uniform vec4 uBeat;
uniform float uRaise;
attribute vec4 at, off;
attribute vec2 tex;
varying vec2 vTex;
varying vec3 vNormal;
varying vec4 vOff;
varying vec3 vAt;
vec3 swung(vec3 v, vec4 k) { v = vec3(v.x * k.x - v.z * k.y, v.y, v.x * k.y + v.z * k.x); return vec3(v.x, v.y * k.z - v.z * k.w, v.y * k.w + v.z * k.z); }
vec3 cell(vec2 uv, float p) { return vec3((uv.x * 63. + .5) / 64., (uv.y * 31. + .5 + at.z * 32.) / 64., (clamp(p, 0., 1.) * 16. + .5) / 17.); }
vec3 wing(out vec3 n) {
  float right = step(0., at.w);
  float p = mix(uOpen.y, uOpen.x, right) - mix(uLag.y, uLag.x, right) * at.x * at.x * 1.6 - .012 * at.z;
  vec3 c = cell(at.xy, p);
  vec3 x = texture(uPoses, c).xyz; n = normalize(texture(uPoseNormals, c).xyz);
  float s = at.x * at.x;
  x += n * (uShiver * .011 * (.25 + s) * sin(uTime * 118. + at.w * .9 - at.x * 2.4) + .006 * s * sin(uTime * 1.7 - at.x * 5. + at.y * 3. + at.w));
  if (off.y != 0.) { vec3 y = texture(uPoses, cell(vec2(at.x, abs(at.y - .06)), p)).xyz; x += normalize(x - y) * off.y; }
  // Closed, the right sheet lies over the left one.
  x += n * (off.x + .026 * right * (1. - smoothstep(.05, .45, p)) * smoothstep(.1, .4, at.x));
  // The stroke turns the whole wing in the shoulder; the root gives way, the outer part follows late, as cloth on a rod does.
  vec3 o = vec3(.10, 1.79 - .06 * at.z, -.07), d = x - o; float r = length(d);
  float stroke = mix(uBeat.y, uBeat.x, right), drag = mix(uBeat.w, uBeat.z, right), firm = .30 + .70 * smoothstep(0., .34, r);
  float a = stroke * firm - drag * smoothstep(.15, 1.9, r) * (1. + .35 * at.y), b = uRaise * firm;
  vec4 k = vec4(cos(a), sin(a), cos(b), sin(b));
  x = o + swung(d, k); n = swung(n, k);
  x.x *= at.w; n.x *= at.w;
  n = normalize(mat3(uBones[1]) * n);
  return (uBones[1] * vec4(x, 1.)).xyz;
}
`

/** Distance shapes the open wings: the far one falls back into the dark. */
const FALL = 'float fall(float shut) { float f = smoothstep(3.05, .90, distance(vPlace, uLamp)); return mix(f * f * 1.9 + .03, 1., shut); }\n'

export const sheet = {
  vertex: VERTEX_COMMON + WING + /* glsl */ `
void main() { vec3 n; vec3 p = wing(n); vNormal = n; vTex = tex; vOff = off; vAt = at.xyz; gl_Position = seen(p); }`,
  fragment: LIGHT + FALL + /* glsl */ `
uniform sampler2D uColor, uNormal;
varying vec2 vTex; varying vec3 vNormal; varying vec4 vOff; varying vec3 vAt;
void main() {
  vec4 paint = texture2D(uColor, vTex); paint.rgb *= paint.rgb;
  vec3 v = normalize(eyePlace() - vPlace), n = normalize(vNormal);
  float shine = .4;
#ifdef FINE
  vec3 m = texture2D(uNormal, vTex).xyz; shine = m.z;
  vec3 px = dFdx(vPlace), py = dFdy(vPlace); vec2 tx = dFdx(vTex), ty = dFdy(vTex);
  vec3 a = cross(py, n), b = cross(n, px);
  vec3 t = a * tx.x + b * ty.x, u = a * tx.y + b * ty.y;
  float k = inversesqrt(max(max(dot(t, t), dot(u, u)), 1e-12));
  n = normalize(n + (t * (m.x - .5) - u * (m.y - .5)) * k * 2.6);
#endif
  if (dot(n, v) < 0.) n = -n;
#ifdef VEIN
  // Veins and the rod in front are round and stand above the sheet.
  paint.rgb = mix(paint.rgb, vec3(.19, .085, .03), vAt.y < .004 ? 0. : .55); paint.a *= .15; shine = .55;
#endif
#ifdef FRINGE
  paint.rgb = mix(paint.rgb, vec3(.70, .66, .48), .4 * vOff.z); shine = .15;
  float hairs = .5 + .5 * sin(vOff.w * 2100.) * sin(vOff.w * 1270. + 2.); hairs = mix(hairs, .5, smoothstep(.0002, .0010, fwidth(vOff.w)));
  float cover = 1. - smoothstep(.25 + .4 * hairs, .65 + .35 * hairs, vOff.z);
#endif
  vec3 l; vec3 light = flame(vPlace, l);
  float nl = dot(n, l), shut = 1. - smoothstep(.1, .75, uOpen.x);
  float clear = min(max(.10, beside(vPlace)), pastHead(vPlace)); clear = mix(clear, 1., shut);
  float close = fall(shut), warm = (1. - shut) * smoothstep(.35, 1., close);
  light = eased(light * clear * close, 1.5);
  // Close to the flame the green bleaches to cream.
  paint.rgb = mix(paint.rgb, vec3(1., .92, .74) * max(paint.g, paint.r), .42 * warm);
  // Scales are velvet: they send light back at a flat angle, too.
  float front = max(0., nl * .90 + .10); front *= .30 + .70 * front;
  float rough = pow(1. - max(0., dot(n, v)), 3.);
  vec3 c = paint.rgb * light * (front + .25 * rough * max(0., nl));
  // What shines through is deeper in colour, and the veins stay dark in it.
  vec3 glow = pow(paint.rgb, vec3(1.25, 1.1, 1.35)) * paint.a * vec3(1.25, 1.1, .75);
  c += glow * light * pow(max(0., -nl), .8) * 1.15;
  vec3 h = normalize(l + v);
  c += light * vec3(1., .9, .72) * shine * pow(max(0., dot(n, h)), 22.) * .34 * step(0., nl);
  // Closed, the hind sheets lie under the fore ones.
  float deep = mix(1., .62, shut * vAt.z * smoothstep(.75, .45, vAt.x));
  c *= deep;
  c += paint.rgb * night(n, deep) + glow * moonlight(vPlace, -n) * .8 + glow * COLD * .115 * pow(max(0., -dot(n, MOON)), 1.2) * (1. - .75 * shut);
  // Where the lamp does not reach, the night does.
  c += paint.rgb * vec3(.30, .72, 1.) * (1. - shut) * (1. - min(1., close * clear)) * (.026 + .020 * n.y);
  gl_FragColor = shown(c);
#ifdef FRINGE
  gl_FragColor.a = cover;
#endif
}`,
}

export const wingFur = {
  vertex: VERTEX_COMMON + WING + /* glsl */ `
attribute vec4 across; varying float vAcross;
void main() { vec3 n; vec3 p = wing(n); vNormal = n * (off.x < 0. ? -1. : 1.); vTex = tex; vOff = off; vAt = at.xyz; vAcross = across.x; gl_Position = seen(p); }`,
  fragment: LIGHT + FALL + /* glsl */ `
uniform sampler2D uColor;
varying vec2 vTex; varying vec3 vNormal; varying vec4 vOff; varying vec3 vAt; varying float vAcross;
STRANDS
void main() {
  float cover = strands(vAcross, vOff.z, vOff.w);
  vec3 paint = texture2D(uColor, vTex).rgb; paint *= paint;
  vec3 tone = mix(vec3(.80, .74, .62), paint, smoothstep(.06, .30, vAt.x)) * (.72 + .5 * vOff.w) * mix(mix(.4, 1., smoothstep(.1, .3, vAt.x)), 1.05, vOff.z);
  vec3 v = normalize(eyePlace() - vPlace), n = normalize(vNormal);
  if (dot(n, v) < 0.) n = -n;
  vec3 l; vec3 light = eased(flame(vPlace, l) * min(pastHead(vPlace), max(.12, beside(vPlace))) * fall(1. - smoothstep(.1, .75, uOpen.x)), 1.5);
  float nl = dot(n, l);
  vec3 c = tone * light * (mix(max(0., nl * .62 + .38), max(0., nl * .9 + .1) * (.3 + .7 * max(0., nl)), smoothstep(.05, .22, vAt.x)) + .62 * pow(max(0., -nl), .8) + .35 * pow(max(0., -dot(v, l)), 4.)) + tone * night(n, .8);
  // Out of the lamp's reach the hair would stand as black splinters on a sheet that the night shines through. There it
  // takes the light of the sheet below it, a little darker, and runs out towards its tip.
  float dim = max(1. - smoothstep(0., .25, uPower), 1. - adapted()) * (1. - smoothstep(.10, .45, max(light.r, 0.)));
  vec3 glow = pow(paint, vec3(1.25, 1.1, 1.35)) * vec3(.55, .50, .34);
  vec3 below = paint * night(n, 1.) + glow * moonlight(vPlace, -n) * .8 + glow * COLD * .115 * pow(max(0., -dot(n, MOON)), 1.2) + paint * vec3(.30, .72, 1.) * (.026 + .020 * n.y);
  c = mix(c, max(c, below * mix(.62, .92, vOff.z)), dim); cover *= 1. - .70 * dim * smoothstep(.15, .95, vOff.z);
  gl_FragColor = vec4(shown(c).rgb, cover);
}`,
}

/** A lock is made of hairs that end one after the other. */
export const STRANDS = /* glsl */ `
uniform float uThrift;
float strands(float across, float along, float seed) {
#ifdef COMB
  float x = across * 5. + seed * 17.; float i = floor(x), f = fract(x) - .5;
  float r = fract(sin(i * 91.7 + seed * 47.3) * 4375.5);
  float width = mix(.62, .06, smoothstep(.25, .62 + .38 * r, along)) * (1. + .12 * uThrift);
  float w = max(fwidth(x), .02);
  float a = 1. - smoothstep(width - w * .5, width + w * .5, abs(f));
  // Too far away to tell the hairs apart: the lock thins out as a whole.
  return mix(a, clamp(width * 2., 0., 1.), smoothstep(.55, 1.1, w));
#else
  return 1.;
#endif
}
`

export const fur = {
  vertex: VERTEX_COMMON + BONES + /* glsl */ `
attribute vec4 tangent, info, tone; uniform float uThrift;
varying vec3 vNormal, vTangent, vTone; varying vec4 vInfo; varying float vPress;
#ifdef PRESSED
uniform vec4 uPress[16], uWay[16];
uniform int uPresses;
/** Under a hand the hair lies down, gives way to the sides, and goes with a stroke. The roots stay where they are. */
vec3 pressed(vec3 q, vec3 n, float along, out float down) {
  vec3 push = vec3(0.); float all = 0.; down = 0.;
  for (int i = 0; i < 16; i++) {
    if (i >= uPresses) break;
    vec3 d = q - uPress[i].xyz; float r = uPress[i].w, l = dot(d, d);
    if (l > r * r * 5.3) continue;
    float k = (1. - smoothstep(.45, 2.3, sqrt(l) / r)) * uWay[i].w, up = dot(d, n);
    vec3 side = d - n * up;
    // What would stand before the hand goes under it, the rest to its sides.
    push += k * (side / (length(side) + .012) * r * .55 + uWay[i].xyz * .036 - n * (max(0., up + r * .9) + .010));
    all += k;
    down = max(down, k);
  }
  push /= max(1., all); push *= min(1., .13 / max(length(push), 1e-4)) * min(1.25, 1. + all * .1);
  down *= along; return push * along;
}
#endif
void main() {
  mat4 b = carried(); vec3 p = breathed(closed(position));
  p += vec3(sin(uTime * 1.1 + position.y * 9. + position.x * 5.), 0., sin(uTime * .9 + position.y * 7.)) * .0022 * info.y * info.y;
  // Fewer locks, each a little wider: the skin stays covered.
  p += normalize(cross(tangent.xyz, normal) + vec3(1e-5)) * (info.x * 2. - 1.) * .0032 * uThrift * (1. - info.y);
  vNormal = mat3(b) * normal; vTangent = mat3(b) * tangent.xyz; vTone = tone.rgb; vInfo = info; vPress = 0.;
  vec3 q = (b * vec4(p, 1.)).xyz;
#ifdef PRESSED
  if (uPresses > 0) {
    vec3 push = pressed(q, normalize(vNormal), pow(info.y, .7), vPress);
    q += push; vTangent = normalize(vTangent + push * 14.);
  }
#endif
  gl_Position = seen(q);
}`,
  fragment: LIGHT + /* glsl */ `
varying vec3 vNormal, vTangent, vTone; varying vec4 vInfo; varying float vPress;
STRANDS
void main() {
  float cover = strands(vInfo.x, vInfo.y, vInfo.z);
  vec3 v = normalize(eyePlace() - vPlace), n = normalize(vNormal), t = normalize(vTangent);
  vec3 l; vec3 light = flame(vPlace, l);
  light *= mix(1., mix(.12, 1., pastHead(vPlace)), smoothstep(-.09, -.20, vPlace.y - uHead.y));
  light = eased(light, 1.1);
  float nl = dot(n, l), tl = dot(t, l), tv = dot(t, v);
  // Dark at the roots: that is what gives fur its depth.
  float root = mix(.16, 1., pow(vInfo.y, .8)); float open = mix(vInfo.w, 1., .25 * vInfo.y);
  // Pressed hair lets one see deeper: a little darker.
  vec3 tone = vTone * vTone * (.62 + .62 * vInfo.z) * (1. - .36 * vPress);
  float side = max(0., nl * .72 + .28); side *= side * .35 + .65; side = mix(side * side, side, adapted());
  float hair = sqrt(max(0., 1. - tl * tl));
  // Her own breast stands in the way of a lamp that is close beside her.
  light *= mix(mix(.30, 1., pastBody(vPlace + n * .10)), 1., smoothstep(.55, 1., adapted()));
  vec3 c = tone * light * side * mix(.55, 1., hair) * root * open;
  // Light that goes through the outermost hairs, against the lamp.
  c += tone * vec3(1.15, .95, .7) * light * pow(max(0., -dot(v, l)), 3.) * vInfo.y * vInfo.y * .8;
  if (uThrift < .995) {
  float spec = pow(max(0., sqrt(max(0., 1. - tl * tl)) * sqrt(max(0., 1. - tv * tv)) - tl * tv), 34.);
  c += light * vec3(1., .86, .62) * spec * .10 * (1. - uThrift) * vInfo.y * step(0., nl) * open;
  }
  float rim = pow(1. - max(0., dot(n, v)), 2.);
  c += tone * night(n, open * root) * (1. + 2.5 * rim);
  // The moon behind her catches the outermost hairs, more on her left.
  c += tone * COLD * .16 * pow(max(0., dot(-v, MOON) * .5 + .5), 2.) * rim * rim * vInfo.y * max(0., dot(n, normalize(vec3(.8, .45, -.4))) + .35);
  gl_FragColor = vec4(shown(c).rgb, cover);
}`,
}

const SOLID_VERTEX = VERTEX_COMMON + BONES + /* glsl */ `
attribute vec4 color, extra;
varying vec3 vNormal, vColor; varying vec2 vExtra;
void main() {
  mat4 b = carried(); vNormal = mat3(b) * normal; vColor = color.rgb; vExtra = extra.xy;
  gl_Position = seen((b * vec4(breathed(closed(position)), 1.)).xyz);
}`

export const solid = {
  vertex: SOLID_VERTEX,
  fragment: LIGHT + /* glsl */ `
varying vec3 vNormal, vColor; varying vec2 vExtra;
void main() {
  vec3 v = normalize(eyePlace() - vPlace), n = normalize(vNormal);
  if (dot(n, v) < 0.) n = -n;
  vec3 l; vec3 light = eased(flame(vPlace, l), 1.1) * vExtra.y;
  vec3 tone = vColor * vColor, h = normalize(l + v);
  float gloss = 1. - vExtra.x;
  vec3 c = tone * light * max(0., dot(n, l) * .85 + .15) + light * gloss * .25 * pow(max(0., dot(n, h)), 40.) + tone * night(n, vExtra.y);
  gl_FragColor = shown(c);
}`,
}

/** Barbs of the antennae: thin, and brightest when the lamp is behind them. */
export const barbs = {
  vertex: SOLID_VERTEX,
  fragment: LIGHT + /* glsl */ `
varying vec3 vNormal, vColor; varying vec2 vExtra;
void main() {
  vec3 v = normalize(eyePlace() - vPlace), n = normalize(vNormal);
  vec3 l; vec3 light = eased(flame(vPlace, l) * mix(.3, 1., pastHead(vPlace)), 1.1);
  vec3 tone = vColor * vColor * mix(.55, 1.1, vExtra.x);
  float nl = abs(dot(n, l));
  vec3 c = tone * light * (.30 + .60 * nl + .8 * pow(max(0., -dot(v, l)), 4.)) + tone * COLD * .020;
  gl_FragColor = shown(c);
}`,
}

/** A dome of thousands of small lenses: nearly black, but not empty. */
export const eye = {
  vertex: SOLID_VERTEX,
  fragment: LIGHT + /* glsl */ `
varying vec3 vNormal, vColor; varying vec2 vExtra;
void main() {
  vec3 v = normalize(eyePlace() - vPlace), n = normalize(vNormal), r = reflect(-v, n);
  float facing = max(0., dot(n, v)), edge = 1. - facing;
  vec3 l; vec3 light = eased(flame(vPlace, l), 1.1);
  // Dark brown glass, amber where one looks through its edge.
  // With the lamp close by the glass must not fill with its light: it stays a depth, amber only where it ends.
  float beside = smoothstep(1.25, .60, distance(uLamp, uHead));
  vec3 deep = mix(vec3(.013, .005, .0035), vec3(.31, .19, .085) * mix(1., .5, beside), pow(edge, mix(3.0, 9., beside))) * mix(1., .55, beside);
  // The lenses that look straight at the visitor swallow all light: a dark spot that follows whoever looks.
  deep *= mix(.30, 1., smoothstep(.995, .86, facing));
  vec3 c = deep * (light * (.18 + .82 * max(0., dot(n, l))) + night(n, 1.) * 2.);
  // Light that has gone through the glass gathers on the side away from the lamp.
  c += vec3(.17, .080, .030) * light * pow(max(0., -dot(n, normalize(l - v * 1.1))), 3.) * .30 * smoothstep(1., .5, facing) * mix(1., .08, beside);
  float wake = mix(.22, 1., uHood);
  // The lamp in the eye, larger than true: the flame, and round it the lit glass between foot and cap.
  vec3 to = normalize(uLamp - vPlace); float ahead = dot(r, to);
  if (ahead > .1) {
    vec3 miss = uLampTurn * (r / ahead - to); float g = length(miss * vec3(1., .70, 1.));
    float glass = (1. - smoothstep(.150, .185, g)) * (1. - .75 * smoothstep(.150, .165, abs(miss.y)));
    c += WARM * (.35 + .30 * uPower) * smoothstep(0., .25, uPower) * wake * (2.6 * exp(-g * g * 330.) + .34 * glass + .035 * exp(-g * g * 7.));
  }
  // The night over the visitor's shoulder: one soft, cold window.
  vec3 sky = normalize(vec3(-.46, .60, .66)); float off = length(cross(r, sky));
  if (dot(r, sky) > 0.) c += COLD * .24 * (1. - smoothstep(.10, .27, off)) * mix(.12, 1., uHood);
  // The house as a dim ring near the edge.
  c += (COLD * .05 * smoothstep(-.2, .6, r.y) + light * .03) * pow(edge, 4.);
  gl_FragColor = shown(c);
}`,
}

/** Tried and compared, not used (docs/FUR.md): the skin drawn many times, each time a little larger. */
export const shells = {
  vertex: VERTEX_COMMON + BONES + /* glsl */ `
attribute vec4 color, extra;
varying vec3 vNormal, vTone, vRest; varying float vUp; varying vec2 vExtra;
void main() {
  mat4 b = carried(); vUp = (float(gl_InstanceID) + 1.) / 16.; vRest = position; vNormal = mat3(b) * normal; vTone = color.rgb; vExtra = extra.xy;
  vec3 p = breathed(position) + (normal * (1. - .45 * vUp) + vec3(0., -1., .1) * vUp * .75) * vUp * .085 * step(.7, extra.x);
  gl_Position = seen((b * vec4(p, 1.)).xyz);
}`,
  fragment: LIGHT + /* glsl */ `
varying vec3 vNormal, vTone, vRest; varying float vUp; varying vec2 vExtra;
float cell(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
void main() {
  if (vExtra.x < .7) discard;
  vec3 q = vRest * 125.; float h = cell(floor(q)); vec3 f = fract(q) - .5;
  if (h < vUp || length(f) > .75 * (1. - vUp * .7)) discard;
  vec3 v = normalize(eyePlace() - vPlace), n = normalize(vNormal);
  vec3 l; vec3 light = flame(vPlace, l);
  vec3 tone = vec3(.74, .64, .46) * (.6 + .6 * h) * mix(.16, 1., vUp);
  gl_FragColor = shown(tone * light * max(0., dot(n, l) * .72 + .28) * vExtra.y + tone * night(n, vExtra.y));
}`,
}
