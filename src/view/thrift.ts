import { BufferAttribute, type BufferGeometry, type Mesh } from 'three'
import { smoothstep } from '../core/noise'
import { level } from '../level'
import { shared } from './light'

/** A lock of hair: five points, three triangles, one after the other (art/moth.py, art/room.py). */
const POINTS = 5
const CORNERS = 9
/** So long the change takes (s): the locks go one by one, and those that stay grow a little thicker. */
const LASTS = 6

/** Puts the locks that go first at the end of the list. Within both parts the order stays: the foremost first. Returns how many stay. */
export function sortLocks(index: Uint16Array | Uint32Array, share: number): number {
  const count = index.length / CORNERS
  const own = index.slice()
  // The golden section spreads the gaps evenly.
  const stays = (i: number): boolean => i * 0.618034 % 1 < share
  let to = 0
  let kept = 0
  for (const want of [true, false]) {
    for (let i = 0; i < count; i++) if (stays(i) === want) { index.set(own.subarray(i * CORNERS, (i + 1) * CORNERS), to); to += CORNERS }
    if (want) kept = to / CORNERS
  }
  return kept
}

export function madeOfLocks(index: ArrayLike<number>): boolean {
  if (index.length % CORNERS) return false
  for (let i = 0; i < index.length; i += CORNERS) {
    let [least, most] = [Infinity, 0]
    for (let k = 0; k < CORNERS; k++) { least = Math.min(least, index[i + k] as number); most = Math.max(most, index[i + k] as number) }
    if (most - least >= POINTS) return false
  }
  return true
}

const sorted = new WeakMap<BufferGeometry, number>()

/**
 * Draws less, without a second model: for a headset that does not reach 72 pictures. 0 is everything, 1 the least.
 * It goes one way only, slowly, so that nobody sees it happen.
 */
export class Thrift {
  wanted = level === 'low'
  now = level === 'low' ? 1 : 0
  private readonly furs: { mesh: Mesh; kept: number; all: number; least: number }[] = []

  /** `share` of the locks stay; with `least` 0 none is left in the end. */
  thins(mesh: Mesh, share: number, least = 1): void {
    const index = mesh.geometry.getIndex() as BufferAttribute
    const array = index.array as Uint16Array | Uint32Array
    let kept = sorted.get(mesh.geometry)
    if (kept === undefined) {
      kept = sortLocks(array, share)
      sorted.set(mesh.geometry, kept)
    }
    this.furs.push({ mesh, kept, all: array.length / CORNERS, least })
    // The range belongs to the geometry, which several houses share: it is set again for every picture (update).
  }

  update(dt: number): void {
    if (this.wanted) this.now = Math.min(1, this.now + dt / LASTS)
    shared.uThrift.value = smoothstep(0, 1, this.now)
    for (const { mesh, kept, all, least } of this.furs) {
      const part = all + (kept * least - all) * this.now
      mesh.geometry.setDrawRange(0, Math.round(part) * CORNERS)
    }
  }
}
