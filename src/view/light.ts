import { Matrix3, Matrix4, Vector2, Vector3, type IUniform, type Texture } from 'three'

/** Everything that all materials share. The objects are the same everywhere, so one change reaches all. */
export const shared = {
  uTime: { value: 0 },
  uLamp: { value: new Vector3(0.3, 1, 1.8) },
  /** From the house into the lamp's own frame. */
  uLampTurn: { value: new Matrix3() },
  uPower: { value: 1 },
  /** 0: the low flame stands behind its collar and soot and lights little above itself. 1: it burns free. */
  uHood: { value: 1 },
  uExposure: { value: 1 },
  /** How much of the lamp's light the iron wheel shows: little, until it is time to find it. */
  uWheel: { value: 1 },
  /** How far the house is on its way to being drawn with less, 0..1 (thrift.ts). */
  uThrift: { value: 0 },
  uShadow: { value: null as Texture | null },
  /** Right and left wings. */
  uOpen: { value: new Vector2(0, 0) },
  uLag: { value: new Vector2(0, 0) },
  uShiver: { value: 0 },
  /** How strongly her wings stir the air, and for how long they have (s). */
  uGust: { value: 0 },
  uGustAge: { value: 0 },
  uBreath: { value: 0 },
  uBones: { value: Array.from({ length: 10 }, () => new Matrix4()) },
  uThorax: { value: new Vector3(0, 1.665, 0) },
  uHead: { value: new Vector3(0, 1.985, 0.085) },
  /** 0..1: how much moonlight comes through the open roof. At 0 every picture is what it was without a roof that opens. */
  uMoon: { value: 0 },
  /** 0..1: how far the leaves of the roof stand open. */
  uRoof: { value: 0 },
  /** Two kinds of cloud and one of dirt; repeats. */
  uSky: { value: null as Texture | null },
} satisfies Record<string, IUniform>

/** The slope of the water: it is never quite still, and what moves the air runs over it in rings. */
const WAVES = /* glsl */ `
uniform float uGust, uGustAge;
vec2 waves(vec2 p) {
  float r = length(p) + .001;
  vec2 w = .0036 * vec2(sin(p.y * 23. + uTime * 1.3) + .6 * sin(p.x * 17. - p.y * 11. - uTime * .9), sin(p.x * 19. - uTime * 1.1) + .6 * sin(p.y * 13. + p.x * 9. + uTime * .7));
  w += p / r * sin(r * 34. - uTime * 6.5) * uGust * .085 * smoothstep(0., .5, uGustAge - r * .7) * (1.1 - .4 * r);
  return w;
}`

/** Drawn as it is, or once more upside down for the water. */
export const VERTEX_COMMON = `
uniform float uTime, uMirror;
varying vec3 vPlace;
${WAVES}
/** The picture in the water: the point goes below the surface, and small waves shift it. */
vec4 seen(vec3 p) {
  vPlace = p;
  if (uMirror > .5) {
    vec3 eye = cameraPosition;
    p.y = max(p.y, 0.); vec3 q = vec3(p.x, -p.y, p.z);
    vec3 s = mix(eye, q, eye.y / (eye.y + p.y));
    q.xz += waves(s.xz) * .85 * min(p.y, 1.6);
    p = q;
  }
  return projectionMatrix * viewMatrix * vec4(p, 1.);
}
`

