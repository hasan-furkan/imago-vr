/** Her heart in the controllers: two short, weak pulses, the second one weaker. Bare hands have nothing that could move. */
export class HeartPulse {
  private beats = 0
  private second = -1

  /** `beats`: `sound.beats`. Returns how strong a pulse must begin now, or 0. `resting`: how long the foot has lain (s). */
  update(dt: number, beats: number, resting: number): number {
    if (this.second > 0) {
      this.second -= dt
      if (this.second <= 0 && resting > 0) return 0.10
    }
    if (beats === this.beats) return 0
    this.beats = beats
    this.second = 0.235
    return resting > 0 ? 0.22 : 0
  }

  /** Gives it to the controller of the hand that she touches. */
  static give(source: XRInputSource | undefined, strength: number): void {
    const actuator = source?.gamepad?.hapticActuators?.[0] as { pulse?: (strength: number, ms: number) => Promise<boolean> } | undefined
    if (strength > 0) void actuator?.pulse?.(strength, 45).catch(() => undefined)
  }
}
