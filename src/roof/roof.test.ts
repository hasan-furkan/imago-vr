import { describe, expect, it } from 'vitest'
import { emptyHand, type Hand } from '../core/grab'
import { AXES, Roof, WHEEL, atWheel } from './roof'

const DT = 1 / 72
/** Puts the hollow of the hand on the circle at angle `a`, `out` metres outside the rim and `off` metres in front of it. */
function put(hand: Hand, a: number, tight = 1, out = 0, off = 0): Hand {
  const r = WHEEL.radius + out
  const { right, above, normal } = AXES
  for (const k of ['x', 'y', 'z'] as const) hand.palm[k] = hand[k] = WHEEL[k] + (right[k] * Math.cos(a) + above[k] * Math.sin(a)) * r + normal[k] * off
  hand.seen = true
  hand.tight = tight
  return hand
}
/** Turns with the right hand from `from` by `by` radians in `seconds`. */
function turn(roof: Roof, hand: Hand, from: number, by: number, seconds: number, each?: (t: number) => void, out = 0, off = 0): void {
  const n = Math.round(seconds / DT)
  for (let i = 1; i <= n; i++) {
    put(hand, from + by * i / n, 1, out, off)
    each?.(i / n)
    roof.update(DT, [null, hand])
  }
}
const wait = (roof: Roof, seconds: number, hands: readonly (Hand | null)[] = [null, null]): void => { for (let t = 0; t < seconds; t += DT) roof.update(DT, hands) }
const taken = (out = 0, off = 0): [Roof, Hand] => {
  const roof = new Roof()
  const hand = put(emptyHand(), 0, 0, out, off)
  roof.update(DT, [null, hand])
  put(hand, 0, 1, out, off)
  roof.update(DT, [null, hand])
  return [roof, hand]
}

