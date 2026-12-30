import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DynamicDrawUsage,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three'

const STRAND_COUNT = 3
const STRAND_RADIUS = 0.105
const STRAND_SPACING = 0.2
const SEGMENTS = 40
const SIDES = 7

/** One more ring at each end shrinks to a point and closes the wire. */
const RINGS = SEGMENTS + 3
/** A direction with less than this (squared) length along the floor counts as straight up. */
export const STEEP = 0.15

/** How fast a ribbon turns flat, per ring. */
const FLATTEN = 0.3

const VERTICES_PER_CABLE = STRAND_COUNT * RINGS * SIDES

const SIDE_COS = Float64Array.from({ length: SIDES }, (_, side) =>
  Math.cos((side * Math.PI * 2) / SIDES),
)
const SIDE_SIN = Float64Array.from({ length: SIDES }, (_, side) =>
  Math.sin((side * Math.PI * 2) / SIDES),
)

/**
 * All servo cables in one mesh. Each is a flat ribbon of three wires along a smooth curve.
 * Moving the curve's points and calling `update` bends the ribbon.
 */
export class CableBundle {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>

  private readonly radius: number
  private readonly spacing: number
  private readonly curves: readonly CatmullRomCurve3[]
  private readonly positions: Float32Array
  private readonly normals: Float32Array
  private readonly positionAttribute: BufferAttribute
  private readonly normalAttribute: BufferAttribute
  private readonly fineIndex: BufferAttribute
  private readonly coarseIndex: BufferAttribute

  private readonly center = new Vector3()
  private readonly next = new Vector3()
  private readonly tangent = new Vector3()
  private readonly side = new Vector3()
  private readonly up = new Vector3()

  /** Each cable is the list of points that its curve passes through. */
  constructor(
    cables: readonly Vector3[][],
    private readonly strandColors: readonly [string, string, string],
    scale: number,
  ) {
    this.radius = STRAND_RADIUS * scale
    this.spacing = STRAND_SPACING * scale
    this.curves = cables.map((points) => new CatmullRomCurve3(points, false, 'centripetal'))

    const vertexCount = cables.length * VERTICES_PER_CABLE
    this.positions = new Float32Array(vertexCount * 3)
    this.normals = new Float32Array(vertexCount * 3)
    this.positionAttribute = new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage)
    this.normalAttribute = new BufferAttribute(this.normals, 3).setUsage(DynamicDrawUsage)

    this.fineIndex = new BufferAttribute(this.createIndices(cables.length, vertexCount, 1), 1)
    this.coarseIndex = new BufferAttribute(this.createIndices(cables.length, vertexCount, 2), 1)

    const geometry = new BufferGeometry()
    geometry.setAttribute('position', this.positionAttribute)
    geometry.setAttribute('normal', this.normalAttribute)
    geometry.setAttribute('color', new BufferAttribute(this.createColors(vertexCount), 3))
    geometry.setIndex(this.coarseIndex)

