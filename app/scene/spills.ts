import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  Vector4,
} from 'three'

import type { Leg, RobotSim } from '~/sim/robot-sim'
import { spillEdge } from '~/sim/spills'
import type { Spill, SpillKind } from '~/sim/spills'
import type { Terrain } from '~/sim/terrain'

import { drawOnCanvas } from './canvas-texture'
import { Particles } from './particles'

interface Liquid {
  readonly color: string
  readonly opacity: number
  /** Red, green and blue of its drops, from 0 to 1. */
  readonly drops: Float32Array
}

const LIQUIDS: Readonly<Record<SpillKind, Liquid>> = {
  water: { color: '#1c2a31', opacity: 0.36, drops: Float32Array.of(0.85, 0.93, 1) },
  juice: { color: '#e8860f', opacity: 0.8, drops: Float32Array.of(1, 0.6, 0.15) },
  milk: { color: '#f6f3ea', opacity: 0.96, drops: Float32Array.of(1, 0.98, 0.94) },
  oil: { color: '#0b0a0c', opacity: 0.93, drops: Float32Array.of(0.08, 0.07, 0.08) },
}

/** Shape of a puddle from its middle to its edge: share of the radius, and height in cm. */
const PROFILE = Float32Array.of(0, 0.26, 0.5, 0.26, 0.82, 0.25, 0.92, 0.22, 0.97, 0.15, 1, 0.03)
const EDGE_POINTS = 120

const RING_COUNT = 10
const RING_SECONDS = 1.7

const PRINT_COUNT = 220
const PRINT_SECONDS = 9
/** A foot leaves this many prints after it steps out of a puddle. */
const PRINTS_PER_BATH = 5
/** A wheel leaves a print every time it has rolled this far, in cm. */
const WHEEL_PRINT_LENGTH = 2.4

/** Reused for every print, so drying makes no garbage. */
const SCALE = new Vector3()

const RIPPLE_SHADER = /* glsl */ `
  #include <normal_fragment_maps>

  for (int ring = 0; ring < ${RING_COUNT}; ring++) {
    vec4 wave = uRings[ring];
    vec2 offset = vSpill - wave.xy;
    float distance = length(offset);
    float front = distance - wave.z * 24.0;
    float slope = sin(front * 1.9) * exp(-front * front * 0.09) * wave.w * exp(-wave.z * 2.4);
    vec2 push = offset / max(distance, 0.01) * slope;
    normal = normalize(normal + (viewMatrix * vec4(push.x, 0.0, push.y, 0.0)).xyz);
  }
`

/** Light that bounces off the surface must not fade with the liquid's own color. */
const SHINE_SHADER = /* glsl */ `
  float shine = clamp(max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b)), 0.0, 1.0);
  float cover = mix(diffuseColor.a, 1.0, shine);
  outgoingLight = (totalDiffuse * diffuseColor.a + totalSpecular) / cover;
  diffuseColor.a = cover;
  #include <opaque_fragment>
`

