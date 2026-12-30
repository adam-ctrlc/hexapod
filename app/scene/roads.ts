import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three'

import type { Gate } from '~/sim/courses'
import { roadLine } from '~/sim/roads'
import type { Road } from '~/sim/roads'

import { drawOnCanvas } from './canvas-texture'
import type { SceneryMaterials } from './scenery-materials'
import { box } from './shapes'

/** Size of one repeat of the asphalt and the lane, in cm. */
const TEXTURE_TILE = 46

const LINE_WIDTH = 1.3
const KERB_WIDTH = 4.2
/** The road needs a kerb where it turns more than this over six pieces, in radians. */
const KERB_BEND = 0.2
const BEND_PIECES = 3

const WHITE = new Color('#f1eee6')
const RED = new Color('#c8392b')
const BLACK = new Color('#1b1b1e')

/** Points along a road with the direction to its right side. */
interface RoadPath {
  readonly count: number
  /** x and z of every point. */
  readonly line: Float32Array
  /** x and z of the unit vector that points to the right. */
  readonly right: Float32Array
}

function tracePath(road: Road): RoadPath {
  const line = roadLine(road)
  const count = line.length / 2
  const right = new Float32Array(line.length)

  for (let index = 0; index < count; index += 1) {
    // The last point of a closed road lies on the first one.
    const before = index > 0 ? index - 1 : road.closed ? count - 2 : 0
    const after = index < count - 1 ? index + 1 : road.closed ? 1 : count - 1
    const x = (line[after * 2] ?? 0) - (line[before * 2] ?? 0)
    const z = (line[after * 2 + 1] ?? 0) - (line[before * 2 + 1] ?? 0)
    const length = Math.hypot(x, z)
    right[index * 2] = -z / length
    right[index * 2 + 1] = x / length
  }

  return { count, line, right }
}

