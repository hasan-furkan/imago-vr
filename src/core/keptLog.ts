/**
 * Log lines that wait until the computer can be reached. They are kept outside the page as well, so that
 * a page that is closed or crashes loses nothing: the next one sends what is left. Knows nothing of what
 * the lines say, only which of them matter most.
 */
export interface Shelf {
  readonly length: number
  key(index: number): string | null
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const KEPT = {
  /** The busiest minute so far had 168 lines of 101 letters: this is room for 20 of them, three times over. */
  lines: 10_000,
  letters: 1_500_000,
  /** The computer is asked again after this long (ms), also when nothing new has happened. */
  again: 5000,
} as const

const LINE = 'imago-log:'
const LOST = 'imago-log-lost'
interface Waiting { n: number; line: string; matters: boolean }

export class KeptLog {
  private readonly waiting: Waiting[] = []
  private letters = 0
  private next = 0
  private lost = 0
  private sending = false
  private timer: ReturnType<typeof setTimeout> | null = null

  /** `post` says whether the computer has taken the line; it may also throw. */
  constructor(private readonly shelf: Shelf | null, private readonly post: (line: string) => Promise<boolean>, private readonly limits: { lines: number; letters: number; again: number } = KEPT) {
    this.load()
  }

  get length(): number { return this.waiting.length }

  private load(): void {
    const { shelf } = this
    if (!shelf) return
    try {
      this.lost = Number(shelf.getItem(LOST)) || 0
      for (let i = 0; i < shelf.length; i++) {
        const key = shelf.key(i)
        if (!key?.startsWith(LINE)) continue
        const kept = shelf.getItem(key) ?? ''
        this.waiting.push({ n: Number(key.slice(LINE.length)), line: kept.slice(1), matters: kept.startsWith('!') })
      }
    } catch { /* Storage is blocked: the lines live as long as the page. */ }
    this.waiting.sort((a, b) => a.n - b.n)
    for (const { n, line } of this.waiting) {
      this.letters += line.length
      this.next = Math.max(this.next, n + 1)
    }
  }

  /** `matters`: thrown away last, when there is no more room. */
  add(line: string, matters = false): void {
    const one = { n: this.next++, line, matters }
    this.waiting.push(one)
    this.letters += line.length
    while (this.waiting.length > 1 && (this.waiting.length > this.limits.lines || this.letters > this.limits.letters)) this.drop()
    if (!this.keep(one)) {
      // The device gives less room than expected.
      for (let i = 0; i < 100 && this.waiting.length > 1; i++) this.drop()
      this.keep(one)
    }
    if (!this.timer) void this.send()
  }

  private keep({ n, line, matters }: Waiting): boolean {
    try {
      this.shelf?.setItem(LINE + n, (matters ? '!' : '.') + line)
      return true
    } catch {
      return false
    }
  }

  private forget(index: number): void {
    const [gone] = this.waiting.splice(index, 1)
    if (!gone) return
    this.letters -= gone.line.length
    try { this.shelf?.removeItem(LINE + gone.n) } catch { /* as above */ }
  }

  private drop(): void {
    const i = this.waiting.findIndex(one => !one.matters)
    // The newest one is what is being added.
    this.forget(i < 0 || i === this.waiting.length - 1 ? 0 : i)
    this.count(this.lost + 1)
  }

  private count(lost: number): void {
    this.lost = lost
    try {
      if (lost) this.shelf?.setItem(LOST, String(lost))
      else this.shelf?.removeItem(LOST)
    } catch { /* as above */ }
  }

  /** Sends what waits, the oldest first. If the computer is away it is asked again later, without end. */
  async send(): Promise<void> {
    if (this.sending) return
    this.sending = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    try {
      if (this.lost) {
        const { lost } = this
        if (!await this.post(JSON.stringify({ event: 'log-dropped', at: new Date().toISOString(), lines: lost }))) throw new Error('away')
        this.count(this.lost - lost)
      }
      for (let first = this.waiting[0]; first; first = this.waiting[0]) {
        if (!await this.post(first.line)) throw new Error('away')
        // It may have been dropped meanwhile.
        const i = this.waiting.indexOf(first)
        if (i >= 0) this.forget(i)
      }
    } catch {
      this.timer = setTimeout(() => { void this.send() }, this.limits.again)
    } finally {
      this.sending = false
    }
  }
}