export const LIGHT = `
precision highp float;
uniform vec3 uLamp, uThorax, uHead;
uniform mat3 uLampTurn;
uniform float uPower, uHood, uExposure, uTime, uMirror, uMoon, uRoof;
uniform vec2 uOpen;
uniform sampler2D uShadow;
varying vec3 vPlace;
#ifdef WATER
${WAVES}
#endif

const vec3 WARM = vec3(1., .665, .435);
const vec3 COLD = vec3(.36, .60, 1.);
/** Where the moon stands behind the dirty glass: behind her, high, a little to the right. */
const vec3 MOON = vec3(.33, .62, -.71);

/** Where the moon stands once the roof is open: seen through the middle of the opening from the edge of the pool. */
const vec3 MOONWAY = vec3(-.15038, .85213, -.50125);
/** Colour of its light. */
const vec3 SILVER = vec3(.50, .74, 1.);
/** The opening: a level ring, its radius and height (as in the Blender scene the house was rendered from). */
const float RING = 2.9343, HIGH = 6.3069;

/** How much moon and how much lamp the place in question gets: for shown() below. */
float moonSeen = 0., lampSeen = 0.;

vec3 eyePlace() { return uMirror > .5 ? vec3(cameraPosition.x, -cameraPosition.y, cameraPosition.z) : cameraPosition; }
float soft(float a, float b, float x) { return smoothstep(a, b, x); }

/** What the lamp's own body does to its light: foot and cap cut it off, four wires draw stripes. */
float cage(vec3 d) {
  vec3 l = uLampTurn * d;
  float slope = l.y / max(length(l.xz), .001);
  float open = (.10 + .90 * smoothstep(-1.35, -.50, slope)) * (1. - .96 * smoothstep(mix(-.30, 1.4, uHood), mix(.10, 2.2, uHood), slope));
  float a = abs(fract(atan(l.z, l.x) * .63662 + .318) - .5);
  return open * (1. - .30 * (1. - smoothstep(.012, .055, a)));
}
/** How much of the lamp is seen past a round thing. */
float past(vec3 p, vec3 c, vec3 r) {
  vec3 o = (p - c) / r, d = (uLamp - p) / r;
  float t = clamp(-dot(o, d) / dot(d, d), 0., 1.);
  return smoothstep(.72, 1.18, length(o + d * t));
}
float pastBody(vec3 p) { return past(p, uThorax, vec3(.23, .33, .21)); }
/** On the wings: her shadow beside her, on the side away from the lamp. Wider than true, as her fur has no firm edge. */
float beside(vec3 p) {
  vec3 c = uThorax - vec3(clamp((uLamp.x - uThorax.x) * .75, -.27, .27), .02, .06);
  vec3 r = vec3(.25, .37, .22), o = (p - c) / r, d = (uLamp - p) / r;
  return smoothstep(.45, 1.65, length(o + d * clamp(-dot(o, d) / dot(d, d), 0., 1.)));
}
float pastHead(vec3 p) { return past(p, uHead, vec3(.155, .145, .15)); }
/** Her shadow on the house: the line from the lamp crosses the plane that she stands in. */
float pastHer(vec3 p) {
  // Her shadow goes with her; on the stump it is what it was.
  float plane = uThorax.z * smoothstep(.15, .5, uThorax.z) - .02;
  float along = (uLamp.z - plane) / (uLamp.z - p.z);
  if (p.z > plane - .13 || along <= 0. || along >= 1.) return 1.;
  vec2 c = mix(uLamp, p, along).xy - vec2(uThorax.x, uThorax.y - 1.665) * smoothstep(.12, .5, plane);
  vec2 uv = vec2((c.x + 2.) / 4., c.y / 2.9);
  if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) return 1.;
  vec4 s = texture2D(uShadow, vec2(uv.x, 1. - uv.y));
  float o = clamp((uOpen.x + uOpen.y) * .5, 0., 1.) * 3.;
  float k = o < 1. ? mix(s.r, s.g, o) : o < 2. ? mix(s.g, s.b, o - 1.) : mix(s.b, s.a, o - 2.);
  return 1. - k * .93 * smoothstep(.02, .5, uLamp.z - plane);
}
/** Light of the flame at a place, without the angle to the surface. */
vec3 flame(vec3 p, out vec3 toLamp) {
  vec3 d = uLamp - p; float l2 = dot(d, d);
  toLamp = d / sqrt(l2);
  lampSeen = uPower * mix(.42, 1., uHood) * cage(-toLamp) / (l2 + .035);
  return WARM * lampSeen;
}
/** Half of the opening that the hinged leaves leave free: it grows from the middle. */
float gate() { return RING * min(1., 1. - cos(1.95 * uRoof)); }
/** Follows the moonlight from a place up to the height of the ring. */
vec2 upTo(vec3 p) { return p.xz + MOONWAY.xz / MOONWAY.y * (HIGH - p.y); }
/** 1 where the moon shines in through the opening, soft at its edge; a little comes through the old glass everywhere. */
float moonbeam(vec3 p) { float g = gate(); return mix(.14, 1., 1. - smoothstep(g - .42, g + .26, length(upTo(p)))); }
/** Light of the moon and of the open sky on a surface at p that faces n. 0 while the roof is closed. */
vec3 moonlight(vec3 p, vec3 n) {
  if (uMoon <= 0.) return vec3(0.);
  float from = length(p - vec3(0., HIGH, 0.));
  float sky = (.5 + .5 * n.y) * 5. / (from * from + 4.), beam = moonbeam(p);
  moonSeen = uMoon * (.45 * beam + .10);
  return SILVER * uMoon * (.85 * max(0., dot(n, MOONWAY)) * beam + .27 * sky);
}
/** The dim light of the night. It carries the moonlight, so every material that knows the night knows the moon. */
vec3 night(vec3 n, float open) {
  vec3 c = COLD * (.0035 + .0075 * max(0., n.y * .5 + .5) + .034 * pow(max(0., dot(n, MOON)), 1.5)) * open;
  if (uMoon > 0.) c += moonlight(vPlace, n) * open;
  return c;
}
/** Damp air in the moonlight between the eye and p: the way through the slanting column of light, worked out exactly. */
vec3 haze(vec3 eye, vec3 p) {
  if (uMoon <= 0.) return vec3(0.);
  vec3 way = p - eye; if (p.y > HIGH) way *= (HIGH - eye.y) / way.y;
  vec2 a = upTo(eye), d = upTo(eye + way) - a; float g = gate();
  float A = dot(d, d) + 1e-5, B = dot(a, d), D = B * B - A * (dot(a, a) - g * g);
  if (D <= 0.) return vec3(0.);
  float s = sqrt(D), len = length(way), inside = (clamp((s - B) / A, 0., 1.) - clamp((-s - B) / A, 0., 1.)) * len;
  float to = max(0., dot(way, MOONWAY) / len);
  return SILVER * uMoon * .0034 * inside * inside / (inside + 1.2) * (.7 + 2.2 * to * to * to * to);
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec4 shown(vec3 c) {
  if (uMirror > .5) {
    // Only what the water throws back, less where one looks straight down.
    vec3 v = normalize(vPlace - eyePlace());
    c *= mix(.10, .62, pow(1. - clamp(abs(v.y), 0., 1.), 2.2)) * vec3(.80, .92, .95);
  }
  if (moonSeen > 0.) {
    // By moonlight alone the eye sees hardly any colour: blue grey of the same brightness. Where the lamp shines, colours stay.
    float share = smoothstep(.30, .90, moonSeen / (moonSeen + lampSeen));
    c = mix(c, dot(c, vec3(.2126, .7152, .0722)) * vec3(.58, 1.05, 1.75), .64 * share);
  }
  c *= uExposure;
  c = max(c, 0.); c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14);
  c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
  // Half a step of noise, so that slow gradients in the dark do not break into bands.
  float n = hash(gl_FragCoord.xy + fract(uTime) * 61.) + hash(gl_FragCoord.yx * 1.7 + 11.) - 1.;
  return vec4(c + n / 255., 1.);
}
`

