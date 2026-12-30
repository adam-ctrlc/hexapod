import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from 'three'
import type { BufferAttribute, BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import type { Block, BlockKind } from '~/sim/terrain'

import { move } from './part-builder'
import type { SceneryMaterial, SceneryMaterials } from './scenery-materials'
import { box } from './shapes'

/** Size of one repeat of the wood, brick and cardboard textures, in cm. */
const TEXTURE_TILE = 32

/** Collects the shapes of all obstacles by material, so a whole course draws in a few calls. */
class ObstacleBuilder {
  /** Where the current obstacle stands. */
  readonly place = new Matrix4()

  private readonly shapes = new Map<SceneryMaterial, BufferGeometry[]>()

  add(material: SceneryMaterial, geometry: BufferGeometry, placement?: Matrix4): void {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry
    flat.clearGroups()

    if (placement) {
      flat.applyMatrix4(placement)
    }

    projectTexture(flat)
    flat.applyMatrix4(this.place)

    const group = this.shapes.get(material)

    if (group) {
      group.push(flat)
    } else {
      this.shapes.set(material, [flat])
    }
  }

  build(materials: SceneryMaterials): Group {
    const group = new Group()

    for (const [name, geometries] of this.shapes) {
      const geometry = mergeGeometries(geometries)
      const mesh = new Mesh(geometry, materials[name])
      mesh.castShadow = true
      mesh.receiveShadow = true
      group.add(mesh)
    }

    return group
  }
}

/** Lays the texture on each side in real size, so it never stretches with the shape. */
function projectTexture(geometry: BufferGeometry): void {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv')

  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index) / TEXTURE_TILE
    const y = position.getY(index) / TEXTURE_TILE
    const z = position.getZ(index) / TEXTURE_TILE
    const flatX = Math.abs(normal.getX(index))
    const flatY = Math.abs(normal.getY(index))
    const flatZ = Math.abs(normal.getZ(index))

    if (flatY >= flatX && flatY >= flatZ) {
      uv.setXY(index, x, z)
    } else if (flatX >= flatZ) {
      uv.setXY(index, z, y)
    } else {
      uv.setXY(index, x, y)
    }
  }
}

/** A box whose top slopes from `startHeight` at its -x side up to its full height. */
function wedge(width: number, depth: number, height: number, startHeight: number) {
  const geometry = new BoxGeometry(width, height, depth).translate(0, height / 2, 0)
  const position = geometry.getAttribute('position') as BufferAttribute

  for (let index = 0; index < position.count; index += 1) {
    if (position.getX(index) < 0 && position.getY(index) > 0) {
      position.setY(index, startHeight)
    }
  }

  geometry.computeVertexNormals()

  return geometry
}

type ObstacleShape = (builder: ObstacleBuilder, block: Block, index: number) => void

function addRamp(builder: ObstacleBuilder, { width, depth, height, startHeight = 0 }: Block): void {
  const sheet = 0.9
  const slope = Math.atan2(height - startHeight, width)
  const length = Math.hypot(width, height - startHeight)
  const surface = move(0, (height + startHeight) / 2, 0).multiply(
    new Matrix4().makeRotationZ(slope),
  )

  builder.add('edge', wedge(width - 0.2, depth - 0.3, height - 0.1, startHeight))
  builder.add(
    'plywood',
    box(length, sheet, depth, 0.05),
    surface.clone().multiply(move(0, 0.04 - sheet / 2, 0)),
  )

  // Rough strips give the feet some grip.
  const strips = Math.floor(length / 7)

  for (let strip = 0; strip < strips; strip += 1) {
    const x = ((strip + 0.5) / strips - 0.5) * length
    const at = surface.clone().multiply(move(x, 0.06, 0))
    builder.add('grip', box(1.5, 0.12, depth - 5, 0.04), at)
  }

  for (const z of [-depth / 2 + 1.6, depth / 2 - 1.6]) {
    for (const x of [-length / 2 + 6, 0, length / 2 - 2]) {
      const at = surface.clone().multiply(move(x, 0.05, z))
      builder.add('metal', new CylinderGeometry(0.42, 0.42, 0.06, 14), at)
    }
  }
}

