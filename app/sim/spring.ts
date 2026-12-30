/**
 * A value that follows its target like a weight on a spring. The motion is solved exactly, so it
 * stays stable at any frame rate.
 */
export class Spring {
  value = 0
  /** Change of the value per second. */
  speed = 0

  /**
   * `frequency` is in radians per second. A `damping` close to 1 stops without swinging past
   * the target. It must be below 1.
   */
  constructor(
    private readonly frequency: number,
    private readonly damping: number,
  ) {}

  reset(value = 0): void {
    this.value = value
    this.speed = 0
  }

  /** `strength` below 1 makes the spring pull less, so the value follows more slowly. */
  step(target: number, dt: number, strength = 1): void {
    const { damping, speed } = this
    const frequency = this.frequency * strength
    const decay = damping * frequency
    const ring = frequency * Math.sqrt(1 - damping * damping)
    const fade = Math.exp(-decay * dt)
    const cos = Math.cos(ring * dt)
    const sin = Math.sin(ring * dt)
    const offset = this.value - target

    this.value = target + fade * (offset * cos + ((speed + decay * offset) / ring) * sin)
    this.speed =
      fade * (speed * cos - ((decay * speed + frequency * frequency * offset) / ring) * sin)
  }

  isAt(target: number, tolerance: number): boolean {
    return Math.abs(this.value - target) < tolerance && Math.abs(this.speed) < tolerance * 10
  }
}
