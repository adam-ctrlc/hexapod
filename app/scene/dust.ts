import { drawOnCanvas } from './canvas-texture'
import { Particles } from './particles'

const COLOR = Float32Array.of(0.86, 0.79, 0.7)

/** A soft round spot. */
function drawPuff(context: CanvasRenderingContext2D): void {
  const { width, height } = context.canvas
  const middle = width / 2
  const fade = context.createRadialGradient(middle, middle, 0, middle, middle, middle)
  fade.addColorStop(0, 'rgba(255, 255, 255, 0.9)')
  fade.addColorStop(0.45, 'rgba(255, 255, 255, 0.4)')
  fade.addColorStop(1, 'rgba(255, 255, 255, 0)')
  context.fillStyle = fade
  context.fillRect(0, 0, width, height)
}

/** Small clouds where something heavy hits the floor. */
export class Dust extends Particles {
  constructor() {
    super({
      count: 96,
      lifetime: 0.75,
      picture: drawOnCanvas(64, 64, drawPuff),
      drag: 4.5,
      gravity: 0,
      startSize: 0.4,
      endSize: 1.5,
    })
  }

  /** Dust shoots out to all sides. `strength` goes from 0 to 1. */
  puff(x: number, y: number, z: number, strength: number): void {
    const count = 2 + Math.round(strength * 7)
    const turn = Math.random() * Math.PI * 2
    const reach = 0.6 + strength * 2

    for (let index = 0; index < count; index += 1) {
      const angle = turn + (index / count) * Math.PI * 2
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      const speed = (6 + Math.random() * 8) * (0.5 + strength)

      this.emit(
        {
          x: x + cos * reach,
          y: y + 0.5,
          z: z + sin * reach,
          speedX: cos * speed,
          speedY: 1.5 + Math.random() * 3 * strength,
          speedZ: sin * speed,
          size: (2.6 + Math.random() * 2.4) * (0.5 + strength),
          alpha: 0.35 + strength * 0.4,
        },
        COLOR,
      )
    }
  }
}
