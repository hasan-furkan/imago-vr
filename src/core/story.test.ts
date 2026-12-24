import { describe, expect, it } from 'vitest'
import { HER_ROOM, Life, VISITOR, type Doing } from '../Life'
import { Grab, emptyHand, type Hand, type Place } from './grab'
import { LAMP } from './lamp'
import { newPalm, type Palm } from './palm'
import { placeHouse } from './placing'
import { AXES, WHEEL } from '../roof/roof'
import { BlowSense, WINDOW } from '../breath/sense'
import { RATE, gated, laughing, music, plus, seeded, speech, whistled } from '../breath/signals'
import { STEPS, Story, TIMES, type StoryStep } from './story'

const dt = 1 / 60
const HIGH: Place = { x: 0.42, y: 1.83, z: 1.62 }
const random = (): (() => number) => { let n = 5; return () => (n = n * 16807 % 2147483647) / 2147483647 }
interface Told { step: StoryStep; at: number }

/** Lives for at most `seconds`; `visitor` says in every picture what is done. */
function live(seconds: number, visitor: (life: Life, t: number) => { hand?: Place | null; doing?: Doing; eye?: Place }, life = new Life(random())): { told: Told[]; life: Life; end: number } {
  const told: Told[] = []
  life.story.onStep = step => { told.push({ step, at: life.time }) }
  let t = 0
  for (; t < seconds && life.story.step !== 'after'; t += dt) {
    const { hand = null, doing, eye = VISITOR } = visitor(life, t)
    life.think(dt, eye, hand, undefined, doing)
    if (![life.lamp.y, life.mind.root.x, life.mind.open[0], life.story.eyes, life.flame.alive, life.roof.open].every(Number.isFinite)) throw new Error(`no number at ${t}`)
  }
  return { told, life, end: t }
}
const PALM: Palm = { ...newPalm(0), x: -0.3, y: 1.07, z: 2.01, open: 1 }
/** A hand that goes round the wheel, half a turn in a second. */
const turning = (t: number): Hand[] => {
  const hand = emptyHand()
  Object.assign(hand, { seen: true, tight: 0.8 })
  const [c, s] = [Math.cos(t * 3) * WHEEL.radius, Math.sin(t * 3) * WHEEL.radius]
  for (const k of ['x', 'y', 'z'] as const) hand.palm[k] = WHEEL[k] + AXES.right[k] * c + AXES.above[k] * s
  return [emptyHand(), hand]
}
const whole = (life: Life, t: number): { hand: Place | null; doing: Doing } => {
  const { step, act } = life.story
  return {
    hand: step === 'lamp' ? HIGH : null,
    doing: { palm: act === 'offer' ? PALM : null, hands: step === 'wheel' && life.story.since > 3 ? turning(t) : [], blow: step === 'dark' && life.story.since > 3 ? 1 : 0 },
  }
}
const order = (told: Told[]): StoryStep[] => told.map(t => t.step)

