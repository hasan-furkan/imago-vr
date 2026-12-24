import { Matrix4, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { GRAB, Grab, emptyHand, readHand, type Hand, type Place } from './grab'
import { holdBar, openHand, poseHand, ringOf, type Lies } from './hold'
import { palmFrame } from './handBones'
import { HAND_FLOATS, JOINT_STRIDE, at } from './joints'
import { HangingLamp, LAMP } from './lamp'

const dt = 1 / 72
const put = (hand: Hand, x: number, y: number, z: number, tight = hand.tight): void => {
  Object.assign(hand, { seen: true, x, y, z, tight })
  Object.assign(hand.palm, { x, y, z })
}
const start = (): { grab: Grab; lamp: HangingLamp; hands: [Hand, Hand]; run: (seconds: number) => void } => {
  const grab = new Grab()
  const lamp = new HangingLamp()
  const hands: [Hand, Hand] = [emptyHand(), emptyHand()]
  return { grab, lamp, hands, run(seconds) {
    for (let t = 0; t < seconds; t += dt) {
      if (grab.update(dt, hands, lamp)) lamp.carry(dt, grab.target.x, grab.target.y, grab.target.z)
      else lamp.hang(dt)
    }
  } }
}
const far = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

describe('taking the lamp', () => {
  it('works at the handle, at the chain and at the glass, and the handle comes into the palm', () => {
    for (const height of [0, 0.3, -0.25]) {
      const { grab, lamp, hands, run } = start()
      put(hands[1], lamp.x + 0.07, lamp.y + height, lamp.z, 0)
      run(0.1)
      hands[1].tight = 0.8
      run(0.02)
      expect(grab.side).toBe(1)
      // It does not jump there.
      expect(far(lamp, { x: LAMP.top.x, y: LAMP.rest, z: LAMP.top.z })).toBeLessThan(0.06)
      let fastest = 0
      for (let t = 0; t < 0.8; t += dt) { run(dt / 2); fastest = Math.max(fastest, lamp.speed) }
      // Far above the handle it is the chain that lies in the fist, just above the handle.
      expect(far(lamp, hands[1].palm)).toBeCloseTo(height > 0.1 ? GRAB.above : 0, 2)
      // Slower than what she takes for rough.
      expect(fastest).toBeLessThan(1.2)
    }
  })

  it('a fist that passes by takes nothing, one that stays does', () => {
    const { grab, lamp, hands, run } = start()
    put(hands[1], lamp.x + 0.6, lamp.y, lamp.z, 1)
    run(0.2)
    put(hands[1], lamp.x + 0.05, lamp.y, lamp.z)
    run(0.12)
    expect(grab.side).toBe(null)
    run(0.2)
    expect(grab.side).toBe(1)
  })
})

describe('keeping it', () => {
  it('a relaxed or badly measured hand holds on; one that is clearly open for a moment lets go', () => {
    const { grab, lamp, hands, run } = start()
    put(hands[1], lamp.x, lamp.y, lamp.z, 0)
    run(0.05)
    hands[1].tight = 1
    run(1)
    for (let i = 0; i < 6; i++) {
      hands[1].tight = 0.3
      run(0.5)
      hands[1].tight = 0
      run(0.2)
      expect(grab.side).toBe(1)
    }
    hands[1].tight = 0
    run(0.45)
    expect(grab.side).toBe(null)
    expect(grab.why).toBe('opened')
  })

  it('goes from hand to hand and is not snatched back by the one that gave it', () => {
    const { grab, lamp, hands, run } = start()
    put(hands[1], lamp.x, lamp.y, lamp.z, 0)
    run(0.05)
    hands[1].tight = 1
    run(0.5)
    for (const to of [0, 1, 0, 1] as const) {
      const from = to === 0 ? 1 : 0
      put(hands[to], lamp.x + 0.05, lamp.y - 0.04, lamp.z, 0)
      run(0.1)
      hands[to].tight = 0.9
      run(0.05)
      expect(grab.side).toBe(to)
      expect(grab.why).toBe('other hand')
      // The first hand is still closed beside it.
      run(1.2)
      expect(grab.side).toBe(to)
      put(hands[from], lamp.x + (to ? -0.5 : 0.5), 1.1, 2, 0)
      run(0.3)
      expect(grab.side).toBe(to)
    }
  })
})

/**
 * A MADE visit, written by hand, not recorded from anybody: seconds, event, hand or reason, as the development log
 * would tell it. Hands are lost for 0.1 to 2.6 s while they hold, and fingers flicker, so that a hasty rule lets go.
 */
const UNSTEADY: readonly (readonly [number, string, string])[] = [
  [0, 'tracking-found', 'left'], [0, 'tracking-found', 'right'],
  [4, 'lamp-taken', 'right'], [7, 'tracking-lost', 'right'], [7.3, 'tracking-found', 'right'],
  [10, 'lamp-let-go', 'opened'], [10.4, 'lamp-taken', 'right'], [12, 'lamp-let-go', 'opened'], [12.2, 'lamp-taken', 'right'],
  [15, 'lamp-taken', 'left'], [18, 'tracking-lost', 'left'], [20.4, 'lamp-let-go', 'lost'], [20.4, 'tracking-found', 'left'], [20.6, 'lamp-taken', 'left'],
  [24, 'lamp-let-go', 'opened'], [24.8, 'lamp-taken', 'left'], [27, 'tracking-lost', 'right'], [28, 'tracking-found', 'right'],
  [30, 'lamp-taken', 'right'], [33, 'lamp-let-go', 'opened'], [33.1, 'lamp-taken', 'right'], [36, 'tracking-lost', 'right'], [36.1, 'tracking-found', 'right'],
  [40, 'lamp-let-go', 'opened'], [46, 'lamp-taken', 'right'], [48, 'lamp-let-go', 'opened'], [49.2, 'lamp-taken', 'right'],
  [52, 'tracking-lost', 'right'], [53.5, 'tracking-found', 'right'], [56, 'lamp-let-go', 'opened'], [56.3, 'lamp-taken', 'right'],
  [60, 'lamp-taken', 'left'], [62, 'lamp-let-go', 'opened'], [62.5, 'lamp-taken', 'left'], [66, 'tracking-lost', 'left'], [66.8, 'tracking-found', 'left'],
  [70, 'lamp-let-go', 'opened'], [70.6, 'lamp-taken', 'left'], [75, 'lamp-let-go', 'opened'], [82, 'lamp-taken', 'right'],
  [86, 'lamp-let-go', 'opened'], [86.2, 'lamp-taken', 'right'], [90, 'tracking-lost', 'right'], [92, 'tracking-found', 'right'], [95, 'lamp-let-go', 'opened'],
]
/**
 * The log has no fingers. ASSUMED: a hand means to hold from every taking until the other hand takes over; where the log
 * says "opened" and the same hand has the lamp again within 1.5 s, the fingers were measured as half open for 0.25 s
 * and clearly open for 0.1 s of it. Where nobody takes it again so soon, the hand really opened.
 */
it('hands that are lost and fingers that flicker: the lamp stays in the hand', () => {
  const events = UNSTEADY
  const side = (hand: string): 0 | 1 => hand === 'left' ? 0 : 1
  const { grab, lamp, hands } = start()
  const gone: [number, number][][] = [[], []]
  for (const [t, what, hand] of events) {
    if (what === 'tracking-lost') gone[side(hand)]?.push([t - 0.2, Infinity])
    else if (what === 'tracking-found') { const last = gone[side(hand)]?.at(-1); if (last) last[1] = t }
  }
  const meant: { from: number; to: number; hand: 0 | 1 }[] = []
  const dips: number[] = []
  let honest = 0
  events.forEach(([t, what, who], i) => {
    if (what === 'lamp-taken') {
      const last = meant.at(-1)
      if (last && last.to === Infinity) last.to = t
      if (last && last.to === t && last.hand === side(who)) last.to = Infinity
      else meant.push({ from: t, to: Infinity, hand: side(who) })
    } else if (what === 'lamp-let-go' && who === 'opened') {
      const next = events.slice(i + 1).find(e => e[1] === 'lamp-taken')
      const last = meant.at(-1)
      if (next && last && next[0] - t < 1.5 && side(next[2]) === last.hand) dips.push(t)
      else if (last) { last.to = t; honest++ }
    }
  })
  let lost = 0
  let opened = 0
  let without = 0
  let was: 0 | 1 | null = null
  for (let t = 0; t < 100; t += dt) {
    const now = meant.find(m => t >= m.from && t < m.to)
    for (const s of [0, 1] as const) {
      const hand = hands[s]
      const seen = !gone[s]?.some(([a, b]) => t >= a && t < b)
      const holds = now?.hand === s
      const soon = meant.some(m => m.hand === s && t > m.from - 0.4 && t < m.from)
      if (!holds) {
        if (soon) put(hand, lamp.x + 0.06, lamp.y + 0.1, lamp.z, 0)
        else put(hand, s ? 0.5 : -0.5, 1.0, 2.1, 0)
      } else {
        // It closes where the lamp is, then carries it.
        if (t < now.from + 0.15) { put(hand, lamp.x + 0.06, lamp.y + 0.1, lamp.z, 0.8); hand.seen = seen; continue }
        const dip = dips.find(d => t > d - 0.25 && t < d)
        put(hand, 0.3 + 0.15 * Math.sin(t), 1.6 + 0.2 * Math.sin(t * 0.7), 1.7, dip === undefined ? 0.8 : t > dip - 0.1 ? 0 : 0.35)
      }
      hand.seen = seen
    }
    const held = grab.update(dt, hands, lamp)
    if (held) lamp.carry(dt, grab.target.x, grab.target.y, grab.target.z)
    else lamp.hang(dt)
    if (was !== null && grab.side === null) { if (grab.why === 'lost') lost++; else opened++ }
    if (now && !held && t > now.from + 0.5) without += dt
    was = grab.side
  }
  expect(dips.length).toBeGreaterThanOrEqual(8)
  expect(lost).toBe(0)
  // It is let go only where the hand opened.
  expect(opened).toBeLessThanOrEqual(honest)
  // Seconds in which it was meant to be held and was not.
  expect(without).toBeLessThan(0.5)
})

describe('letting it go', () => {
  /** Takes it, carries it to the side, and moves with `speed` (m/s, towards her) while it opens. */
  const thrown = (speed: number): ReturnType<typeof start> => {
    const all = start()
    const { grab, lamp, hands, run } = all
    put(hands[1], lamp.x, lamp.y, lamp.z, 0)
    run(0.1)
    hands[1].tight = 0.9
    run(0.8)
    expect(grab.side).toBe(1)
    for (let t = 0; t < 0.6 && grab.side === 1; t += dt) {
      put(hands[1], hands[1].palm.x, hands[1].palm.y + 0.1 * dt, hands[1].palm.z - speed * Math.min(1, t / 0.15) * dt, t < 0.25 ? 0.9 : 0)
      run(dt / 2)
    }
    return all
  }

  it('a throw keeps the speed of the hand, swings out and comes back', () => {
    const { grab, lamp, run } = thrown(1.4)
    expect(grab.side).toBe(null)
    lamp.throw(grab.thrown)
    expect(-lamp.vz).toBeGreaterThan(1.2)
    const from = lamp.z
    let out = 9
    for (let t = 0; t < 2; t += dt) { run(dt / 2); out = Math.min(out, lamp.z) }
    expect(from - out).toBeGreaterThan(0.5)
    for (let t = 0; t < 2; t += dt) run(dt / 2)
    expect(lamp.z).toBeGreaterThan(LAMP.top.z - 0.2)
  })

  it('thrown, it comes back past a resting, a half closed and a closed hand, and none of them has it', () => {
    for (const tight of [0.1, 0.4, 0.5, 0.75, 1]) {
      const { grab, lamp, hands, run } = thrown(1.4)
      lamp.throw(grab.thrown)
      let nearest = 9
      for (let t = 0; t < 14; t += dt) {
        // It waits where the lamp swings through, and is measured with a tremble.
        put(hands[1], LAMP.top.x + 0.03, LAMP.rest - 0.02, LAMP.top.z, Math.max(0, Math.min(1, tight + 0.09 * Math.sin(t * 9) + 0.05 * Math.sin(t * 31))))
        run(dt / 2)
        nearest = Math.min(nearest, far(lamp, hands[1].palm))
        expect(grab.side, `${tight} at ${t}`).toBe(null)
      }
      expect(nearest).toBeLessThan(0.1)
    }
  })

  it('a fist that is carried past the swinging lamp does not have it', () => {
    const { grab, lamp, hands, run } = thrown(1.2)
    lamp.throw(grab.thrown)
    put(hands[1], 0.9, 1.3, 2.1, 1)
    run(1.5)
    for (let t = 0; t < 1.2; t += dt) {
      put(hands[1], 0.9 - t, lamp.y, lamp.z, 1)
      run(dt / 2)
      expect(grab.side).toBe(null)
    }
  })

  it('closing round it is enough to have it again: at once after it was away, else after an open hand', () => {
    const { grab, lamp, hands, run } = thrown(0)
    expect(grab.side).toBe(null)
    lamp.throw(grab.thrown)
    // Open for a moment only, then closed: it was not meant.
    hands[1].tight = 0
    run(0.1)
    hands[1].tight = 0.8
    run(0.6)
    expect(grab.side).toBe(null)
    put(hands[1], lamp.x, lamp.y, lamp.z, 0.05)
    run(0.75)
    hands[1].tight = 0.8
    run(0.03)
    expect(grab.side).toBe(1)
    hands[1].tight = 0
    run(0.45)
    expect(grab.side).toBe(null)
    put(hands[1], lamp.x + 0.5, lamp.y, lamp.z, 0.3)
    run(0.1)
    put(hands[1], lamp.x, lamp.y, lamp.z, 0.2)
    run(0.05)
    hands[1].tight = 0.8
    run(0.03)
    expect(grab.side).toBe(1)
  })
})

it('near the handle it is the handle, however steep the hand is; the chain only well above it', () => {
  for (const [height, chain] of [[-0.02, 0], [0.03, 0], [0.07, 0], [0.16, 1], [0.35, 1]] as const) {
    for (const steep of [0, 0.7, 1]) {
      const { grab, lamp, hands, run } = start()
      put(hands[1], lamp.x + 0.02, lamp.y + height, lamp.z, 0)
      Object.assign(hands[1].axis, { x: Math.sqrt(1 - steep * steep), y: steep, z: 0 })
      run(0.1)
      hands[1].tight = 0.8
      run(0.6)
      expect(grab.side).toBe(1)
      expect(Math.round(grab.onChain), `${height} ${steep}`).toBe(chain)
      // Turned while it is carried: it stays what it was.
      Object.assign(hands[1].axis, { x: steep, y: Math.sqrt(1 - steep * steep), z: 0 })
      run(0.6)
      expect(Math.round(grab.onChain)).toBe(chain)
    }
  }
})

/**
 * Another MADE visit: the lamp is let go again and again, and some hands have it back after 0.1 to 0.4 s, by mistake.
 * The log has no fingers. ASSUMED: after every let-go the hand stays half closed where it was (that is what takes a lamp
 * by mistake); 1 s before it is taken on purpose, more than a second after the let-go, the hand is open and goes to it.
 */
const LET_GO: readonly (readonly [number, string, string])[] = [
  [6, 'lamp-taken', 'right'], [14, 'lamp-let-go', 'opened'], [18, 'lamp-taken', 'right'], [26, 'lamp-let-go', 'opened'],
  [26.1, 'lamp-taken', 'right'], [26.5, 'lamp-let-go', 'opened'], [30, 'lamp-taken', 'right'], [33, 'lamp-let-go', 'opened'],
  [40, 'lamp-taken', 'right'], [47, 'lamp-let-go', 'opened'], [47.3, 'lamp-taken', 'right'], [48, 'lamp-let-go', 'opened'],
  [58, 'lamp-taken', 'right'], [70, 'lamp-let-go', 'opened'], [73, 'lamp-taken', 'right'], [76, 'lamp-let-go', 'opened'],
  [76.4, 'lamp-taken', 'right'], [77, 'lamp-let-go', 'opened'], [90, 'lamp-taken', 'right'], [104, 'lamp-let-go', 'opened'],
  [112, 'lamp-taken', 'right'], [115, 'lamp-let-go', 'opened'], [118, 'lamp-taken', 'right'], [131, 'lamp-let-go', 'opened'],
  [131.2, 'lamp-taken', 'right'], [132, 'lamp-let-go', 'opened'], [140, 'lamp-taken', 'right'], [155, 'lamp-let-go', 'opened'],
  [163, 'lamp-taken', 'right'], [172, 'lamp-let-go', 'opened'], [180, 'lamp-taken', 'right'], [198, 'lamp-let-go', 'opened'],
]
it('let go again and again: the lamp stays free until it is taken', () => {
  const lampEvents = LET_GO
  const { grab, lamp, hands } = start()
  let meant: { from: number; to: number }[] = []
  lampEvents.forEach(([t, what], i) => {
    if (what !== 'lamp-taken') return
    const before = lampEvents[i - 1]
    if (before?.[1] === 'lamp-let-go' && t - before[0] < 1) return
    meant.push({ from: t, to: lampEvents.slice(i + 1).find(e => e[1] === 'lamp-let-go')?.[0] ?? 210 })
  })
  meant = meant.filter((m, i) => i === 0 || m.from >= (meant[i - 1]?.to ?? 0))
  expect(meant.length).toBeGreaterThan(9)
  let taken = 0
  let wrong = 0
  let missed = 0
  let was: 0 | 1 | null = null
  const rest = { x: LAMP.top.x, y: LAMP.rest, z: LAMP.top.z }
  for (let t = 0; t < 206; t += dt) {
    const now = meant.find(m => t >= m.from - 1 && t < m.to)
    const hand = hands[1]
    if (now && t < now.from) put(hand, lamp.x + 0.04, lamp.y, lamp.z, 0.1)
    else if (now && t < now.from + 0.1) put(hand, lamp.x + 0.04, lamp.y, lamp.z, 0.8)
    else if (now) {
      const opens = t > now.to - 0.35
      put(hand, 0.33 + 0.12 * Math.sin(t), 1.5 + 0.1 * Math.sin(t * 0.7), 1.7 + 0.1 * Math.cos(t), opens ? 0.05 : 0.8)
      Object.assign(rest, { x: hand.palm.x, y: hand.palm.y, z: hand.palm.z })
      if (!opens && grab.side !== 1) missed += dt
    } else put(hand, rest.x, rest.y, rest.z, 0.48 + 0.12 * Math.sin(t * 7))
    if (grab.update(dt, hands, lamp)) lamp.carry(dt, grab.target.x, grab.target.y, grab.target.z)
    else { if (was !== null) lamp.throw(grab.thrown); lamp.hang(dt) }
    if (was === null && grab.side !== null) { taken++; if (!now) wrong++ }
    was = grab.side
  }
  expect(wrong).toBe(0)
  expect(taken).toBe(meant.length)
  expect(missed).toBeLessThan(0.2)
})

describe('the hand that is shown', () => {
  it('reads poses of both hands: a fist is closed, an open hand is open', () => {
    const joints = new Float32Array(HAND_FLOATS)
    const hand = emptyHand()
    for (const side of [0, 1] as const) {
      readHand(poseHand(side, new Vector3(1, 1.2, 2), new Quaternion(), 1, joints), side, LAMP.top, hand)
      expect(hand.tight).toBeGreaterThan(0.9)
      expect(far(hand.palm, { x: 1, y: 1.2, z: 2 })).toBeLessThan(0.002)
      readHand(openHand(side), side, LAMP.top, hand)
      expect(hand.tight).toBeLessThan(GRAB.opens)
    }
  })

  it('closes round the handle, in its own size, wherever the real hand is', () => {
    const joints = new Float32Array(HAND_FLOATS)
    const bar = new Vector3(0.2, 1.6, 1.5)
    const along = new Vector3(0.9, 0.1, -0.3).normalize()
    for (const side of [0, 1] as const) for (const size of [0.85, 1, 1.15]) {
      poseHand(side, new Vector3(0.28, 1.5, 1.6), new Quaternion(0.2, 0.1, 0.3, 1).normalize(), 0.3, joints)
      for (let i = 0; i < HAND_FLOATS; i += JOINT_STRIDE) for (let k = 0; k < 3; k++) joints[i + k] = at(joints, i + k) * size
      holdBar(joints, side, bar, along, 1)
      expect(ringOf(joints, new Vector3()).distanceTo(bar)).toBeLessThan(0.002)
    }
  })

  it('on the wheel it lies still, while the measured hand flips between back and palm', () => {
    const joints = new Float32Array(HAND_FLOATS)
    const bar = new Vector3(-0.42, 1.45, 2.05)
    const along = new Vector3(0.2, 0.95, 0.2).normalize()
    const out = new Vector3(0.9, -0.2, 0.1).addScaledVector(along, 0).normalize()
    const frame = new Matrix4()
    const now = new Vector3()
    for (const side of [0, 1] as const) {
      const lies: Lies = { sign: 0, back: out.clone() }
      const first = [new Vector3(), new Vector3(), new Vector3()] as const
      for (let i = 0; i <= 24; i++) {
        poseHand(side, new Vector3(-0.44, 1.42, 2.08), new Quaternion().setFromAxisAngle(now.set(0.3, 1, 0.1).normalize(), i / 24 * Math.PI * 2), 0.5, joints)
        holdBar(joints, side, bar, along, 1, lies)
        palmFrame(joints, side, frame)
        first.forEach((axis, k) => {
          now.setFromMatrixColumn(frame, k)
          if (i === 0) axis.copy(now)
          else expect(now.angleTo(axis), `${side} ${i} ${k}`).toBeLessThan(0.02)
        })
      }
    }
  })
})
