import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Matrix4, TubeGeometry, Vector3 } from 'three'

export const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z)
export const tube = (points: readonly Vector3[], radius: number, along: number, around: number, closed = false): BufferGeometry =>
  new TubeGeometry(new CatmullRomCurve3([...points], closed), along, radius, around, closed)

/** Joins small pieces into one mesh, so that they cost one draw call. Every piece has the same numbers for each of its points. */
export class Joiner {
  private readonly position: number[] = []
  private readonly normal: number[] = []
  private readonly index: number[] = []
  private readonly more: Record<string, { size: number; values: number[] }> = {}
  private readonly p = new Vector3()

  add(piece: BufferGeometry, values: Record<string, readonly number[]>, place?: Matrix4): void {
    if (place) piece.applyMatrix4(place)
    const { position, normal } = piece.attributes
    if (!position) return
    if (!normal) piece.computeVertexNormals()
    const from = this.position.length / 3
    const n = piece.attributes.normal as BufferAttribute
    for (let i = 0; i < position.count; i++) {
      this.position.push(...this.p.fromBufferAttribute(position as BufferAttribute, i).toArray())
      this.normal.push(...this.p.fromBufferAttribute(n, i).toArray())
      for (const [name, value] of Object.entries(values)) (this.more[name] ??= { size: value.length, values: [] }).values.push(...value)
    }
    const { index } = piece
    for (let i = 0; i < (index?.count ?? position.count); i++) this.index.push(from + (index ? index.getX(i) : i))
    piece.dispose()
  }

  /** One point with its own numbers; returns its place in the list. */
  point(position: Vector3, normal: Vector3, values: Record<string, readonly number[]>): number {
    this.position.push(position.x, position.y, position.z)
    this.normal.push(normal.x, normal.y, normal.z)
    for (const [name, value] of Object.entries(values)) (this.more[name] ??= { size: value.length, values: [] }).values.push(...value)
    return this.position.length / 3 - 1
  }
  face(a: number, b: number, c: number): void { this.index.push(a, b, c) }

  build(): BufferGeometry {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3))
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3))
    for (const [name, { size, values }] of Object.entries(this.more)) geometry.setAttribute(name, new BufferAttribute(new Float32Array(values), size))
    geometry.setIndex(this.index)
    return geometry
  }
}

/** Repeatable chance: the same leaves fall in every visit. */
export function dice(seed: number): (from?: number, to?: number) => number {
  let n = seed
  return (from = 0, to = 1) => {
    n = n * 16807 % 2147483647
    return from + (to - from) * n / 2147483647
  }
}