describe('the three minutes', () => {
  it('are played through in their order, also by somebody who never hesitates', () => {
    const { told, end } = live(400, whole)
    expect(order(told)).toEqual(STEPS.slice(1))
    expect(end).toBeGreaterThan(55)
    expect(end).toBeLessThan(200)
  })

  it('go to their end by themselves for somebody who only woke her', () => {
    const { told, end, life } = live(600, life => ({ hand: life.story.step === 'lamp' && life.mind.step !== 'open' ? HIGH : null }))
    expect(order(told)).toEqual(STEPS.slice(1))
    expect(end).toBeLessThan(270)
    expect(life.roof.open).toBeGreaterThan(0.98)
    expect(life.flame.alive).toBe(0)
  })

  it('begin and end for somebody who does nothing at all', () => {
    let tugs = 0
    let flare = 0
    let widest = 0
    const { told, end } = live(600, life => {
      if (life.story.tugged) tugs++
      flare = Math.max(flare, life.story.flare)
      if (life.story.step === 'lamp') {
        widest = Math.max(widest, life.mind.open[0])
        if (life.time < 58) expect(life.mind.step).toBe('asleep')
      }
      return {}
    })
    expect(order(told)).toEqual(STEPS.slice(1))
    expect(tugs).toBe(3)
    expect(flare).toBeGreaterThan(0.7)
    // Half, not as wide as for a raised lamp.
    expect(widest).toBeGreaterThan(0.4)
    expect(widest).toBeLessThan(0.65)
    expect(end).toBeLessThan(300)
  })

  it('go on for a lamp that is held too low for her', () => {
    const { told } = live(600, () => ({ hand: { x: 0.4, y: LAMP.rest + 0.25, z: 1.65 } }))
    expect(order(told)).toEqual(STEPS.slice(1))
  })

  it('raising the lamp takes over at any moment, without a jump', () => {
    for (let at = 24; at < 82; at += 4) {
      const life = new Life(random())
      let before = -1
      let most = 0
      for (let t = 0; t < 110 && life.story.step === 'lamp'; t += dt) {
        const k = Math.min(1, Math.max(0, (t - at) / 1.5))
        life.think(dt, VISITOR, t > at ? { x: 0.33 + 0.1 * k, y: LAMP.rest + 0.48 * k, z: 1.69 - 0.07 * k } : null)
        const now = life.mind.open[0]
        if (before >= 0) most = Math.max(most, Math.abs(now - before))
        before = now
        if (t > at + 8) expect(life.story.alone).toBeLessThan(0.01)
      }
      // A wing never moves by more than a hundredth and a half of its way in one picture.
      expect(most).toBeLessThan(0.015)
      expect(life.story.step).toBe('hand')
    }
  })

  for (const at of STEPS.slice(0, -1)) {
    it(`the lamp dropped in "${at}" stops nothing`, () => {
      let dropped = false
      const { told } = live(600, (life, t) => {
        if (life.story.step === at && (at !== 'lamp' || life.mind.step === 'open')) dropped = true
        // Thrown about before it falls.
        const hand = dropped ? null : { x: HIGH.x + 0.1 * Math.sin(t), y: HIGH.y, z: HIGH.z }
        return { hand }
      })
      expect(dropped).toBe(true)
      expect(order(told)).toEqual(STEPS.slice(1))
    })
  }

  it('hands that are lost again and again stop nothing', () => {
    const { told, end } = live(600, (life, t) => {
      const seen = t % 1.6 > 0.7
      const all = whole(life, t)
      return { hand: all.hand, doing: seen ? all.doing : { palm: null, hands: [], blow: 0 } }
    })
    expect(order(told)).toEqual(STEPS.slice(1))
    expect(end).toBeLessThan(270)
  })

  it('are the same sitting: the house comes to the height of the eyes, everything to touch is near', () => {
    const o = placeHouse({ x: 0, y: 1.11, z: 0 }, 0, VISITOR, true)
    const eyes = 1.11 - o.y
    const shoulder = { x: -0.19, y: eyes - 0.25, z: 2.33 }
    const wheel = Math.hypot(WHEEL.x - shoulder.x, WHEEL.y - shoulder.y, WHEEL.z - shoulder.z)
    expect(wheel).toBeLessThan(0.55)
    const { told } = live(400, (life, t) => ({ ...whole(life, t), eye: { x: 0, y: eyes, z: 2.25 } }))
    expect(order(told)).toEqual(STEPS.slice(1))
  })

  it('whoever looks at her face has the wheel in view: inside a field of 90 degrees', () => {
    for (const eyes of [1.5, 1.62, 1.72]) {
      const life = new Life(random())
      const visitor = { x: 0, y: eyes, z: 2.25 }
      life.skip('wheel')
      let furthest = 0
      for (let t = 0; t < 12; t += dt) {
        life.think(dt, visitor, null)
        if (t < 1.5) continue
        const { root, twist, slideX, slideZ, sink } = life.mind.carriage
        const [s, c] = [Math.sin(root.yaw + twist), Math.cos(root.yaw + twist)]
        const face = [root.x + slideX * c + (slideZ + 0.2) * s, root.y + 0.855 - sink - eyes, root.z - slideX * s + (slideZ + 0.2) * c - 2.25] as const
        const wheel = [WHEEL.x, WHEEL.y - eyes, WHEEL.z - 2.25] as const
        const dot = face[0] * wheel[0] + face[1] * wheel[1] + face[2] * wheel[2]
        furthest = Math.max(furthest, Math.acos(dot / Math.hypot(...face) / Math.hypot(...wheel)) * 180 / Math.PI)
      }
      if (process.env.TELL) console.log('from her face to the wheel', eyes, furthest.toFixed(1))
      expect(furthest).toBeLessThan(45)
    }
  })

  it('the right hand reaches the wheel, too, when the body has turned 40 degrees to it, sitting and standing', () => {
    const turn = 40 * Math.PI / 180
    for (const eyes of [1.5, 1.62]) {
      // 0.19 beside and 0.08 behind the neck, 0.25 under the eyes.
      const shoulder = { x: 0.19 * Math.cos(turn) + 0.08 * Math.sin(turn), y: eyes - 0.25, z: 2.25 - 0.19 * Math.sin(turn) + 0.08 * Math.cos(turn) }
      let far = 0
      for (let a = 0; a < 6.28; a += 0.2) far = Math.max(far, Math.hypot(...(['x', 'y', 'z'] as const).map(k => WHEEL[k] + WHEEL.radius * (AXES.right[k] * Math.cos(a) + AXES.above[k] * Math.sin(a)) - shoulder[k])))
      const middle = Math.hypot(WHEEL.x - shoulder.x, WHEEL.y - shoulder.y, WHEEL.z - shoulder.z)
      if (process.env.TELL) console.log('right hand', eyes, middle.toFixed(2), far.toFixed(2))
      // An arm is 0.64 to the hollow of the hand; the furthest point of the rim may ask for a little leaning.
      expect(middle).toBeLessThan(0.6)
      expect(far).toBeLessThan(0.7)
    }
    const life = new Life(random())
    life.skip('wheel')
    let held = false
    for (let t = 0; t < 8; t += dt) { life.think(dt, VISITOR, null, undefined, { hands: turning(t) }); held ||= life.roof.holds(1) }
    expect(held).toBe(true)
    expect(life.roof.open).toBeGreaterThan(0.5)
  })

  it('a lamp in the right hand is not in the way of the left hand at the wheel, wherever it is held', () => {
    for (const held of [[0.1, 1.5, 1.95], [-0.2, 1.7, 2.0], [-0.34, 1.6, 2.02], [-0.15, 1.45, 1.8]] as const) {
      const life = new Life(random())
      const grab = new Grab()
      life.skip('wheel')
      const right = Object.assign(emptyHand(), { seen: true, tight: 0.9 })
      const both: [Hand, Hand] = [emptyHand(), right]
      let least = 9
      for (let t = 0; t < 9; t += dt) {
        // First the lamp where it hangs, then to the wheel with it, then the left hand comes and turns.
        const k = Math.min(1, Math.max(0, (t - 1) / 1.5))
        const from = [LAMP.top.x, LAMP.rest, LAMP.top.z] as const
        ;(['x', 'y', 'z'] as const).forEach((a, i) => { right[a] = right.palm[a] = (from[i] as number) + ((held[i] as number) - (from[i] as number)) * k })
        right.tight = t < 0.2 ? 0 : 0.9
        both[0] = t > 3 ? turning(t)[1] as Hand : emptyHand()
        Object.assign(both[0], both[0].palm)
        const near: [Hand, Hand] = [life.wantsWheel(0, both[0]) ? emptyHand() : both[0], both[1]]
        const holds = grab.update(dt, near, life.lamp)
        life.think(dt, VISITOR, holds ? grab.target : null, undefined, { hands: [both[0], null] })
        if (t > 3) {
          expect(grab.side).toBe(1)
          const { lamp } = life
          least = Math.min(least, Math.hypot(both[0].palm.x - lamp.x, both[0].palm.z - lamp.z))
        }
      }
      expect(life.roof.open).toBeGreaterThan(0.5)
      // The glass is 0.07 wide to its side.
      expect(least).toBeGreaterThan(0.14)
    }
  })

  it('whoever turns the wheel first is not made to wait: she comes along, and her touch comes afterwards, before the choice', () => {
    const acts: string[] = []
    const { told, life } = live(400, (life, t) => {
      const { step, act, since } = life.story
      if (acts.at(-1) !== act) acts.push(act)
      return {
        hand: step === 'lamp' ? HIGH : null,
        // In the step of the hand they go to the wheel. A palm is held out only when the roof is open.
        doing: { hands: (step === 'hand' && act === 'offer' && life.roof.open < 0.5) || step === 'wheel' ? turning(t) : [], palm: act === 'offer' && life.roof.open > 0.5 && since > 2 ? PALM : null, blow: step === 'dark' && since > 3 ? 1 : 0 },
      }
    })
    expect(order(told)).toEqual(['hand', 'wheel', 'hand', 'choice', 'dark', 'flight', 'after'])
    const at = (step: StoryStep, n = 0): number => told.filter(t => t.step === step)[n]?.at ?? 0
    // Coming takes her some seconds; then two seconds of turning are enough.
    expect(at('wheel') - at('hand')).toBeLessThan(TIMES.comesAtMost + 3.5)
    expect(at('choice') - at('hand', 1)).toBeLessThan(TIMES.afterwards - 2)
    expect(acts).toEqual(['stump', 'to-rim', 'offer', 'restless', 'offer', 'stay', 'away'])
    expect(life.roof.open).toBeGreaterThan(0.98)
  })

  it('the wheel first, and no palm at all: the choice comes all the same', () => {
    const { told, end } = live(400, (life, t) => ({ hand: life.story.step === 'lamp' ? HIGH : null, doing: { hands: life.story.step === 'hand' || life.story.step === 'wheel' ? turning(t) : [] } }))
    expect(order(told)).toEqual(['hand', 'wheel', 'hand', 'choice', 'dark', 'flight', 'after'])
    expect(end).toBeLessThan(200)
  })

  it('a wheel left half way goes on by itself', () => {
    const { told, life } = live(600, (life, t) => {
      const all = whole(life, t)
      return life.story.step === 'wheel' && life.roof.open > 0.5 ? { hand: null } : all
    })
    expect(order(told)).toEqual(STEPS.slice(1))
    expect(life.roof.open).toBeGreaterThan(0.98)
  })
})