/** A flat strip beside the middle line, from `inner` to `outer` cm to its right. */
function strip({ count, line, right }: RoadPath, inner: number, outer: number): BufferGeometry {
  const positions = new Float32Array(count * 6)
  const uvs = new Float32Array(count * 4)
  const normals = new Float32Array(count * 6)
  const indices = new Uint16Array((count - 1) * 6)

  for (let index = 0; index < count; index += 1) {
    const x = line[index * 2] ?? 0
    const z = line[index * 2 + 1] ?? 0
    const rightX = right[index * 2] ?? 0
    const rightZ = right[index * 2 + 1] ?? 0
    const innerX = x + rightX * inner
    const innerZ = z + rightZ * inner
    const outerX = x + rightX * outer
    const outerZ = z + rightZ * outer
    positions.set([innerX, 0, innerZ, outerX, 0, outerZ], index * 6)
    normals.set([0, 1, 0, 0, 1, 0], index * 6)
    uvs.set(
      [innerX / TEXTURE_TILE, innerZ / TEXTURE_TILE, outerX / TEXTURE_TILE, outerZ / TEXTURE_TILE],
      index * 4,
    )

    if (index < count - 1) {
      const at = index * 2
      indices.set([at, at + 1, at + 2, at + 1, at + 3, at + 2], index * 6)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.setIndex(new BufferAttribute(indices, 1))

  return geometry
}

/** Collects flat shapes in one color each, and draws all of them in one call. */
class Paint {
  private readonly positions: number[] = []
  private readonly colors: number[] = []

  quad(corners: Float32Array, color: Color): void {
    const [ax = 0, az = 0, bx = 0, bz = 0, cx = 0, cz = 0, dx = 0, dz = 0] = corners
    this.triangle(ax, az, bx, bz, cx, cz, color)
    this.triangle(ax, az, cx, cz, dx, dz, color)
  }

  triangle(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    cx: number,
    cz: number,
    color: Color,
  ): void {
    // The corners must run counterclockwise from above, or the shape faces the floor.
    const isTurned = (bx - ax) * (cz - az) - (bz - az) * (cx - ax) > 0

    if (isTurned) {
      this.positions.push(ax, 0, az, cx, 0, cz, bx, 0, bz)
    } else {
      this.positions.push(ax, 0, az, bx, 0, bz, cx, 0, cz)
    }

    for (let corner = 0; corner < 3; corner += 1) {
      this.colors.push(color.r, color.g, color.b)
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry()
    const positions = Float32Array.from(this.positions)
    const normals = new Float32Array(positions.length)

    for (let index = 1; index < normals.length; index += 3) {
      normals[index] = 1
    }

    geometry.setAttribute('position', new BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new BufferAttribute(normals, 3))
    geometry.setAttribute('color', new BufferAttribute(Float32Array.from(this.colors), 3))

    return geometry
  }
}

/** One piece of a painted strip between two points of the path. */
function paintPiece(
  paint: Paint,
  { line, right }: RoadPath,
  index: number,
  inner: number,
  outer: number,
  color: Color,
): void {
  const at = index * 2
  const x = line[at] ?? 0
  const z = line[at + 1] ?? 0
  const nextX = line[at + 2] ?? 0
  const nextZ = line[at + 3] ?? 0
  const rightX = right[at] ?? 0
  const rightZ = right[at + 1] ?? 0
  const nextRightX = right[at + 2] ?? 0
  const nextRightZ = right[at + 3] ?? 0

  paint.quad(
    Float32Array.of(
      x + rightX * inner,
      z + rightZ * inner,
      x + rightX * outer,
      z + rightZ * outer,
      nextX + nextRightX * outer,
      nextZ + nextRightZ * outer,
      nextX + nextRightX * inner,
      nextZ + nextRightZ * inner,
    ),
    color,
  )
}

/** White lines on both sides, and red and white kerbs in the curves. */
function paintAsphalt(paint: Paint, path: RoadPath, width: number): void {
  const { count, right } = path
  const edge = width / 2

  for (let index = 0; index < count - 1; index += 1) {
    const from = Math.max(0, index - BEND_PIECES) * 2
    const to = Math.min(count - 1, index + BEND_PIECES) * 2
    const bend = Math.abs(
      (right[from] ?? 0) * (right[to + 1] ?? 0) - (right[from + 1] ?? 0) * (right[to] ?? 0),
    )
    paintPiece(paint, path, index, edge - 2 - LINE_WIDTH, edge - 2, WHITE)
    paintPiece(paint, path, index, 2 - edge, 2 + LINE_WIDTH - edge, WHITE)

    if (bend > KERB_BEND) {
      const color = index % 4 < 2 ? RED : WHITE
      paintPiece(paint, path, index, edge, edge + KERB_WIDTH, color)
      paintPiece(paint, path, index, -edge - KERB_WIDTH, -edge, color)
    }
  }
}

/** Dots and arrows that help with aiming, and the line that a ball starts from. */
function paintLane(paint: Paint, { line }: RoadPath, width: number): void {
  const startX = line[0] ?? 0
  const middle = line[1] ?? 0
  const foul = startX + 58
  paint.quad(
    Float32Array.of(
      ...[foul, middle - width / 2, foul + 1.2, middle - width / 2],
      ...[foul + 1.2, middle + width / 2, foul, middle + width / 2],
    ),
    BLACK,
  )

  for (let arrow = -3; arrow <= 3; arrow += 1) {
    const x = foul + 78 - Math.abs(arrow) * 9
    const z = middle + arrow * 9.5
    paint.triangle(x + 7, z, x, z + 1.7, x, z - 1.7, RED)
  }
}

/** Two rows of black and white squares across the road. */
function paintStartLine(paint: Paint, { x, z, angle, span }: Gate): void {
  const size = 4
  const columns = Math.floor((span - 18) / size)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const corner = (along: number, across: number): [number, number] => [
    x + along * cos + across * sin,
    z - along * sin + across * cos,
  ]

  for (let row = 0; row < 2; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const along = (row - 1) * size
      const across = (column - columns / 2) * size
      paint.quad(
        Float32Array.of(
          ...corner(along, across),
          ...corner(along + size, across),
          ...corner(along + size, across + size),
          ...corner(along, across + size),
        ),
        (row + column) % 2 === 0 ? WHITE : BLACK,
      )
    }
  }
}

/** Banners are drawn once for each text and then shared. */
const banners = new Map<string, MeshStandardMaterial>()

function bannerMaterial(text: string): MeshStandardMaterial {
  const known = banners.get(text)

  if (known) {
    return known
  }

  const map = drawOnCanvas(1024, 128, (context) => {
    context.fillStyle = '#1b1b1e'
    context.fillRect(0, 0, 1024, 128)

    for (let column = 0; column < 32; column += 1) {
      for (let row = 0; row < 4; row += 1) {
        if ((column + row) % 2 === 0 && (column < 7 || column > 24)) {
          context.fillStyle = '#f1eee6'
          context.fillRect(column * 32, row * 32, 32, 32)
        }
      }
    }

    context.fillStyle = '#f1eee6'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = '800 92px "Figtree Variable", sans-serif'
    context.fillText(text, 512, 70)
  })
  const material = new MeshStandardMaterial({ map, roughness: 0.6 })
  banners.set(text, material)

  return material
}

/** The banner between the posts of a gate. The posts are obstacles. */
function createBanner(
  { x, z, angle, span, height, text }: Gate,
  materials: SceneryMaterials,
): Group {
  const group = new Group()
  const banner = new Mesh(box(1.2, 11, span - 4, 0.2), materials.metal)
  banner.position.y = height - 5.5
  group.add(banner)

  // The text faces both ways, so it reads right from either side.
  for (const side of [-1, 1]) {
    const face = new Mesh(new PlaneGeometry(span - 5, 10), bannerMaterial(text))
    face.position.set(side * 0.65, height - 5.5, 0)
    face.rotation.y = (side * Math.PI) / 2
    group.add(face)
  }

  group.position.set(x, 0, z)
  group.rotation.y = angle

  return group
}

/** Lays all roads of a course on the floor, with their lines and gates. */
export function createRoads(
  roads: readonly Road[],
  gates: readonly Gate[],
  materials: SceneryMaterials,
): Group {
  const group = new Group()
  const paint = new Paint()

  for (const road of roads) {
    const path = tracePath(road)
    const surface = new Mesh(
      strip(path, -road.width / 2, road.width / 2),
      road.surface === 'asphalt' ? materials.asphalt : materials.lane,
    )
    surface.position.y = 0.03
    group.add(surface)

    if (road.surface === 'asphalt') {
      paintAsphalt(paint, path, road.width)
    } else {
      paintLane(paint, path, road.width)
    }
  }

  for (const gate of gates) {
    paintStartLine(paint, gate)
    group.add(createBanner(gate, materials))
  }

  if (roads.length > 0) {
    const lines = new Mesh(paint.build(), materials.paint)
    lines.position.y = 0.06
    group.add(lines)
  }

  group.traverse((object) => {
    object.receiveShadow = true
    object.castShadow = object.parent !== group
  })

  return group
}