/** What stands above the open roof: a moon with thin cloud before it. Endlessly far, so both eyes see it at the same place. */
export const SKY = /* glsl */ `
uniform sampler2D uSky;
vec3 sky(vec3 v) {
  vec2 q = v.xz / max(v.y, .25); float t = uTime * .0032;
  vec4 a = texture2D(uSky, q * .13 + vec2(t, t * .35)), b = texture2D(uSky, q * .31 + vec2(t * 1.8, -t * .5) + a.r * .05);
  float cloud = smoothstep(.34, .74, a.r * .62 + b.g * .38), thin = smoothstep(.30, .70, b.r);
  float off = length(v - MOONWAY);
  vec3 c = vec3(.0115, .0215, .0350) * (.8 + .5 * thin);
  c += vec3(.030, .050, .068) * cloud;
  // The nearer to the moon, the more of its light hangs in the cloud.
  c += vec3(.55, .74, .92) * (.075 * exp(-off * 3.6) + .26 * exp(-off * 15.)) * (.35 + .95 * cloud);
  float disc = 1. - smoothstep(.0530, .0552, off);
  if (off < .07) {
    vec2 f = vec2(v.x - MOONWAY.x, (v.z - MOONWAY.z) / MOONWAY.y) / .0545;
    float seas = smoothstep(.40, .62, texture2D(uSky, f * .105 + vec2(.31, .64)).r), fine = texture2D(uSky, f * .32 + .2).g;
    vec3 face = vec3(1., .97, .90) * (1.45 - .62 * seas + .35 * (fine - .5)) * (1. - .22 * dot(f, f));
    c = mix(c, face * (1. - .50 * cloud), disc);
  }
  return c;
}
/** Where a line of sight goes through the level of the ring, measured from its middle. */
vec2 through(vec3 eye, vec3 v) { return eye.xz + v.xz / max(v.y, .001) * (HIGH - eye.y); }
`

/** Bends the normal by a slope from a picture; the directions come from how the picture lies on the surface. */
export const BUMP = /* glsl */ `
vec3 bump(vec3 n, vec2 uv, vec2 slope, float strength) {
  vec3 px = dFdx(vPlace), py = dFdy(vPlace); vec2 tx = dFdx(uv), ty = dFdy(uv);
  vec3 a = cross(py, n), b = cross(n, px), t = a * tx.x + b * ty.x, u = a * tx.y + b * ty.y;
  float k = inversesqrt(max(max(dot(t, t), dot(u, u)), 1e-14));
  return normalize(n + (t * slope.x + u * slope.y) * k * strength);
}
`