function addPlatform(builder: ObstacleBuilder, { width, depth, height }: Block): void {
  const sheet = Math.min(1.2, height * 0.45)
  builder.add(
    'edge',
    box(width - 0.8, height - sheet, depth - 0.8, 0.05),
    move(0, (height - sheet) / 2, 0),
  )
  builder.add('plywood', box(width, sheet, depth, 0.08), move(0, height - sheet / 2, 0))

  for (const x of [-width / 2 + 2, width / 2 - 2]) {
    for (const z of [-depth / 2 + 2, 0, depth / 2 - 2]) {
      builder.add('metal', new CylinderGeometry(0.42, 0.42, 0.06, 14), move(x, height + 0.01, z))
    }
  }

  // Dark tape marks the front edge of a step.
  if (width < 30) {
    builder.add('grip', box(1.6, 0.06, depth - 4, 0.02), move(-width / 2 + 1.6, height + 0.01, 0))
  }
}

function addPlank(builder: ObstacleBuilder, { width, depth, height }: Block): void {
  builder.add('pine', box(width, height, depth, 0.22), move(0, height / 2, 0))

  for (const x of [-width / 4, width / 4]) {
    for (const z of [-depth / 2 + 3, depth / 2 - 3]) {
      builder.add('metal', new CylinderGeometry(0.45, 0.45, 0.06, 14), move(x, height + 0.01, z))
    }
  }
}

const BRICKS: readonly SceneryMaterial[] = ['brickRed', 'brickSand', 'brickRed', 'brickGray']

function addBrick(builder: ObstacleBuilder, { width, depth, height }: Block, index: number): void {
  const material = BRICKS[index % BRICKS.length] ?? 'brickRed'
  builder.add(material, box(width, height, depth, 0.25), move(0, height / 2, 0))
}

/** Dark boards inside a frame of lighter beams. */
function addCrate(builder: ObstacleBuilder, { width, depth, height }: Block): void {
  const beam = Math.min(3, height * 0.12)
  const inner = beam * 0.7
  builder.add(
    'crateDark',
    box(width - inner, height - inner, depth - inner, 0.1),
    move(0, height / 2, 0),
  )

  const boards = Math.round(height / 6)

  for (let board = 1; board < boards; board += 1) {
    const y = beam + (board / boards) * (height - beam * 2)
    builder.add('grip', box(width - inner + 0.04, 0.22, depth - inner + 0.04, 0.01), move(0, y, 0))
  }

  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      const at = move((x * (width - beam)) / 2, height / 2, (z * (depth - beam)) / 2)
      builder.add('crate', box(beam, height, beam, 0.12), at)
    }

    for (const y of [beam / 2, height - beam / 2]) {
      builder.add(
        'crate',
        box(width - beam * 2, beam, beam, 0.12),
        move(0, y, (x * (depth - beam)) / 2),
      )
      builder.add(
        'crate',
        box(beam, beam, depth - beam * 2, 0.12),
        move((x * (width - beam)) / 2, y, 0),
      )
    }

    // One diagonal brace on every side.
    const rise = height - beam * 2
    const across = Math.hypot(width - beam * 2, rise)
    const along = Math.hypot(depth - beam * 2, rise)
    const front = move(0, height / 2, (x * (depth - beam)) / 2).multiply(
      new Matrix4().makeRotationZ(x * Math.atan2(rise, width - beam * 2)),
    )
    const side = move((x * (width - beam)) / 2, height / 2, 0).multiply(
      new Matrix4().makeRotationX(x * Math.atan2(rise, depth - beam * 2)),
    )
    builder.add('crate', box(across - beam, beam * 0.8, beam * 0.7, 0.1), front)
    builder.add('crate', box(beam * 0.7, beam * 0.8, along - beam, 0.1), side)
  }
}

