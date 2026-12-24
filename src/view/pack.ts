import { BufferAttribute, BufferGeometry, HalfFloatType, Data3DTexture, LinearFilter, RGBAFormat } from 'three'

/** Reads what art/shape.py wrote: a line of JSON, then the numbers. */
type Kind = 'f32' | 'f16' | 'i8' | 'u8' | 'u16' | 'u32' | 'i16'
interface Slice { kind: Kind; at: number }
interface MeshHead { count: number; attributes: Record<string, Slice & { size: number }>; index: Slice & { count: number } }
interface BlockHead extends Slice { shape: number[] }
const ARRAYS = { f32: Float32Array, f16: Uint16Array, i8: Int8Array, u8: Uint8Array, u16: Uint16Array, u32: Uint32Array, i16: Int16Array } as const
/** Whole numbers, not parts of one. */
const PLAIN = ['bone']

export class Pack {
  private constructor(private readonly head: Record<string, MeshHead | BlockHead>, private readonly data: ArrayBuffer) {}

  static async load(url: string): Promise<Pack> {
    const answer = await fetch(url)
    if (!answer.ok) throw new Error(`${url}: ${answer.status}`)
    const all = await answer.arrayBuffer()
    const size = new Uint32Array(all, 0, 1)[0] as number
    return new Pack(JSON.parse(new TextDecoder().decode(new Uint8Array(all, 4, size))) as Record<string, MeshHead | BlockHead>, all.slice(4 + size))
  }

  private readonly made = new Map<string, BufferGeometry | Data3DTexture>()
  /** Made once: a second house shares it, so nothing goes to the graphics card again when a visit begins. */
  private once<T extends BufferGeometry | Data3DTexture>(name: string, make: () => T): T {
    const made = (this.made.get(name) as T | undefined) ?? make()
    this.made.set(name, made)
    return made
  }

  mesh(name: string): BufferGeometry { return this.once(name, () => this.build(name)) }
  private build(name: string): BufferGeometry {
    const head = this.head[name]
    if (!head || !('attributes' in head)) throw new Error(`no mesh ${name}`)
    const geometry = new BufferGeometry()
    for (const [key, { kind, at, size }] of Object.entries(head.attributes)) {
      const array = new ARRAYS[kind](this.data, at, head.count * size)
      const attribute = new BufferAttribute(array, size, kind !== 'f32' && kind !== 'f16' && !PLAIN.includes(key))
      if (kind === 'f16') (attribute as unknown as { isFloat16BufferAttribute: boolean }).isFloat16BufferAttribute = true
      geometry.setAttribute(key, attribute)
    }
    geometry.setIndex(new BufferAttribute(new ARRAYS[head.index.kind](this.data, head.index.at, head.index.count), 1))
    return geometry
  }

  block(name: string): { data: Uint8Array | Uint16Array; shape: number[] } {
    const head = this.head[name]
    if (!head || !('shape' in head)) throw new Error(`no block ${name}`)
    const length = head.shape.reduce((a, b) => a * b, 1)
    return { data: new ARRAYS[head.kind](this.data, head.at, length) as Uint8Array | Uint16Array, shape: head.shape }
  }

  /** A table of half floats that the graphics card reads between its entries, too. */
  table(name: string): Data3DTexture { return this.once(name, () => this.fill(name)) }
  private fill(name: string): Data3DTexture {
    const { data, shape: [d = 1, h = 1, w = 1] } = this.block(name)
    const texture = new Data3DTexture(data as Uint16Array<ArrayBuffer>, w, h, d)
    texture.type = HalfFloatType
    texture.format = RGBAFormat
    texture.minFilter = texture.magFilter = LinearFilter
    texture.needsUpdate = true
    return texture
  }
}
