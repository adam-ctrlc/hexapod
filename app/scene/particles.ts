import { BufferAttribute, BufferGeometry, Points, PointsMaterial } from 'three'
import type { Texture } from 'three'

export interface ParticleOptions {
  readonly count: number
  /** Seconds until a particle is gone. */
  readonly lifetime: number
  readonly picture: Texture
  /** How fast the air slows particles down, per second. */
  readonly drag: number
  /** cm/s² */
  readonly gravity: number
  /** Size at the start and at the end, as a share of the full size. */
  readonly startSize: number
  readonly endSize: number
}

export interface ParticleStart {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly speedX: number
  readonly speedY: number
  readonly speedZ: number
  /** cm */
  readonly size: number
  readonly alpha: number
}

/** Many small soft spots that fly and fade out. All of them draw in one call. */
export class Particles {
  readonly points: Points

  private readonly geometry = new BufferGeometry()
  private readonly positions: Float32Array
  private readonly velocities: Float32Array
  /** Red, green, blue and alpha of every particle. */
  private readonly colors: Float32Array
  private readonly alphas: Float32Array
  private readonly sizes: Float32Array
  private readonly fullSizes: Float32Array
  /** Seconds since each particle started. */
  private readonly ages: Float32Array
  private next = 0
  private alive = 0

  constructor(private readonly options: ParticleOptions) {
    const { count, lifetime, picture } = options
    this.positions = new Float32Array(count * 3)
    this.velocities = new Float32Array(count * 3)
    this.colors = new Float32Array(count * 4)
    this.alphas = new Float32Array(count)
    this.sizes = new Float32Array(count)
    this.fullSizes = new Float32Array(count)
    this.ages = new Float32Array(count).fill(lifetime)

    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3))
    this.geometry.setAttribute('color', new BufferAttribute(this.colors, 4))
    this.geometry.setAttribute('aSize', new BufferAttribute(this.sizes, 1))

    const material = new PointsMaterial({
      map: picture,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
    })
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aSize;')
        // The projection knows the lens angle, so the size is in cm like everything else.
        .replace('gl_PointSize = size;', 'gl_PointSize = aSize * projectionMatrix[1][1];')
    }

    this.points = new Points(this.geometry, material)
    this.points.frustumCulled = false
    this.points.visible = false
  }

  /** True while any particle is in the air. */
  get active(): boolean {
    return this.alive > 0
  }

  /** `color` holds red, green and blue from 0 to 1. */
  emit(start: ParticleStart, color: Float32Array): void {
    const slot = this.next
    this.positions[slot * 3] = start.x
    this.positions[slot * 3 + 1] = start.y
    this.positions[slot * 3 + 2] = start.z
    this.velocities[slot * 3] = start.speedX
    this.velocities[slot * 3 + 1] = start.speedY
    this.velocities[slot * 3 + 2] = start.speedZ
    this.colors.set(color, slot * 4)
    this.alphas[slot] = start.alpha
    this.fullSizes[slot] = start.size
    this.ages[slot] = 0
    this.next = (slot + 1) % this.options.count
    this.alive += 1
  }

  step(dt: number): void {
    if (this.alive === 0) {
      return
    }

    const { count, lifetime, drag, gravity, startSize, endSize } = this.options
    const keep = Math.exp(-drag * dt)
    let alive = 0

    for (let index = 0; index < count; index += 1) {
      const age = (this.ages[index] ?? lifetime) + dt
      this.ages[index] = age

      if (age >= lifetime) {
        this.sizes[index] = 0
        continue
      }

      alive += 1
      this.velocities[index * 3 + 1] = (this.velocities[index * 3 + 1] ?? 0) - gravity * dt

      for (let axis = index * 3; axis < index * 3 + 3; axis += 1) {
        const velocity = (this.velocities[axis] ?? 0) * keep
        this.velocities[axis] = velocity
        this.positions[axis] = (this.positions[axis] ?? 0) + velocity * dt
      }

      const share = age / lifetime
      const size = startSize + (endSize - startSize) * Math.sqrt(share)
      this.sizes[index] = (this.fullSizes[index] ?? 0) * size
      this.colors[index * 4 + 3] = (this.alphas[index] ?? 0) * (1 - share) * (1 - share * 0.5)
    }

    this.alive = alive
    this.points.visible = alive > 0

    for (const name of ['position', 'color', 'aSize']) {
      this.geometry.getAttribute(name).needsUpdate = true
    }
  }
}