function addCardboardBox(builder: ObstacleBuilder, { width, depth, height }: Block): void {
  builder.add('cardboard', box(width, height, depth, 0.3), move(0, height / 2, 0))
  builder.add('ink', box(width - 0.6, 0.04, 0.12, 0.01), move(0, height + 0.01, 0))
  builder.add('tape', box(width + 0.1, 0.05, 4.4, 0.02), move(0, height + 0.02, 0))

  for (const x of [-1, 1]) {
    builder.add('tape', box(0.05, 6, 4.4, 0.02), move((x * width) / 2 + x * 0.02, height - 3, 0))

    // Two arrows that point up.
    for (const z of [-3.2, 3.2]) {
      const at = move((x * width) / 2, height * 0.38, z)
      builder.add('ink', box(0.08, 4, 0.8, 0.01), at)

      for (const lean of [-1, 1]) {
        const head = at
          .clone()
          .multiply(move(0, 1.5, lean * 0.62))
          .multiply(new Matrix4().makeRotationX(lean * -0.8))
        builder.add('ink', box(0.08, 2.1, 0.7, 0.01), head)
      }
    }
  }
}

const COVERS = ['coverBlue', 'coverRed', 'coverGreen'] as const

/** Three books in a loose pile. */
function addBooks(builder: ObstacleBuilder, { width, depth, height }: Block): void {
  const thickness = height / COVERS.length

  COVERS.forEach((cover, index) => {
    const turn = (index - 1) * 0.09
    const size = 1 - index * 0.06
    const at = move(0, thickness * (index + 0.5), 0).multiply(new Matrix4().makeRotationY(turn))
    const pages = at.clone().multiply(move(0.3, 0, 0))
    builder.add('paper', box(width * size - 1, thickness - 0.5, depth * size - 0.7, 0.05), pages)

    for (const side of [-1, 1]) {
      const board = at.clone().multiply(move(0, side * (thickness / 2 - 0.14), 0))
      builder.add(cover, box(width * size, 0.26, depth * size, 0.06), board)
    }

    const spine = at.clone().multiply(move((-width * size) / 2 + 0.2, 0, 0))
    builder.add(cover, box(0.4, thickness - 0.05, depth * size, 0.12), spine)
  })
}

function addTin(builder: ObstacleBuilder, { width, height }: Block, index: number): void {
  const radius = width / 2
  const label = index % 2 === 0 ? 'labelBlue' : 'labelCream'
  const drum = (size: number, length: number) => new CylinderGeometry(size, size, length, 44)

  builder.add('metal', drum(radius - 0.2, height - 0.6), move(0, height / 2 - 0.2, 0))
  builder.add(label, drum(radius - 0.12, height * 0.66), move(0, height * 0.48, 0))
  builder.add('labelCream', drum(radius - 0.08, height * 0.14), move(0, height * 0.56, 0))
  builder.add('metal', drum(radius - 1.4, 0.5), move(0, height - 0.45, 0))

  for (const y of [0.3, height - 0.35]) {
    builder.add(
      'metal',
      new TorusGeometry(radius - 0.15, 0.3, 8, 44).rotateX(Math.PI / 2),
      move(0, y, 0),
    )
  }

  // The wire handle hangs down on one side.
  const handle = new TorusGeometry(radius + 0.1, 0.14, 6, 36, Math.PI).rotateX(Math.PI * 0.62)
  builder.add('metal', handle, move(0, height * 0.82, 0))
}

/** A round beam along the z axis. Its lower half is in the floor. */
function halfRound(width: number, height: number, depth: number) {
  return new CylinderGeometry(1, 1, depth, 32).rotateX(Math.PI / 2).scale(width / 2, height, 1)
}

