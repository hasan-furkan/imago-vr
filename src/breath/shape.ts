import { Vector2 } from 'three'

/** What the drawing of the flame needs from `Flame`: put it into the uniforms of its material and FLAME_SHAPE into its vertex shader. */
export const flameShape = { uAlive: { value: 1 }, uLie: { value: 0 }, uFlutter: { value: 0 }, uLieTo: { value: new Vector2(0, -1) } }

/** `flamed(p, h)`: h is 0 at the wick and 1 at the tip. It shrinks to the wick, lies down along `uLieTo` (x and z of the lamp) and throws itself about. */
export const FLAME_SHAPE = /* glsl */ `
uniform float uAlive, uLie, uFlutter; uniform vec2 uLieTo;
vec3 flamed(vec3 p, float h, float wick) {
  float up = (p.y - wick) * uAlive, bend = uLie * 1.25 * h;
  p.xz *= mix(.45, 1., uAlive) * step(.001, uAlive);
  vec2 to = uLieTo * up * sin(bend) * 1.15 + vec2(-uLieTo.y, uLieTo.x) * uFlutter * .009 * h * h;
  return vec3(p.x + to.x, wick + up * cos(bend), p.z + to.y);
}
`