describe('the flame', () => {
  /** The handle where the flame is about 0.45 m before the eyes. */
  const FACE: Place = { x: 0.14, y: VISITOR.y - 0.12 + LAMP.flame, z: VISITOR.z - 0.42 }
  const blowing = (life: Life, seconds: number, blow = 1, hand: Place | null = FACE): { least: number; lie: number; looks: Set<string | null> } => {
    let [least, lie] = [1, 0]
    const looks = new Set<string | null>()
    for (let t = 0; t < seconds; t += dt) {
      life.think(dt, VISITOR, hand, undefined, { blow })
      least = Math.min(least, life.flame.alive)
      lie = Math.max(lie, life.flame.lie)
      looks.add(life.signs.look)
    }
    return { least, lie, looks }
  }

  for (const step of ['lamp', 'hand', 'wheel'] as const) it(`with the roof closed, in "${step}": a breath at the face nearly puts it out, she notices, and it comes back`, () => {
    const life = new Life(random())
    life.skip(step)
    for (let t = 0; t < 9 && (step !== 'hand' || life.story.act !== 'offer'); t += dt) life.think(dt, VISITOR, FACE)
    expect(life.listens).toBe(true)
    const power = life.flame.alive
    const seen = blowing(life, 1.2)
    expect(seen.least).toBeLessThan(0.3)
    expect(seen.lie).toBeGreaterThan(0.6)
    if (step !== 'lamp') expect(seen.looks).toContain('flame')
    const after = blowing(life, 1.6, 0)
    if (step !== 'lamp') expect(after.looks).toContain('visitor')
    expect(life.flame.alive).toBeGreaterThan(0.95 * power)
    expect(life.flame.ended).toBeNull()
    expect(STEPS.indexOf(life.story.step)).toBeLessThan(STEPS.indexOf('choice'))
    // As often and as long as one likes.
    blowing(life, 8)
    expect(life.flame.ended).toBeNull()
  })

  it('with the roof open and her beside him, a breath puts it out before anybody asks for it, and the story goes on from there', () => {
    const life = new Life(random())
    life.skip('wheel')
    const told: StoryStep[] = []
    life.story.onStep = step => { told.push(step) }
    // The wheel first, then she offers her foot with the roof open.
    Object.assign(life.story, { touched: false, rested: 0 })
    for (let t = 0; t < 30 && life.story.step === 'wheel'; t += dt) { life.roof.nudge(0.01); life.think(dt, VISITOR, FACE) }
    expect(life.story.step).toBe('hand')
    for (let t = 0; t < 2; t += dt) life.think(dt, VISITOR, FACE)
    // Talk only stirs it.
    for (let t = 0; t < 4; t += dt) life.think(dt, VISITOR, FACE, undefined, { blow: 0, stir: 0.8 })
    expect(life.flame.ended).toBeNull()
    expect(blowing(life, 0.9).least).toBe(0)
    expect(told).toEqual(['hand', 'dark'])
    expect(life.flame.ended).toBe('blown')
    for (let t = 0; t < 5; t += dt) life.think(dt, VISITOR, null)
    expect(told).toEqual(['hand', 'dark', 'flight'])
    for (let t = 0; t < 30; t += dt) life.think(dt, VISITOR, null)
    expect(told).toEqual(['hand', 'dark', 'flight', 'after'])
  })

  it('talk, laughter and our own sound put nothing out, in any step; a breath is answered in every one', () => {
    // MADE sounds through the real ear: what it gives is lived through at the face in every step.
    const listen = (make: (r: () => number) => Float32Array | null): { blow: number; stir: number }[] => {
      const r = seeded(31)
      const own = music(r, -24, 8.5)
      // After some seconds, when it knows how much of our own sound comes back.
      const late = new Float32Array(own.length)
      late.set(make(r) ?? [], 2.5 * RATE)
      const mic = gated(plus(late, own, -28))
      const sense = new BlowSense()
      sense.wanted = true
      const out: { blow: number; stir: number }[] = []
      for (let end = WINDOW; end < mic.length; end += RATE / 60) {
        const to = Math.floor(end)
        out.push({ blow: sense.hear(mic.subarray(to - WINDOW, to), RATE, dt, own.subarray(to - WINDOW, to)), stir: sense.stir })
      }
      return out
    }
    const sounds = { talk: listen(r => speech(r, -30, 5.5)), laughter: listen(r => laughing(r, -28, 5.5)), music: listen(() => null), breath: listen(r => whistled(r, -36, 1.2)) }
    for (const step of ['lamp', 'hand', 'wheel', 'choice', 'dark'] as const) for (const [name, heard] of Object.entries(sounds)) {
      const life = new Life(random())
      life.skip(step)
      for (let t = 0; t < 1; t += dt) life.think(dt, VISITOR, FACE)
      let least = 1
      for (const doing of heard) {
        // The beat of her wings in the dark step nearly puts it out, too.
        life.think(dt, VISITOR, FACE, undefined, doing)
        if (life.signs.gust < 0.05) least = Math.min(least, life.flame.alive)
      }
      if (name !== 'breath') expect.soft(life.flame.ended, `${step} ${name}`).toBeNull()
      else if (step === 'choice' || step === 'dark') expect.soft(life.flame.ended, `${step} ${name}`).toBe('blown')
      else {
        expect.soft(life.flame.ended, `${step} ${name}`).toBeNull()
        expect.soft(least, `${step} ${name}`).toBeLessThan(0.3)
      }
    }
  })

  it('also in the step of the choice, from its first moment', () => {
    const life = new Life(random())
    life.skip('choice')
    blowing(life, 0.9)
    expect(life.story.step).toBe('dark')
    expect(life.flame.ended).toBe('blown')
  })

  it('the ear listens fully only when the lamp is near the face, or when it is time', () => {
    const life = new Life(random())
    life.think(dt, VISITOR, null)
    expect(life.listens).toBe(false)
    expect(blowing(life, 2, 1, null).least).toBeGreaterThan(0.9)
    for (let t = 0; t < 1; t += dt) life.think(dt, VISITOR, FACE)
    expect(life.listens).toBe(true)
    life.skip('dark')
    expect(life.listens).toBe(true)
  })

  it('the flame says what to do, in its order, and nobody waits longer than 25 s', () => {
    const life = new Life(random())
    life.skip('dark')
    const seen: string[] = []
    const note = (what: string): void => { if (!seen.includes(what)) seen.push(what) }
    let [least, words, out, lies] = [1, -1, -1, 0]
    for (let t = 0; t < 30 && out < 0; t += dt) {
      life.think(dt, VISITOR, null)
      const { signs, flame, mind } = life
      if (signs.look === 'flame') {
        note('looks')
        expect(mind.look?.y).toBeCloseTo(life.lamp.y - LAMP.flame, 5)
      } else if (seen[0] === 'looks') note('back')
      if (signs.beats) note('beats')
      if (t < 8) { least = Math.min(least, flame.alive); lies = Math.max(lies, flame.lie) }
      if (seen.includes('beats') && t > 6 && t < 8 && flame.alive > 0.95) note('recovers')
      if (signs.words > 0.05 && words < 0) { words = t; note('words') }
      if (flame.alive <= 0) out = t
    }
    expect(seen).toEqual(['looks', 'back', 'beats', 'recovers', 'words'])
    expect(least).toBeLessThan(0.4)
    expect(lies).toBeGreaterThan(0.6)
    expect(words).toBeGreaterThan(7.5)
    expect(words).toBeLessThan(9)
    expect(out).toBeGreaterThan(18)
    expect(out).toBeLessThan(25)
  })

  it('near a face the flame leans away from it; the open wheel turned back brings her eyes to the visitor', () => {
    const life = new Life(random())
    life.skip('dark')
    const near = { x: VISITOR.x + 0.05, y: VISITOR.y - 0.1 + LAMP.flame, z: VISITOR.z - 0.3 }
    for (let t = 0; t < 2.2; t += dt) life.think(dt, VISITOR, near)
    expect(life.flame.lie).toBeGreaterThan(0.2)
    expect(life.flame.way.z).toBeLessThan(-0.9)
    const hand = emptyHand()
    let [least, looked] = [1, false]
    for (let t = 0; t < 3; t += dt) {
      const a = 2 - Math.min(1.8, t * 1.2)
      Object.assign(hand, { seen: true, tight: 0.35 })
      const [c, s] = [Math.cos(a) * WHEEL.radius, Math.sin(a) * WHEEL.radius]
      for (const k of ['x', 'y', 'z'] as const) hand.palm[k] = WHEEL[k] + AXES.right[k] * c + AXES.above[k] * s
      life.think(dt, VISITOR, near, undefined, { hands: [hand, null] })
      least = Math.min(least, life.roof.open)
      if (life.signs.look === 'visitor') looked = true
    }
    expect(least).toBeLessThan(0.96)
    expect(least).toBeGreaterThan(0.9)
    expect(looked).toBe(true)
  })

  it('goes out under breath, or under a hand; then it is black for some seconds, and the eyes come back', () => {
    for (const how of [{ blow: 1 }, { cupped: 1 }] as Doing[]) {
      const life = new Life(random())
      life.skip('dark')
      let out = 0
      for (let t = 0; t < 10 && life.flame.alive > 0; t += dt) { life.think(dt, VISITOR, null, undefined, how); out = t }
      expect(out).toBeLessThan(2.5)
      for (let t = 0; t < 2; t += dt) life.think(dt, VISITOR, null)
      expect(life.story.step).toBe('dark')
      expect(life.story.eyes).toBeLessThan(0.2)
      for (let t = 0; t < 3; t += dt) life.think(dt, VISITOR, null)
      expect(life.story.step).toBe('flight')
      for (let t = 0; t < 14; t += dt) life.think(dt, VISITOR, null)
      expect(life.story.eyes).toBeGreaterThan(0.85)
    }
  })
})