function addLog(builder: ObstacleBuilder, { width, depth, height }: Block): void {
  builder.add('crateDark', halfRound(width, height, depth))
  builder.add('pine', halfRound(width * 0.88, height * 0.88, depth + 0.3))
  builder.add('crate', halfRound(width * 0.5, height * 0.5, depth + 0.5))
  builder.add('pine', halfRound(width * 0.42, height * 0.42, depth + 0.7))
}

function addPipe(builder: ObstacleBuilder, { width, depth, height }: Block): void {
  builder.add('pvc', halfRound(width * 0.96, height * 0.96, depth))
  builder.add('grip', halfRound(width * 0.78, height * 0.78, depth + 0.1))

  for (const z of [-depth / 2 + 3, 0, depth / 2 - 3]) {
    builder.add('labelBlue', halfRound(width, height, 4), move(0, 0, z))
  }
}

/** Yellow and black pieces in a row. */
function addBump(builder: ObstacleBuilder, { width, depth, height }: Block): void {
  const pieces = 9
  const length = depth / pieces

  for (let piece = 0; piece < pieces; piece += 1) {
    const z = (piece - (pieces - 1) / 2) * length
    const material = piece % 2 === 0 ? 'hazard' : 'grip'
    builder.add(material, halfRound(width, height, length - 0.15), move(0, 0, z))
    builder.add('metal', new CylinderGeometry(0.55, 0.55, 0.12, 14), move(0, height + 0.02, z))
  }
}

/** Old tires on top of each other, painted white and red. */
function addTires(builder: ObstacleBuilder, { width, height }: Block, index: number): void {
  const layers = Math.round(height / 5)
  const thickness = height / layers
  const tube = width * 0.15

  for (let layer = 0; layer < layers; layer += 1) {
    const at = move(0, (layer + 0.5) * thickness, 0)
    const painted = (layer + index) % 2 === 0
    const ring = new TorusGeometry(width / 2 - tube, tube, 14, 40)
      .rotateX(Math.PI / 2)
      .scale(1, thickness / (tube * 2), 1)
    builder.add('grip', ring, at)

    if (painted) {
      const band = new CylinderGeometry(
        width / 2 + 0.06,
        width / 2 + 0.06,
        thickness * 0.5,
        40,
        1,
        true,
      )
      builder.add(index % 2 === 0 ? 'cereal' : 'labelCream', band, at)
    }

    for (let block = 0; block < 22; block += 1) {
      const turn = new Matrix4().makeRotationY((block / 22) * Math.PI * 2)
      const tread = box(0.5, thickness * 0.86, 1.1, 0.1)
      builder.add(
        'grip',
        tread,
        at
          .clone()
          .multiply(turn)
          .multiply(move(width / 2 - 0.12, 0, 0)),
      )
    }
  }
}

function addPost(builder: ObstacleBuilder, { width, depth, height }: Block): void {
  builder.add('grip', box(width * 2.2, 1.6, depth * 2.2, 0.4), move(0, 0.8, 0))
  builder.add('cereal', box(width * 0.7, height, depth * 0.7, 0.4), move(0, height / 2, 0))

  for (const share of [0.2, 0.42, 0.64]) {
    const band = box(width * 0.72, height * 0.1, depth * 0.72, 0.4)
    builder.add('labelCream', band, move(0, height * share, 0))
  }
}

function addRail(builder: ObstacleBuilder, { width, depth, height }: Block): void {
  builder.add('crateDark', box(width, height - 1, depth, 0.2), move(0, (height - 1) / 2, 0))
  builder.add('grip', box(width, 1.4, depth + 0.6, 0.6), move(0, height - 0.7, 0))
}

