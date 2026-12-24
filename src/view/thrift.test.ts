import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { madeOfLocks, sortLocks } from './thrift'

/** The numbers of a mesh, as pack.ts reads them. */
function index(file: string, mesh: string): Uint16Array | Uint32Array {
  const all = readFileSync(file)
  const size = all.readUInt32LE(0)
  const { index: { kind, at, count } } = (JSON.parse(all.subarray(4, 4 + size).toString()) as Record<string, { index: { kind: 'u16' | 'u32'; at: number; count: number } }>)[mesh] as never as { index: { kind: 'u16' | 'u32'; at: number; count: number } }
  const data = all.buffer.slice(all.byteOffset + 4 + size, all.byteOffset + all.length)
  return new (kind === 'u16' ? Uint16Array : Uint32Array)(data as ArrayBuffer, at, count)
}

it.each([['moth', 'fur'], ['moth', 'wingFur'], ['moth', 'furLow'], ['moth', 'perchMoss'], ['room', 'moss']])('%s %s is made of whole locks, and no lock is lost by sorting', (file, mesh) => {
  const list = index(`public/${file}.bin`, mesh)
  expect(madeOfLocks(list)).toBe(true)
  const before = Array.from(list).sort((a, b) => a - b)
  const kept = sortLocks(list, 0.5)
  expect(madeOfLocks(list)).toBe(true)
  expect(kept / (list.length / 9)).toBeCloseTo(0.5, 2)
  expect(Array.from(list).sort((a, b) => a - b)).toEqual(before)
})
