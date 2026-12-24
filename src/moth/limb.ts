/** A value that follows another like a limb does: with weight, almost without swinging over. */
export class Limb {
  speed = 0
  constructor(public value: number, private readonly stiff: number, private readonly damping = 0.85) {}
  follow(goal: number, dt: number, stiff = this.stiff): number {
    const steps = Math.max(1, Math.ceil(dt * 120))
    const h = dt / steps
    for (let i = 0; i < steps; i++) {
      this.speed += ((goal - this.value) * stiff * stiff - 2 * this.damping * stiff * this.speed) * h
      this.value += this.speed * h
    }
    return this.value
  }
}