/** A cutting board that leans on whatever is behind it. */
function addBoard(
  builder: ObstacleBuilder,
  { width, depth, height, startHeight = 0 }: Block,
): void {
  const thickness = 1.5
  const slope = Math.atan2(height - startHeight, width)
  const length = Math.hypot(width, height - startHeight)
  const surface = move(0, (height + startHeight) / 2, 0).multiply(
    new Matrix4().makeRotationZ(slope),
  )
  const middle = surface.clone().multiply(move(0, -thickness / 2, 0))
  builder.add('pine', box(length, thickness, depth, 0.5), middle)

  // Darker strips of wood, and a groove along the edge that catches the juice.
  for (const z of [-depth * 0.28, depth * 0.28]) {
    const inlay = box(length - 0.4, 0.06, depth * 0.09, 0.02)
    builder.add('crate', inlay, surface.clone().multiply(move(0, 0.01, z)))
  }

  for (const side of [-1, 1]) {
    const along = surface.clone().multiply(move(0, 0.02, side * (depth / 2 - 2)))
    const across = surface.clone().multiply(move(side * (length / 2 - 2), 0.02, 0))
    builder.add('crateDark', box(length - 4, 0.06, 0.5, 0.02), along)
    builder.add('crateDark', box(0.5, 0.06, depth - 4, 0.02), across)
  }
}

function addRollingPin(builder: ObstacleBuilder, { depth, height }: Block): void {
  const radius = height / 2
  const drum = (size: number, length: number) =>
    new CylinderGeometry(size, size, length, 36).rotateX(Math.PI / 2)
  builder.add('pine', drum(radius, depth - 16), move(0, radius, 0))
  builder.add('metal', drum(radius * 0.3, depth - 10), move(0, radius, 0))

  for (const side of [-1, 1]) {
    const grip = new SphereGeometry(1, 24, 16).scale(radius * 0.5, radius * 0.5, 3.6)
    builder.add('cereal', grip, move(0, radius, side * (depth / 2 - 3.6)))
  }
}

function addChopstick(builder: ObstacleBuilder, { width, depth, height }: Block): void {
  const thick = height / 2
  const stick = new CylinderGeometry(thick * 0.6, thick, depth, 14).rotateX(Math.PI / 2)
  builder.add('crateDark', stick, move(0, thick, 0))
  const end = new CylinderGeometry(thick * 1.04, thick * 1.04, depth * 0.22, 14)
  builder.add('cereal', end.rotateX(Math.PI / 2), move(0, thick, -depth * 0.38))
  builder.add('labelCream', box(width, 0.1, 0.3, 0.02), move(0, height, -depth * 0.26))
}

function addSponge(builder: ObstacleBuilder, { width, depth, height }: Block): void {
  const scrub = height * 0.28
  builder.add('sponge', box(width, height - scrub, depth, 0.5), move(0, (height - scrub) / 2, 0))
  builder.add('scrub', box(width, scrub, depth, 0.3), move(0, height - scrub / 2, 0))
}

function addPlate(builder: ObstacleBuilder, { width, height }: Block): void {
  const radius = width / 2
  const outline = [
    new Vector2(0, 0.1),
    new Vector2(radius * 0.55, 0),
    new Vector2(radius * 0.62, 0.3),
    new Vector2(radius - 0.1, height - 0.35),
    new Vector2(radius, height - 0.1),
    new Vector2(radius - 0.3, height),
    new Vector2(radius * 0.7, height - 0.7),
    new Vector2(radius * 0.6, height - 0.95),
    new Vector2(0, height - 0.95),
  ]
  builder.add('ceramic', new LatheGeometry(outline, 64))
  const rim = new TorusGeometry(radius * 0.86, 0.32, 8, 64).rotateX(Math.PI / 2).scale(1, 0.2, 1)
  builder.add('ceramicBlue', rim, move(0, height - 0.33, 0))
}

