import { Matrix4, Quaternion, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { FrameWindow, type FrameSummary } from './frameWindow'
import { placeHouse } from './placing'

const SPOT = { x: 0, z: 2.25 }
/** The head's place and direction as the house sees them. */
function seen(head: Vector3, yaw: number): { at: Vector3; forward: Vector3 } {
  const o = placeHouse(head, yaw, SPOT, true)
  const house = new Matrix4().compose(new Vector3(o.x, o.y, o.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), o.yaw), new Vector3(1, 1, 1)).invert()
  return { at: head.clone().applyMatrix4(house), forward: new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).transformDirection(house) }
}

it('puts everybody at the edge of the pool, looking at her, wherever they stand and face', () => {
  for (const yaw of [0, 1.1, -2.6, 3.1]) {
    const { at, forward } = seen(new Vector3(0.7, 1.65, -1.3), yaw)
    expect(at.x).toBeCloseTo(0, 5)
    expect(at.y).toBeCloseTo(1.65, 5)
    expect(at.z).toBeCloseTo(2.25, 5)
    expect(forward.z).toBeCloseTo(-1, 5)
  }
})

it('gives somebody who sits the eyes of somebody who stands, and a tall person not too much', () => {
  expect(seen(new Vector3(0, 1.15, 0), 0).at.y).toBeCloseTo(1.5, 5)
  expect(seen(new Vector3(0, 1.95, 0), 0).at.y).toBeCloseTo(1.72, 5)
})

it('tells every ten seconds how many pictures came late, and does not count a pause', () => {
  const told: FrameSummary[] = []
  const frames = new FrameWindow(s => { told.push(s) })
  for (let i = 0; i < 648; i++) frames.frame(1 / 72)
  frames.frame(40)
  for (let i = 0; i < 40; i++) frames.frame(1 / 36)
  expect(told).toHaveLength(1)
  expect(told[0]).toMatchObject({ pauses: 1, worstMs: 27.8 })
  expect(told[0]?.latePercent).toBeGreaterThan(4)
  expect(told[0]?.latePercent).toBeLessThan(6)
})