/** A flat drop with a rounded edge, so its rim catches the light. */
function spillGeometry(spill: Spill): BufferGeometry {
  const rings = PROFILE.length / 2
  const positions = new Float32Array(rings * EDGE_POINTS * 3)
  const indices = new Uint16Array((rings - 1) * EDGE_POINTS * 6)

  for (let point = 0; point < EDGE_POINTS; point += 1) {
    const angle = (point / EDGE_POINTS) * Math.PI * 2
    const edge = spillEdge(spill, angle)

    for (let ring = 0; ring < rings; ring += 1) {
      const reach = edge * (PROFILE[ring * 2] ?? 0)
      const at = (ring * EDGE_POINTS + point) * 3
      positions[at] = Math.cos(angle) * reach
      positions[at + 1] = PROFILE[ring * 2 + 1] ?? 0
      positions[at + 2] = Math.sin(angle) * reach
    }
  }

  let next = 0

  for (let ring = 0; ring < rings - 1; ring += 1) {
    for (let point = 0; point < EDGE_POINTS; point += 1) {
      const inner = ring * EDGE_POINTS + point
      const innerNext = ring * EDGE_POINTS + ((point + 1) % EDGE_POINTS)
      indices.set([inner, innerNext, inner + EDGE_POINTS], next)
      indices.set([innerNext, innerNext + EDGE_POINTS, inner + EDGE_POINTS], next + 3)
      next += 6
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setIndex(new BufferAttribute(indices, 1))
  geometry.computeVertexNormals()

  return geometry
}

/** What a foot brings along from a puddle. */
interface FootTrail {
  wasUp: boolean
  kind: SpillKind
  printsLeft: number
  x: number
  z: number
}

/** The puddles, with everything that feet do to them: rings, drops and wet prints. */
export class Spills {
  readonly root = new Group()

  private readonly pools = new Group()
  private readonly rings = {
    value: Array.from({ length: RING_COUNT }, () => new Vector4(0, 0, RING_SECONDS, 0)),
  }
  private readonly materials: Readonly<Record<SpillKind, MeshStandardMaterial>>
  private readonly drops = new Particles({
    count: 160,
    lifetime: 0.6,
    picture: drawOnCanvas(32, 32, (context) => {
      context.fillStyle = '#ffffff'
      context.beginPath()
      context.arc(16, 16, 13, 0, Math.PI * 2)
      context.fill()
    }),
    drag: 0.4,
    gravity: 420,
    startSize: 1,
    endSize: 0.7,
  })

  private readonly prints: InstancedMesh
  private readonly printAges = new Float32Array(PRINT_COUNT).fill(PRINT_SECONDS)
  /** x, y, z, heading, width and length of every print. */
  private readonly printPlaces = new Float32Array(PRINT_COUNT * 6)
  private readonly printColor = new Color()
  private readonly matrix = new Matrix4()
  private readonly trails = new Map<Leg, FootTrail>()
  private nextRing = 0
  private liveRings = 0
  private nextPrint = 0
  private livePrints = 0

  constructor() {
    this.materials = {
      water: this.createMaterial('water'),
      juice: this.createMaterial('juice'),
      milk: this.createMaterial('milk'),
      oil: this.createMaterial('oil'),
    }

    const print = new CircleGeometry(1, 18).rotateX(-Math.PI / 2)
    this.prints = new InstancedMesh(
      print,
      new MeshStandardMaterial({
        roughness: 0.12,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
      PRINT_COUNT,
    )
    this.prints.instanceMatrix.setUsage(DynamicDrawUsage)
    this.prints.frustumCulled = false
    this.prints.receiveShadow = true
    this.root.add(this.pools, this.prints, this.drops.points)
    this.clear()
  }

  /** True while a ring, a drop or a wet print still changes. */
  get active(): boolean {
    return this.liveRings > 0 || this.livePrints > 0 || this.drops.active
  }

  setSpills(spills: readonly Spill[]): void {
    for (const pool of this.pools.children) {
      if (pool instanceof Mesh) {
        pool.geometry.dispose()
      }
    }

    this.pools.clear()

    for (const spill of spills) {
      const pool = new Mesh(spillGeometry(spill), this.materials[spill.kind])
      pool.position.set(spill.x, 0.04, spill.z)
      pool.receiveShadow = true
      this.pools.add(pool)
    }

    this.clear()
  }

  /** Watches the feet of the robots that move. `calm` leaves out the drops. */
  step(dt: number, robots: readonly RobotSim[], terrain: Terrain, calm: boolean): void {
    if (this.pools.children.length > 0) {
      for (const sim of robots) {
        if (sim.active) {
          this.follow(sim, terrain, calm)
        }
      }
    }

    this.drops.step(dt)
    this.spreadRings(dt)
    this.dryPrints(dt)
  }

  private clear(): void {
    this.trails.clear()
    this.printAges.fill(PRINT_SECONDS)
    this.livePrints = 0
    this.prints.count = 0
    this.liveRings = 0

    for (const ring of this.rings.value) {
      ring.set(0, 0, RING_SECONDS, 0)
    }
  }

  private follow(sim: RobotSim, terrain: Terrain, calm: boolean): void {
    const { wheels, footRadius, mass } = sim.spec

    for (const leg of sim.legs) {
      const isUp = leg.swing >= 0
      const { x, z } = leg.foot
      let trail = this.trails.get(leg)

      if (!trail) {
        trail = { wasUp: isUp, kind: 'water', printsLeft: 0, x, z }
        this.trails.set(leg, trail)
      }

      const travel = Math.hypot(x - trail.x, z - trail.z)
      const touches = wheels ? travel > WHEEL_PRINT_LENGTH : trail.wasUp && !isUp
      trail.wasUp = isUp

      if (!touches) {
        continue
      }

      trail.x = x
      trail.z = z

      if (leg.spill) {
        trail.kind = leg.spill
        trail.printsLeft = wheels ? PRINTS_PER_BATH * 8 : PRINTS_PER_BATH
        this.splash(leg, Math.min(1, 0.25 + Math.sqrt(mass) * 0.22), sim, calm)
      } else if (trail.printsLeft > 0) {
        const fullPrints = wheels ? PRINTS_PER_BATH * 8 : PRINTS_PER_BATH
        const share = trail.printsLeft / fullPrints
        const height = leg.foot.y - footRadius
        trail.printsLeft -= 1

        // A print lies flat, so slopes and edges get none.
        if (Math.abs(terrain.heightAt(x + 1, z) - terrain.heightAt(x - 1, z)) < 0.01) {
          const width = footRadius * (wheels ? 0.5 : 1.25) * (0.55 + share * 0.45)
          const length = wheels ? WHEEL_PRINT_LENGTH * 0.7 : width
          this.addPrint(x, height + 0.05, z, sim.heading + leg.steer, width, length, trail.kind)
        }
      }
    }
  }

  private splash({ foot, spill }: Leg, strength: number, sim: RobotSim, calm: boolean): void {
    const ring = this.rings.value[this.nextRing]
    ring?.set(foot.x, foot.z, 0, 0.35 + strength * 0.4)
    this.nextRing = (this.nextRing + 1) % RING_COUNT
    this.liveRings = RING_COUNT

    if (calm || !spill) {
      return
    }

    const { drops } = LIQUIDS[spill]
    const count = Math.round((sim.spec.wheels ? 3 : 7) + strength * 9)
    const reach = sim.spec.footRadius
    const turn = Math.random() * Math.PI * 2

    for (let index = 0; index < count; index += 1) {
      const angle = turn + (index / count) * Math.PI * 2 + Math.random() * 0.4
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      const speed = (12 + Math.random() * 22) * (0.6 + strength)

      this.drops.emit(
        {
          x: foot.x + cos * reach,
          y: 0.4,
          z: foot.z + sin * reach,
          speedX: cos * speed,
          speedY: (35 + Math.random() * 45) * (0.6 + strength * 0.7),
          speedZ: sin * speed,
          size: 0.35 + Math.random() * 0.6,
          alpha: 0.9,
        },
        drops,
      )
    }
  }

  private addPrint(
    x: number,
    y: number,
    z: number,
    heading: number,
    width: number,
    length: number,
    kind: SpillKind,
  ): void {
    const slot = this.nextPrint
    const at = slot * 6
    this.printPlaces[at] = x
    this.printPlaces[at + 1] = y
    this.printPlaces[at + 2] = z
    this.printPlaces[at + 3] = heading
    this.printPlaces[at + 4] = width
    this.printPlaces[at + 5] = length
    this.printAges[slot] = 0
    this.nextPrint = (slot + 1) % PRINT_COUNT
    this.livePrints += 1
    // Water has no color of its own. It only makes the wood darker.
    this.prints.setColorAt(
      slot,
      this.printColor.set(kind === 'water' ? '#1d130c' : LIQUIDS[kind].color),
    )

    if (this.prints.instanceColor) {
      this.prints.instanceColor.needsUpdate = true
    }
  }

  private spreadRings(dt: number): void {
    if (this.liveRings === 0) {
      return
    }

    this.liveRings = 0

    for (const ring of this.rings.value) {
      ring.z = Math.min(RING_SECONDS, ring.z + dt)

      if (ring.z < RING_SECONDS) {
        this.liveRings += 1
      } else {
        ring.w = 0
      }
    }
  }

  /** Prints dry from their edge, so they get smaller. */
  private dryPrints(dt: number): void {
    if (this.livePrints === 0) {
      return
    }

    let alive = 0

    for (let slot = 0; slot < PRINT_COUNT; slot += 1) {
      const age = (this.printAges[slot] ?? PRINT_SECONDS) + dt
      this.printAges[slot] = age
      const at = slot * 6
      const left = Math.min(1, Math.max(0, (1 - age / PRINT_SECONDS) * 2))
      const width = (this.printPlaces[at + 4] ?? 0) * left
      const length = (this.printPlaces[at + 5] ?? 0) * (0.4 + left * 0.6) * Math.sign(left)
      alive += Number(left > 0)

      this.matrix.makeRotationY(this.printPlaces[at + 3] ?? 0)
      this.matrix.scale(SCALE.set(length, 1, width))
      this.matrix.setPosition(
        this.printPlaces[at] ?? 0,
        this.printPlaces[at + 1] ?? 0,
        this.printPlaces[at + 2] ?? 0,
      )
      this.prints.setMatrixAt(slot, this.matrix)
    }

    this.livePrints = alive
    this.prints.count = PRINT_COUNT
    this.prints.instanceMatrix.needsUpdate = true
  }

  private createMaterial(kind: SpillKind): MeshStandardMaterial {
    const { color, opacity } = LIQUIDS[kind]
    const material = new MeshStandardMaterial({
      color,
      opacity,
      transparent: true,
      roughness: kind === 'milk' ? 0.14 : 0.05,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      envMapIntensity: 1.7,
    })

    material.onBeforeCompile = (shader) => {
      shader.uniforms.uRings = this.rings
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vSpill;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvSpill = (modelMatrix * vec4(transformed, 1.0)).xz;',
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec2 vSpill;\nuniform vec4 uRings[${RING_COUNT}];`,
        )
        .replace('#include <normal_fragment_maps>', RIPPLE_SHADER)
        .replace('#include <opaque_fragment>', SHINE_SHADER)
    }

    return material
  }
}
