/** 0 nothing, 1 the dust of her wings lies on the hands. One value for all materials that take it in. */
export const dust = { uDust: { value: 0 } }

/**
 * The dust as a piece for the materials of hand and sleeve: put it behind LIGHT, give the material `uniforms: dust`, and add
 * `dusted(...)` to the colour before `shown`.
 *   at: a place that is fixed on the skin (m), so that the dust stays where it lies when the hand moves
 *   n, v: normal and direction to the eye; much: how much of it stays here (nails and cloth hold less)
 * It is made of scales that lie almost flat: each has its own small tilt, so a hand that turns brightens in slow patches.
 * It is no glitter: no grain is ever much brighter than those around it, and grains finer than a pixel are not drawn.
 */
export const DUST = /* glsl */ `
uniform float uDust;
float dHash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float dNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1., 0., 0.)), f.x), mix(dHash(i + vec3(0., 1., 0.)), dHash(i + vec3(1., 1., 0.)), f.x), f.y),
    mix(mix(dHash(i + vec3(0., 0., 1.)), dHash(i + vec3(1., 0., 1.)), f.x), mix(dHash(i + vec3(0., 1., 1.)), dHash(i + 1.), f.x), f.y), f.z);
}
vec3 dusted(vec3 at, vec3 n, vec3 v, float much) {
  if (uDust <= .001) return vec3(0.);
  // Where it was wiped off and where it gathered.
  float patches = dNoise(at * 55.) * .6 + dNoise(at * 140. + 7.) * .4;
  // Fine lines of the skin hold it.
  float lines = 1. - abs(dNoise(at * vec3(620., 620., 240.) + 3.) * 2. - 1.); lines *= lines * lines * lines;
  float pixel = length(fwidth(at));
  float fine = 1. - smoothstep(.0005, .0013, pixel);
  float grain = mix(.36, smoothstep(.30, .85, dNoise(at * 1900.)), fine);
  // It comes from the thin places inwards: at first only where it is thick.
  float lies = (smoothstep(1.05 - uDust * .78, 1.35 - uDust * .55, patches + .22 * lines + .08) * .62 + .38 * smoothstep(0., .8, uDust)) * much;
  // The scales are tilted in patches; moonlight and the eye find them one after the other.
  vec3 tilt = vec3(dNoise(at * 820. + 11.), dNoise(at * 820. + 23.), dNoise(at * 820. + 41.)) - .5;
  vec3 s = normalize(n + tilt * 1.1* mix(.35, .62, fine));
  float turned = pow(max(0., dot(s, normalize(v + vec3(-.15, .85, -.5)))), 9.);
  float edge = 1. - max(0., dot(n, v));
  float glow = .060 + .10 * lines * fine + 1.05 * turned + .22 * edge * edge * edge;
  vec3 tint = mix(vec3(.42, .66, 1.), vec3(.74, .90, .96), turned);
  return tint * glow * (.45 + 1.60 * grain) * lies * .17 * uDust;
}
`
