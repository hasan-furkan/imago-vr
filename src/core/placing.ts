/** The heights in the house were made for eyes between these. Whoever sits is lifted, by lowering the house. */
export const EYES = { least: 1.5, most: 1.72 } as const

export interface Offset { x: number; y: number; z: number; yaw: number }

/**
 * Where the house's own origin lies in the headset's space, so that the visitor stands at `spot` and looks at her
 * (along -z), whatever way they face in their room. `yaw` is the head's turn about the vertical.
 */
export function placeHouse(head: { x: number; y: number; z: number }, yaw: number, spot: { x: number; z: number }, floor: boolean): Offset {
  const eyes = floor ? Math.min(EYES.most, Math.max(EYES.least, head.y)) : 1.6
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return { x: head.x - (spot.x * c + spot.z * s), y: head.y - eyes, z: head.z - (-spot.x * s + spot.z * c), yaw }
}