    this.mesh = new Mesh(
      geometry,
      new MeshStandardMaterial({ vertexColors: true, roughness: 0.58 }),
    )
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
    // The shape changes every frame, so its first bounding sphere would soon be wrong.
    this.mesh.frustumCulled = false
  }

  /** From far away, every second ring is enough. */
  setFine(isFine: boolean): void {
    this.mesh.geometry.setIndex(isFine ? this.fineIndex : this.coarseIndex)
  }

  update(): void {
    let offset = 0

    for (const curve of this.curves) {
      offset = this.writeCable(curve, offset)
    }

    this.positionAttribute.needsUpdate = true
    this.normalAttribute.needsUpdate = true
  }

  private writeCable(curve: CatmullRomCurve3, start: number): number {
    const strandStride = RINGS * SIDES * 3
    curve.getPoint(0, this.center)
    this.side.set(0, 0, 0)

    for (let ring = 0; ring < RINGS; ring += 1) {
      const isEnd = ring === 0 || ring === RINGS - 1
      const radius = isEnd ? 0 : this.radius

      // The first two rings share a point, and so do the last two.
      if (ring > 0 && ring <= SEGMENTS) {
        curve.getPoint(ring / SEGMENTS, this.next)
        this.tangent.subVectors(this.next, this.center).normalize()
      } else if (ring === 0) {
        curve.getPoint(1 / SEGMENTS, this.next)
        this.tangent.subVectors(this.next, this.center).normalize()
        this.next.copy(this.center)
      }

      this.updateFrame()

      for (let strand = 0; strand < STRAND_COUNT; strand += 1) {
        const shift = (strand - 1) * this.spacing
        let write = start + strand * strandStride + ring * SIDES * 3

        for (let side = 0; side < SIDES; side += 1) {
          const cos = SIDE_COS[side] ?? 0
          const sin = SIDE_SIN[side] ?? 0
          const normalX = this.side.x * cos + this.up.x * sin
          const normalY = this.side.y * cos + this.up.y * sin
          const normalZ = this.side.z * cos + this.up.z * sin

          this.normals[write] = normalX
          this.normals[write + 1] = normalY
          this.normals[write + 2] = normalZ
          this.positions[write] = this.center.x + this.side.x * shift + normalX * radius
          this.positions[write + 1] = this.center.y + this.side.y * shift + normalY * radius
          this.positions[write + 2] = this.center.z + this.side.z * shift + normalZ * radius
          write += 3
        }
      }

      this.center.copy(this.next)
    }

    return start + strandStride * STRAND_COUNT
  }

  /** Carries the ribbon's direction from ring to ring, so it never flips over. */
  private updateFrame(): void {
    if (this.side.lengthSq() === 0) {
      this.side.set(-this.tangent.z, 0, this.tangent.x)

      if (this.side.lengthSq() < STEEP) {
        // A cable that starts straight up has its wires side by side along z.
        this.side.set(0, 0, 1)
      }
    }

    // The ribbon slowly turns flat. Without this, it folds up where it bends along its wide side.
    const { x, z } = this.tangent
    const flatness = this.side.x * -z + this.side.z * x < 0 ? -FLATTEN : FLATTEN
    this.side.x -= z * flatness
    this.side.z += x * flatness

    this.side.addScaledVector(this.tangent, -this.side.dot(this.tangent)).normalize()
    this.up.crossVectors(this.side, this.tangent)
  }

  private createColors(vertexCount: number): Float32Array {
    const colors = new Float32Array(vertexCount * 3)
    const strandColors = this.strandColors.map((color) => new Color(color))
    const verticesPerStrand = RINGS * SIDES

    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      const strand = Math.floor(vertex / verticesPerStrand) % STRAND_COUNT
      strandColors[strand]?.toArray(colors, vertex * 3)
    }

    return colors
  }

  /** Connects each ring with the one `step` further. The closed ends always stay. */
  private createIndices(cableCount: number, vertexCount: number, step: 1 | 2): Uint16Array {
    if (vertexCount > 65_535) {
      throw new RangeError(`${vertexCount} cable vertices do not fit a 16-bit index`)
    }

    const spans = 2 + SEGMENTS / step
    const indices = new Uint16Array(cableCount * STRAND_COUNT * spans * SIDES * 6)
    let write = 0

    for (let strand = 0; strand < cableCount * STRAND_COUNT; strand += 1) {
      const strandStart = strand * RINGS * SIDES

      for (let span = 0; span < spans; span += 1) {
        const isEnd = span === 0 || span === spans - 1
        const firstRing = span === 0 ? 0 : 1 + (span - 1) * step
        const ring = strandStart + firstRing * SIDES
        const stride = (isEnd ? 1 : step) * SIDES

        for (let side = 0; side < SIDES; side += 1) {
          const nextSide = (side + 1) % SIDES
          const a = ring + side
          const b = ring + nextSide
          const c = a + stride
          const d = b + stride

          indices.set([a, b, c, b, d, c], write)
          write += 6
        }
      }
    }

    return indices
  }
}