describe('the wheel and the roof', () => {
  it('does nothing at all when nobody does anything', () => {
    const roof = new Roof()
    wait(roof, 60)
    expect([roof.turned, roof.open, roof.moon, roof.creak, roof.leaves]).toEqual([0, 0, 0, 0, 0])
  })

  it.each([1, -1])('opens in direction %i in about one and a half turns', way => {
    const [roof, hand] = taken()
    turn(roof, hand, 0, way * 3.25 * Math.PI, 8)
    wait(roof, 4, [null, hand])
    expect(roof.open).toBe(1)
    expect(roof.moon).toBe(1)
  })

  it('takes a fist that arrives closed beside the rim, and one in front of the spokes', () => {
    for (const [out, off] of [[0.09, 0.05], [-0.08, 0.1], [0, -0.1]] as const) {
      const roof = new Roof()
      const hand = put(emptyHand(), 1, 1, out, off)
      wait(roof, 0.2, [null, hand])
      expect(roof.holds(1)).toBe(true)
    }
    const roof = new Roof()
    wait(roof, 1, [null, put(emptyHand(), 1, 1, 0.2)])
    expect(roof.held).toBe(false)
  })

  it('an open hand that passes does not take it', () => {
    const roof = new Roof()
    turn(roof, put(emptyHand(), 0, 0.2), 0, 0, 0.1, undefined, 0.5)
    const hand = emptyHand()
    for (let i = 0; i < 100; i++) roof.update(DT, [null, put(hand, i / 20, 0.2)])
    expect(roof.open).toBe(0)
  })

  it('stops half way, stays there, and goes on from there', () => {
    const [roof, hand] = taken()
    turn(roof, hand, 0, 1.5 * Math.PI, 4)
    put(hand, 1.5 * Math.PI, 0)
    wait(roof, 4, [null, hand])
    const half = roof.open
    expect(half).toBeGreaterThan(0.38)
    expect(half).toBeLessThan(0.6)
    wait(roof, 20)
    expect(roof.open).toBeCloseTo(half, 5)
    expect(roof.creak).toBe(0)
    put(hand, 0, 0)
    roof.update(DT, [null, hand])
    turn(roof, hand, 0, 2 * Math.PI, 5)
    wait(roof, 4, [null, hand])
    expect(roof.open).toBe(1)
  })

  it('never closes by more than a hand\'s breadth and never jumps, also with short strokes back and forth', () => {
    const [roof, hand] = taken()
    let before = 0
    let most = 0
    let whole = false
    for (let stroke = 0; stroke < 14; stroke++) {
      turn(roof, hand, stroke % 2 ? 1.2 : 0, stroke % 2 ? -1.2 : 1.2, 0.8, () => {
        whole ||= roof.open === 1
        expect(roof.open).toBeGreaterThanOrEqual(whole ? 0.92 : before)
        most = Math.max(most, roof.open - before)
        before = roof.open
      })
    }
    wait(roof, 3, [null, hand])
    expect(roof.open).toBeGreaterThan(0.9)
    expect(most).toBeLessThan(0.004)
  })

  it('a trembling fist does not open it', () => {
    const [roof, hand] = taken()
    for (let i = 0; i < 720; i++) roof.update(DT, [null, put(hand, Math.sin(i) * 0.1)])
    expect(roof.open).toBeLessThan(0.05)
  })

  it('goes on over a hand that is lost for less than half a second, and lets go after that', () => {
    const [roof, hand] = taken()
    turn(roof, hand, 0, 4, 2.6, t => { hand.seen = t < 0.4 || t > 0.55 })
    expect(roof.holds(1)).toBe(true)
    wait(roof, 1, [null, hand])
    expect(Math.abs(roof.turned)).toBeGreaterThan(3.3)
    hand.seen = false
    wait(roof, 0.4, [null, hand])
    expect(roof.holds(1)).toBe(true)
    wait(roof, 0.2, [null, hand])
    expect(roof.holds(1)).toBe(false)
  })

  it('both hands turn it together, and one may let go', () => {
    const roof = new Roof()
    const [left, right] = [put(emptyHand(), Math.PI, 0), put(emptyHand(), 0, 0)]
    roof.update(DT, [left, right])
    for (let i = 0; i < 288; i++) roof.update(DT, [put(left, Math.PI + i / 60, i < 150 ? 1 : 0), put(right, i / 60)])
    expect(roof.holds(0)).toBe(false)
    expect(roof.holds(1)).toBe(true)
    expect(roof.turned).toBeGreaterThan(4)
  })

  it('withdrawn, the hand lets go and the wheel slips back by less than a tooth', () => {
    const [roof, hand] = taken()
    turn(roof, hand, 0, 2, 1.5)
    wait(roof, 0.5, [null, hand])
    const at = roof.turned
    put(hand, 2, 1, 0.4)
    wait(roof, 2, [null, hand])
    expect(roof.held).toBe(false)
    expect(at - roof.turned).toBeGreaterThanOrEqual(0)
    expect(at - roof.turned).toBeLessThan(2 * Math.PI / WHEEL.teeth + 0.02)
  })

  it('calls: it swings a hand\'s breadth to and fro, gleams once, and comes to rest with the roof as it was', () => {
    const roof = new Roof()
    roof.nudge(0)
    let [least, most, gleams, last] = [0, 0, 0, -1]
    for (let i = 0; i < 4 * 72; i++) {
      roof.update(DT, [null, null])
      if (i === 40) roof.nudge(0)
      least = Math.min(least, roof.sway * WHEEL.radius)
      most = Math.max(most, roof.sway * WHEEL.radius)
      if (last < 0 && roof.gleam >= 0) gleams++
      last = roof.gleam
    }
    expect(most - least).toBeGreaterThan(0.07)
    expect(gleams).toBe(1)
    expect([roof.calls, roof.sway, roof.turned, roof.open]).toEqual([1, 0, 0, 0])
  })

  it('a palm at the wheel is no offer; one held out under it, to her, is', () => {
    // From below round the rim, palm up; flat on the spokes; beside it.
    for (const p of [{ x: -0.36, y: 1.24, z: 2.06 }, { x: -0.355, y: 1.42, z: 2.1 }, { x: -0.55, y: 1.45, z: 2.1 }]) expect(atWheel(p)).toBe(true)
    for (const p of [{ x: -0.3, y: 1.12, z: 2.02 }, { x: -0.3, y: 1.07, z: 2.01 }, { x: 0.05, y: 1.15, z: 1.9 }]) expect(atWheel(p)).toBe(false)
  })

  it('before its time it lies in the hand, gives, creaks and springs back, and the roof stays shut', () => {
    for (const [side, tight, out, off] of [[0, 1, 0, 0], [1, 0.8, 0.05, 0.05], [0, 0.36, -0.05, 0.03], [1, 0.4, 0, -0.08], [0, 0.6, -0.09, 0]] as const) {
      const roof = new Roof()
      const hand = emptyHand()
      const hands = (): [Hand | null, Hand | null] => side ? [null, hand] : [hand, null]
      let [far, loud] = [0, 0]
      // To and fro, as somebody does who wants to know whether it goes.
      for (let t = 0; t < 4; t += DT) {
        roof.update(DT, [null, null].map((_, i) => hands()[i] ?? null), false)
        put(hand, 1.4 + 0.9 * Math.sin(t * 2.5), tight, out, off)
        if (t > 0.4) expect(roof.holds(side)).toBe(true)
        far = Math.max(far, Math.abs(roof.turned))
        loud = Math.max(loud, roof.creak)
      }
      expect(far).toBeGreaterThan(0.12)
      expect(far).toBeLessThan(0.7)
      expect(loud).toBeGreaterThan(0.35)
      expect(roof.worked).toBeGreaterThan(2)
      expect(roof.open).toBe(0)
      for (let t = 0; t < 2; t += DT) roof.update(DT, [null, null], false)
      expect(Math.abs(roof.turned)).toBeLessThan(0.02)
      // Its time comes while a hand is on it: it goes on from there, without a jump.
      for (let t = 0; t < 1; t += DT) roof.update(DT, hands(), false)
      const before = roof.turned
      roof.update(DT, hands(), true)
      expect(Math.abs(roof.turned - before)).toBeLessThan(0.03)
    }
  })

  it('open, it still answers: turned back it brings the roof down a hand\'s breadth, let go it opens again', () => {
    for (const way of [1, -1]) {
      const [roof, hand] = taken()
      turn(roof, hand, 0, way * 3.25 * Math.PI, 8)
      wait(roof, 4, [null, hand])
      expect(roof.open).toBe(1)
      const at = roof.turned
      turn(roof, hand, way * 3.25 * Math.PI, -way * 1.6, 2)
      wait(roof, 2, [null, hand])
      expect(Math.abs(roof.turned - at)).toBeGreaterThan(0.4)
      expect(roof.back).toBeGreaterThan(0.4)
      expect(roof.open).toBeLessThan(0.96)
      expect(roof.open).toBeGreaterThan(0.9)
      wait(roof, 6)
      expect(roof.open).toBe(1)
      expect(roof.back).toBeLessThan(0.15)
    }
  })

  it('creaks by itself to be found, and gives way until it is open', () => {
    const roof = new Roof()
    roof.nudge(0)
    let loud = 0
    for (let i = 0; i < 72; i++) { roof.update(DT, [null, null]); loud = Math.max(loud, roof.creak) }
    expect(loud).toBeGreaterThan(0.3)
    expect(roof.open).toBe(0)
    for (let i = 0; i < 6; i++) { roof.nudge(0.2); wait(roof, 4) }
    expect(roof.open).toBe(1)
  })
})