it('a trial can begin at every step', () => {
  for (const step of STEPS) {
    const life = new Life(random())
    life.skip(step)
    expect(life.story.step).toBe(step)
    const { told } = live(600, whole, life)
    expect(order(told)).toEqual(STEPS.slice(STEPS.indexOf(step) + 1))
  }
})

it('the lamp never goes through her when she stands beside the visitor, carried or let go anywhere', () => {
  const life = new Life(random())
  life.skip('hand')
  for (let t = 0; t < 8; t += dt) life.think(dt, VISITOR, null)
  const { lamp, mind } = life
  let nearest = Infinity
  const see = (): void => { nearest = Math.min(nearest, Math.hypot(lamp.x - mind.root.x, lamp.z - mind.root.z)) }
  for (let n = 0; n < 8; n++) {
    // Straight across her, then let go on the far side.
    for (let t = 0; t < 1.5; t += dt) { life.think(dt, VISITOR, { x: 0.4 - 0.75 * t, y: 1.6, z: 1.3 + 0.08 * n }); see() }
    expect(lamp.x).toBeLessThan(mind.root.x)
    for (let t = 0; t < 3; t += dt) { life.think(dt, VISITOR, null); see() }
    if (life.story.step !== 'hand') life.story.step = 'hand'
  }
  expect(nearest).toBeGreaterThan(HER_ROOM - 0.02)
  // And it finds its way home.
  for (let t = 0; t < 25; t += dt) life.think(dt, VISITOR, null)
  expect(lamp.speed).toBeLessThan(0.2)
})

it('goes on even if a part never answers', () => {
  const story = new Story()
  const told: StoryStep[] = []
  story.onStep = step => { told.push(step) }
  let t = 0
  // Only that she opened once is needed.
  for (; t < 600 && story.step !== 'after'; t += dt) story.update(dt, { open: t < 0.1, opening: true, high: false, arrived: false, resting: 0, roof: 0, worked: 0, alive: 1, blow: 0 })
  expect(told).toEqual(STEPS.slice(1))
  expect(t).toBeLessThan(TIMES.afterOpening + TIMES.comesAtMost + TIMES.handAtMost + TIMES.wheelAtMost + TIMES.choiceAtMost + TIMES.flameAtMost + TIMES.black + TIMES.flightAtMost + 1)
})
