/** One picture at 72 in a second, with a little patience for clocks that are not exact. */
const DUE = 1 / 72 * 1.3
export const STRAIN = {
  /** So many pictures are looked at together: about three seconds. */
  window: 216,
  /** So many of them late: not one long picture, but a headset that does not keep up. */
  late: 0.15,
  /** A visit begins unevenly: that is not counted (pictures). */
  first: 288,
} as const

/** Notices that pictures come late again and again. Says so once. */
export class Strain {
  private readonly late = new Uint8Array(STRAIN.window)
  private count = 0
  private sum = 0
  found = false

  /** Returns true in the one picture in which it is clear. */
  frame(dt: number): boolean {
    // Headset taken off, or a menu: no picture at all.
    if (this.found || dt <= 0 || dt > 0.5) return false
    this.count++
    if (this.count <= STRAIN.first) return false
    const i = this.count % STRAIN.window
    const now = dt > DUE ? 1 : 0
    this.sum += now - (this.late[i] as number)
    this.late[i] = now
    this.found = this.sum >= STRAIN.window * STRAIN.late
    return this.found
  }
}
