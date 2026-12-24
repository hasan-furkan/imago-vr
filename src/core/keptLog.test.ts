import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KEPT, KeptLog, type Shelf } from './keptLog'

/** What outlives a page: every `new KeptLog` on the same shelf is the page opened again. */
class Device implements Shelf {
  readonly items = new Map<string, string>()
  room = Infinity
  get length(): number { return this.items.size }
  key(i: number): string | null { return [...this.items.keys()][i] ?? null }
  getItem(key: string): string | null { return this.items.get(key) ?? null }
  setItem(key: string, value: string): void {
    if (!this.items.has(key) && this.items.size >= this.room) throw new Error('QuotaExceededError')
    this.items.set(key, value)
  }
  removeItem(key: string): void { this.items.delete(key) }
}

let device: Device
let computer: string[]
let cable: boolean
const post = (line: string): Promise<boolean> => {
  if (!cable) return Promise.reject(new Error('Failed to fetch'))
  computer.push(line)
  return Promise.resolve(true)
}
beforeEach(() => {
  vi.useFakeTimers()
  device = new Device()
  computer = []
  cable = false
})
afterEach(() => { vi.useRealTimers() })

describe('log lines that wait for the computer', () => {
  it('outlive a page that crashes, and the next page sends them in their order', async () => {
    const page = new KeptLog(device, post)
    for (let i = 0; i < 30; i++) page.add(`line ${i}`)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(computer).toEqual([])
    // The page is gone without a word. The cable is back.
    vi.clearAllTimers()
    cable = true
    const next = new KeptLog(device, post)
    next.add('page')
    await vi.advanceTimersByTimeAsync(0)
    expect(computer).toEqual([...Array.from({ length: 30 }, (_, i) => `line ${i}`), 'page'])
    expect(device.items.size).toBe(0)
  })

  it('go by themselves when the computer is back, also if nothing more happens on the open page', async () => {
    const page = new KeptLog(device, post)
    page.add('session-end')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(page.length).toBe(1)
    cable = true
    await vi.advanceTimersByTimeAsync(KEPT.again)
    expect(computer).toEqual(['session-end'])
  })

  it('a busy visit of 20 minutes finds room', async () => {
    const page = new KeptLog(device, post)
    for (let i = 0; i < 20 * 250; i++) page.add('x'.repeat(130))
    expect(page.length).toBe(5000)
    cable = true
    await vi.advanceTimersByTimeAsync(KEPT.again)
    expect(computer.length).toBe(5000)
  })

  it('what had no room is counted and told, and what matters goes last', async () => {
    const page = new KeptLog(device, post, { ...KEPT, lines: 5 })
    page.add('session-start', true)
    for (let i = 0; i < 10; i++) page.add(`line ${i}`)
    vi.clearAllTimers()
    cable = true
    void new KeptLog(device, post).send()
    await vi.advanceTimersByTimeAsync(0)
    expect(JSON.parse(computer[0] ?? '')).toMatchObject({ event: 'log-dropped', lines: 6 })
    expect(computer.slice(1)).toEqual(['session-start', 'line 6', 'line 7', 'line 8', 'line 9'])
    expect(device.items.size).toBe(0)
  })

  it('a device with little room, or none, does not stop the page', async () => {
    device.room = 50
    const page = new KeptLog(device, post)
    for (let i = 0; i < 80; i++) page.add(`line ${i}`)
    const blocked = new KeptLog(null, post)
    blocked.add('alone')
    cable = true
    await vi.advanceTimersByTimeAsync(KEPT.again)
    expect(computer).toContain('line 79')
    expect(computer).toContain('alone')
  })

  it('a line that the computer did not take is sent again', async () => {
    let refuse = true
    const page = new KeptLog(device, line => { if (!refuse) computer.push(line); return Promise.resolve(!refuse) })
    page.add('a')
    await vi.advanceTimersByTimeAsync(10)
    refuse = false
    await vi.advanceTimersByTimeAsync(KEPT.again)
    expect(computer).toEqual(['a'])
  })
})
