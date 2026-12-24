import { Matrix4, Vector3 } from 'three'
import { BONES, type Bone } from './handBones'
import { FOREARM_LENGTH, type HandField } from './handField'
import { at } from './joints'

export interface HandSurface {
  positions: Float32Array
  normals: Float32Array
  bones: Uint16Array
  weights: Float32Array
  /** 1 on the hand, falling to 0 along the forearm, of which nothing was recorded. */
  presence: Float32Array
  /** 1 on fingernails. */
  nail: Float32Array
  indices: Uint32Array
}

type Lists = Record<keyof HandSurface, number[]>

const smoothstep = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/**
 * Wraps a smooth skin around a hand field (naive surface nets). Written as a generator so that it can
 * be done in small steps between frames: it takes tens of milliseconds and no frame may be missed.
 */
export function* growSurface(field: HandField, cell: number): Generator<undefined, HandSurface> {
  const pad = cell * 3
  const origin = field.min.clone().subScalar(pad)
  const size = field.max.clone().addScalar(pad).sub(origin)
  const nx = Math.ceil(size.x / cell) + 1
  const ny = Math.ceil(size.y / cell) + 1
  // Fingers run along z, where the skin is almost straight: longer cells save a third of the triangles.
  const deep = cell * 1.5
  const nz = Math.ceil(size.z / deep) + 1
  const values = new Float32Array(nx * ny * nz)
  const index = (i: number, j: number, k: number): number => i + nx * (j + ny * k)
  const block = 5
  for (let k0 = 0; k0 < nz; k0 += block) {
    for (let j0 = 0; j0 < ny; j0 += block) {
      for (let i0 = 0; i0 < nx; i0 += block) {
        const middle = field.distance(origin.x + (i0 + 2) * cell, origin.y + (j0 + 2) * cell, origin.z + (k0 + 2) * deep)
        const far = Math.abs(middle) > cell * 6.5 + 0.004
        for (let k = k0; k < Math.min(nz, k0 + block); k++) {
          for (let j = j0; j < Math.min(ny, j0 + block); j++) {
            for (let i = i0; i < Math.min(nx, i0 + block); i++) {
              values[index(i, j, k)] = far ? middle : field.distance(origin.x + i * cell, origin.y + j * cell, origin.z + k * deep)
            }
          }
        }
      }
      yield
    }
  }

  const out: Lists = { positions: [], normals: [], bones: [], weights: [], presence: [], nail: [], indices: [] }
  // One vertex in every cell that the skin passes through.
  const vertexOf = new Int32Array(nx * ny * nz).fill(-1)
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const value = (corner: number): number => at(values, index(i + (corner & 1), j + ((corner >> 1) & 1), k + (corner >> 2)))
        let mask = 0
        for (let corner = 0; corner < 8; corner++) if (value(corner) < 0) mask |= 1 << corner
        if (mask === 0 || mask === 255) continue
        let x = 0
        let y = 0
        let z = 0
        let crossings = 0
        for (let corner = 0; corner < 8; corner++) {
          for (const bit of [1, 2, 4]) {
            const other = corner | bit
            if (other === corner || ((mask >> corner) & 1) === ((mask >> other) & 1)) continue
            const t = value(corner) / (value(corner) - value(other))
            x += (corner & 1) + (bit === 1 ? t : 0)
            y += ((corner >> 1) & 1) + (bit === 2 ? t : 0)
            z += (corner >> 2) + (bit === 4 ? t : 0)
            crossings++
          }
        }
        vertexOf[index(i, j, k)] = out.positions.length / 3
        out.positions.push(origin.x + (i + x / crossings) * cell, origin.y + (j + y / crossings) * cell, origin.z + (k + z / crossings) * deep)
      }
    }
    if (k % 4 === 3) yield
  }

  const quad = (p: number, q: number, r: number, s: number, flip: boolean): void => {
    if (flip) out.indices.push(p, r, q, p, s, r)
    else out.indices.push(p, q, r, p, r, s)
  }
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const inside = at(values, index(i, j, k)) < 0
        const v = (di: number, dj: number, dk: number): number => at(vertexOf, index(i - di, j - dj, k - dk))
        if (inside !== at(values, index(i + 1, j, k)) < 0) quad(v(0, 1, 1), v(0, 0, 1), v(0, 0, 0), v(0, 1, 0), !inside)
        if (inside !== at(values, index(i, j + 1, k)) < 0) quad(v(1, 0, 1), v(1, 0, 0), v(0, 0, 0), v(0, 0, 1), !inside)
        if (inside !== at(values, index(i, j, k + 1)) < 0) quad(v(1, 1, 0), v(0, 1, 0), v(0, 0, 0), v(1, 0, 0), !inside)
      }
    }
    if (k % 4 === 3) yield
  }

  const normal = new Vector3()
  const e = cell * 0.5
  const count = out.positions.length / 3
  for (let n = 0; n < count; n++) {
    const x = at(out.positions, n * 3)
    const y = at(out.positions, n * 3 + 1)
    const z = at(out.positions, n * 3 + 2)
    normal.set(
      field.distance(x + e, y, z) - field.distance(x - e, y, z),
      field.distance(x, y + e, z) - field.distance(x, y - e, z),
      field.distance(x, y, z + e) - field.distance(x, y, z - e),
    ).normalize()
    out.normals.push(normal.x, normal.y, normal.z)
    const weights = field.weights(x, y, z)
    for (let s = 0; s < 4; s++) {
      out.bones.push(weights[s]?.[0] ?? 0)
      out.weights.push(weights[s]?.[1] ?? 0)
    }
    out.presence.push(1 - smoothstep(0.09, FOREARM_LENGTH - 0.005, z))
    out.nail.push(0)
    if (n % 60 === 59) yield
  }
  addNails(field, out)
  return {
    positions: new Float32Array(out.positions), normals: new Float32Array(out.normals), bones: new Uint16Array(out.bones),
    weights: new Float32Array(out.weights), presence: new Float32Array(out.presence), nail: new Float32Array(out.nail),
    indices: new Uint32Array(out.indices),
  }
}

