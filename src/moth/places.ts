/** Where she goes, in metres in the frame of the house. */
export interface Place { x: number; y: number; z: number }
export interface Stand extends Place { yaw: number }
export type Spot = 'stump' | 'rim'

/** The place between her feet, and which way she faces (0: towards +z). `rim` is the iron stand (art/perch.py). */
export const SPOTS: Readonly<Record<Spot, Stand>> = {
  stump: { x: 0, y: 1.13, z: 0, yaw: 0 },
  rim: { x: -0.47, y: 0.82, z: 1.45, yaw: 0.531 },
}
/** The ring of the stand: middle, radius, thickness. */
export const RING = { x: -0.4358, y: 0.813, z: 1.5082, radius: 0.246, thick: 0.0115 } as const
export const WHEEL: Place = { x: -0.355, y: 1.42, z: 2.06 }
/** The open roof as she sees it from the stand. */
export const ROOF: Place = { x: -0.75, y: 6, z: 0.5 }
/** From the visitor to the moon (length 1). */
export const MOON: Place = { x: -0.1503, y: 0.8518, z: -0.501 }

export const put = (to: Place, x: number, y: number, z: number): Place => { to.x = x; to.y = y; to.z = z; return to }
/** A place given in her own frame (feet at 0, front along z) in the house. */
export function inHouse(at: Stand, x: number, y: number, z: number, to: Place, turn = 0): Place {
  const s = Math.sin(at.yaw + turn)
  const c = Math.cos(at.yaw + turn)
  return put(to, at.x + x * c + z * s, at.y + y, at.z - x * s + z * c)
}