function addPot(builder: ObstacleBuilder, { width, height }: Block): void {
  const radius = width / 2
  const wall = height * 0.72
  const outline = [
    new Vector2(0, 0),
    new Vector2(radius - 1.6, 0),
    new Vector2(radius - 0.5, 1),
    new Vector2(radius - 0.4, wall),
    new Vector2(radius, wall + 0.3),
    new Vector2(radius, wall + 0.9),
    new Vector2(radius - 0.8, wall + 1),
    new Vector2(radius * 0.7, wall + height * 0.1),
    new Vector2(radius * 0.3, wall + height * 0.15),
    new Vector2(0, wall + height * 0.16),
  ]
  builder.add('metal', new LatheGeometry(outline, 72))
  const knob = new SphereGeometry(1, 24, 16).scale(2.4, height * 0.06, 2.4)
  builder.add('grip', knob, move(0, height * 0.94, 0))
  builder.add('grip', new CylinderGeometry(1, 1.4, height * 0.08, 20), move(0, height * 0.89, 0))

  for (const side of [-1, 1]) {
    const handle = new TorusGeometry(3.4, 0.7, 12, 28, Math.PI).rotateX(Math.PI / 2)
    const turn = new Matrix4().makeRotationY((side * Math.PI) / 2)
    builder.add('grip', handle, move(side * (radius - 0.5), wall * 0.8, 0).multiply(turn))
  }
}

/** A cereal box. Its colored loops are glued on, so it needs no picture. */
function addCereal(builder: ObstacleBuilder, { width, depth, height }: Block): void {
  builder.add('cereal', box(width, height, depth, 0.35), move(0, height / 2, 0))
  builder.add('labelCream', box(width - 0.8, 0.06, 0.2, 0.02), move(0, height + 0.02, 0))

  for (const side of [-1, 1]) {
    const face = (x: number, y: number, lift: number) =>
      move(x, y, side * (depth / 2 + lift)).multiply(new Matrix4().makeRotationX(Math.PI / 2))
    const bowl = new CylinderGeometry(width * 0.36, width * 0.36, 0.12, 48)
    builder.add('labelCream', bowl, face(0, height * 0.36, 0.02))
    builder.add('hazard', box(width - 3, 0.12, height * 0.16, 0.05), face(0, height * 0.82, 0.02))
    builder.add('ink', box(width - 9, 0.12, height * 0.05, 0.05), face(0, height * 0.82, 0.08))

    const loops = ['loopOrange', 'labelBlue', 'loopGreen', 'cereal'] as const

    for (let loop = 0; loop < 9; loop += 1) {
      const angle = loop * 2.4
      const reach = width * 0.085 * Math.sqrt(loop)
      const material = loops[loop % loops.length] ?? 'loopOrange'
      builder.add(
        material,
        new TorusGeometry(1.5, 0.55, 8, 20).rotateX(Math.PI / 2),
        face(Math.cos(angle) * reach * 1.25, height * 0.36 + Math.sin(angle) * reach * 1.25, 0.12),
      )
    }
  }
}

const SHAPES: Readonly<Record<BlockKind, ObstacleShape>> = {
  ramp: addRamp,
  platform: addPlatform,
  plank: addPlank,
  brick: addBrick,
  crate: addCrate,
  box: addCardboardBox,
  book: addBooks,
  tin: addTin,
  log: addLog,
  pipe: addPipe,
  bump: addBump,
  tires: addTires,
  post: addPost,
  rail: addRail,
  board: addBoard,
  rollingPin: addRollingPin,
  chopstick: addChopstick,
  sponge: addSponge,
  plate: addPlate,
  pot: addPot,
  cereal: addCereal,
}

/** Builds all obstacles of a course. */
export function createObstacles(blocks: readonly Block[], materials: SceneryMaterials): Group {
  const builder = new ObstacleBuilder()

  blocks.forEach((block, index) => {
    builder.place.makeRotationY(block.angle ?? 0).setPosition(block.x, 0, block.z)
    SHAPES[block.kind](builder, block, index)
  })

  return builder.build(materials)
}