/** Thin curved plates on the last phalanges: from below they tell the back of a hand from its palm. */
function addNails(field: HandField, out: Lists): void {
  const across = 8
  const along = 7
  const point = new Vector3()
  const normal = new Vector3()
  const place = new Matrix4()
  for (const finger of field.fingers) {
    const last = finger[finger.length - 1] as { bone: number }
    const tip = (BONES[last.bone] as Bone).next
    const r = at(field.radii, tip)
    place.copy(field.rest.frames[last.bone] as Matrix4).setPosition(field.rest.positions[tip] as Vector3)
    const start = out.positions.length / 3
    for (let i = 0; i <= along; i++) {
      for (let j = 0; j <= across; j++) {
        // A rounded rectangle wrapped around the upper side of the finger, its border sunk into the skin.
        const u = (j / across) * 2 - 1
        const v = (i / along) * 2 - 1
        const angle = u * Math.sqrt(1 - 0.28 * v * v) * 0.82
        const lift = r * (1.045 - 0.075 * Math.max(Math.abs(u), Math.abs(v)) ** 6)
        const z = r * 0.28 - v * Math.sqrt(1 - 0.28 * u * u) * r * 0.95
        const beyond = Math.max(0, -z)
        point.set(Math.sin(angle) * lift, Math.cos(angle) * lift - (beyond * beyond) / (2.6 * r), z).applyMatrix4(place)
        normal.set(Math.sin(angle), Math.cos(angle), -beyond / (1.5 * r)).normalize().transformDirection(place)
        out.positions.push(point.x, point.y, point.z)
        out.normals.push(normal.x, normal.y, normal.z)
        out.bones.push(last.bone, 0, 0, 0)
        out.weights.push(1, 0, 0, 0)
        out.presence.push(1)
        out.nail.push(1)
      }
    }
    for (let i = 0; i < along; i++) {
      for (let j = 0; j < across; j++) {
        const p = start + i * (across + 1) + j
        out.indices.push(p, p + 1, p + across + 2, p, p + across + 2, p + across + 1)
      }
    }
  }
}
