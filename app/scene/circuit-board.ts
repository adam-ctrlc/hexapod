import { BufferAttribute, BufferGeometry, Matrix4, PlaneGeometry } from 'three'

import {
  addChip,
  addPinHeader,
  addSmallPart,
  addSocketStrip,
  bar,
  CHIP_HEIGHT,
  PIN_PITCH,
} from './electronics'
import type { ChipSize, SmallPart } from './electronics'
import { move } from './part-builder'
import type { PartBuilder } from './part-builder'

/** A flat picture on a robot: the top of a circuit board, or a label. */
export interface Face {
  /** The middle of the picture. It lies in the x-z plane, with its top toward -z. */
  readonly at: Matrix4
  readonly pixels: { readonly width: number; readonly height: number }
  createGeometry(): BufferGeometry
  paint(context: CanvasRenderingContext2D): void
}

interface Area {
  readonly x: number
  readonly z: number
  readonly width: number
  readonly depth: number
}

interface Chip extends ChipSize {
  readonly x: number
  readonly z: number
  /** What is printed on the chip, line by line. */
  readonly print: readonly string[]
}

interface Header {
  readonly kind: 'pins' | 'socket'
  readonly x: number
  readonly z: number
  readonly columns: number
  readonly rows?: number
  readonly pitch?: number
  readonly label?: string
}

interface BoardText {
  readonly text: string
  readonly x: number
  readonly z: number
  readonly size: number
}

/** Sizes are in cm, measured from the middle of the board. */
export interface BoardPlan {
  readonly width: number
  readonly depth: number
  readonly color: keyof typeof MASKS
  readonly chips?: readonly Chip[]
  readonly headers?: readonly Header[]
  readonly texts?: readonly BoardText[]
  /** Places of parts that the robot adds itself. Nothing small is put there. */
  readonly taken?: readonly Area[]
  /** How many small parts to scatter over the free places. */
  readonly smallParts: number
}

interface PlacedPart {
  readonly kind: SmallPart
  readonly x: number
  readonly z: number
  readonly isTurned: boolean
  readonly name: string
}

const PIXELS_PER_CM = 170
const MASKS = {
  blue: { base: '#0c4a94', trace: '#1c62b4', material: 'board' },
  green: { base: '#17734a', trace: '#2b8f61', material: 'boardGreen' },
  purple: { base: '#43237a', trace: '#6039a3', material: 'boardPurple' },
} as const
const SILK = '#e6ebf0'
const PAD = '#d8bd74'

const BOARD_THICKNESS = 0.16
const TRACE_WIDTH = 0.032
const FONT = '"Figtree Variable", sans-serif'

/** Small parts sit on a grid of this size. */
const CELL = 0.34
const CHIP_MARGIN = 0.16

/** Random numbers that come out the same every time, so a board always looks the same. */
function createRandom(seed: number): () => number {
  let state = seed >>> 0

  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296
  }
}

function headerArea({ x, z, columns, rows = 1, pitch = PIN_PITCH }: Header): Area {
  return { x, z, width: columns * pitch, depth: rows * pitch }
}

/** One circuit board. The painted face and the parts on top come from the same plan. */
export class CircuitBoard implements Face {
  readonly pixels: { readonly width: number; readonly height: number }

  private readonly chips: readonly Chip[]
  private readonly headers: readonly Header[]
  private readonly smallParts: readonly PlacedPart[]
  /** The prints of the chips are painted in a strip below the board. */
  private readonly stripDepth: number

  constructor(
    private readonly plan: BoardPlan,
    readonly at: Matrix4,
  ) {
    this.chips = plan.chips ?? []
    this.headers = plan.headers ?? []
    this.smallParts = this.scatter()
    this.stripDepth = Math.max(0, ...this.chips.map(({ depth }) => depth))

    const chipsWidth = this.chips.reduce((sum, { width }) => sum + width, 0)
    this.pixels = {
      width: Math.ceil(Math.max(plan.width, chipsWidth) * PIXELS_PER_CM),
      height: Math.ceil((plan.depth + this.stripDepth) * PIXELS_PER_CM),
    }
  }

  /** Adds the board itself and everything on it. */
  addTo(builder: PartBuilder): void {
    const { width, depth, color } = this.plan
    const place = (x: number, y: number, z: number): Matrix4 =>
      this.at.clone().multiply(move(x, y, z))
    const slab = bar(width, BOARD_THICKNESS, depth)
    builder.add(MASKS[color].material, slab, place(0, -BOARD_THICKNESS / 2 - 0.004, 0))

    for (const chip of this.chips) {
      addChip(builder, place(chip.x, 0, chip.z), chip)
    }

    for (const { kind, x, z, columns, rows, pitch } of this.headers) {
      if (kind === 'socket') {
        addSocketStrip(builder, place(x, 0, z), columns)
      } else {
        addPinHeader(builder, place(x, 0, z), columns, rows ?? 1, pitch)
      }
    }

    for (const { kind, x, z, isTurned } of this.smallParts) {
      const turn = new Matrix4().makeRotationY(isTurned ? Math.PI / 2 : 0)
      addSmallPart(builder, place(x, 0, z).multiply(turn), kind)
    }
  }

  /** The board and the top of every chip, all with a place in one picture. */
  createGeometry(): BufferGeometry {
    const { width, depth } = this.plan
    const count = this.chips.length + 1
    const positions = new Float32Array(count * 12)
    const normals = new Float32Array(count * 12)
    const uvs = new Float32Array(count * 8)
    const indices = new Uint16Array(count * 6)
    const pictureWidth = this.pixels.width / PIXELS_PER_CM
    const pictureDepth = this.pixels.height / PIXELS_PER_CM

    const addQuad = (quad: number, area: Area, y: number, left: number, top: number): void => {
      for (let corner = 0; corner < 4; corner += 1) {
        const right = corner % 2
        const front = corner >> 1
        const vertex = quad * 4 + corner
        positions[vertex * 3] = area.x + (right - 0.5) * area.width
        positions[vertex * 3 + 1] = y
        positions[vertex * 3 + 2] = area.z + (front - 0.5) * area.depth
        normals[vertex * 3 + 1] = 1
        uvs[vertex * 2] = (left + right * area.width) / pictureWidth
        uvs[vertex * 2 + 1] = 1 - (top + front * area.depth) / pictureDepth
      }

      const first = quad * 4
      indices.set([first, first + 2, first + 1, first + 1, first + 2, first + 3], quad * 6)
    }

    addQuad(0, { x: 0, z: 0, width, depth }, 0, 0, 0)
    let left = 0

    this.chips.forEach((chip, index) => {
      // The print stays inside the rounded edge of the chip.
      const area = { x: chip.x, z: chip.z, width: chip.width * 0.95, depth: chip.depth * 0.95 }
      const inset = 0.025
      addQuad(
        index + 1,
        area,
        CHIP_HEIGHT + 0.002,
        left + chip.width * inset,
        depth + chip.depth * inset,
      )
      left += chip.width
    })

    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new BufferAttribute(normals, 3))
    geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
    geometry.setIndex(new BufferAttribute(indices, 1))

    return geometry
  }

  paint(context: CanvasRenderingContext2D): void {
    const { width, depth, color, texts = [] } = this.plan
    context.scale(PIXELS_PER_CM, PIXELS_PER_CM)

    context.save()
    context.beginPath()
    context.rect(0, 0, width, depth)
    context.clip()
    context.translate(width / 2, depth / 2)
    context.fillStyle = MASKS[color].base
    context.fillRect(-width / 2, -depth / 2, width, depth)

    this.paintTraces(context)
    this.paintPads(context)
    this.paintOutlines(context)

    context.fillStyle = SILK
    context.textAlign = 'center'
    context.textBaseline = 'middle'

    for (const { text, x, z, size } of texts) {
      context.font = `600 ${size}px ${FONT}`
      context.fillText(text, x, z)
    }

    context.restore()
    this.paintChipTops(context)
  }

  /** Bundles of thin lines with 45 degree bends, and small holes that lead to the other side. */
  private paintTraces(context: CanvasRenderingContext2D): void {
    const { width, depth, color } = this.plan
    const { base, trace } = MASKS[color]
    const random = createRandom(Math.round(width * 1000 + depth * 77))
    const bundles = Math.round(width * depth * 1.5)
    context.lineJoin = 'miter'

    for (let bundle = 0; bundle < bundles; bundle += 1) {
      const lines = 1 + Math.floor(random() * 5)
      const path = new Path2D()
      let x = (random() - 0.5) * width
      let z = (random() - 0.5) * depth
      let direction = Math.floor(random() * 4) * 2
      path.moveTo(x, z)

      for (let piece = 0; piece < 4; piece += 1) {
        const length = 0.25 + random() * (piece % 2 === 0 ? 1.3 : 0.5)
        const angle = (direction * Math.PI) / 4
        x += Math.cos(angle) * length
        z += Math.sin(angle) * length
        path.lineTo(x, z)
        direction += random() < 0.5 ? 1 : -1
      }

      // Strokes that get thinner, in turns of copper and mask, leave parallel lines.
      for (let line = lines * 2 - 1; line > 0; line -= 1) {
        context.strokeStyle = line % 2 === 1 ? trace : base
        context.lineWidth = line * TRACE_WIDTH
        context.stroke(path)
      }

      this.paintHole(context, x, z, 0.042)
    }

    context.strokeStyle = trace
    context.lineWidth = 0.05
    context.strokeRect(-width / 2 + 0.07, -depth / 2 + 0.07, width - 0.14, depth - 0.14)
  }

  private paintHole(context: CanvasRenderingContext2D, x: number, z: number, radius: number): void {
    context.fillStyle = PAD
    context.beginPath()
    context.arc(x, z, radius, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#15181c'
    context.beginPath()
    context.arc(x, z, radius * 0.5, 0, Math.PI * 2)
    context.fill()
  }

  /** The bare metal that every part is soldered to. */
  private paintPads(context: CanvasRenderingContext2D): void {
    context.fillStyle = PAD

    for (const { x, z, width, depth, legs, sides } of this.chips) {
      for (let leg = 0; leg < legs; leg += 1) {
        const along = ((leg + 0.5) / legs - 0.5) * 0.9
        const wide = (width * 0.9 * 0.62) / legs
        context.fillRect(x + along * width - wide / 2, z - depth / 2 - 0.15, wide, depth + 0.3)

        if (sides === 4) {
          const tall = (depth * 0.9 * 0.62) / legs
          context.fillRect(x - width / 2 - 0.15, z + along * depth - tall / 2, width + 0.3, tall)
        }
      }
    }

    for (const { x, z, isTurned } of this.smallParts) {
      const width = isTurned ? 0.12 : 0.27
      const depth = isTurned ? 0.27 : 0.12
      context.fillRect(x - width / 2, z - depth / 2, width, depth)
    }

    for (const { x, z, columns, rows = 1, pitch = PIN_PITCH } of this.headers) {
      for (let pin = 0; pin < columns * rows; pin += 1) {
        const column = pin % columns
        const row = Math.floor(pin / columns)
        const pinX = x + (column - (columns - 1) / 2) * pitch
        const pinZ = z + (row - (rows - 1) / 2) * pitch
        this.paintHole(context, pinX, pinZ, 0.085)
        context.fillStyle = PAD
      }
    }
  }

  /** The white print: an outline and a name for every part. */
  private paintOutlines(context: CanvasRenderingContext2D): void {
    const { depth: boardDepth } = this.plan
    context.strokeStyle = SILK
    context.fillStyle = SILK
    context.lineWidth = 0.018
    context.textAlign = 'center'
    context.textBaseline = 'middle'

    this.chips.forEach(({ x, z, width, depth }, index) => {
      const margin = CHIP_MARGIN + 0.02
      context.strokeRect(
        x - width / 2 - margin,
        z - depth / 2 - margin,
        width + margin * 2,
        depth + margin * 2,
      )
      context.font = `600 0.13px ${FONT}`
      context.fillText(`U${index + 1}`, x - width / 2, z + depth / 2 + margin + 0.1)
    })

    context.font = `500 0.085px ${FONT}`

    for (const { x, z, name, isTurned } of this.smallParts) {
      context.fillText(name, isTurned ? x + 0.13 : x, isTurned ? z : z + 0.115)
    }

    for (const header of this.headers) {
      const { x, z, width, depth } = headerArea(header)
      context.strokeRect(x - width / 2 - 0.03, z - depth / 2 - 0.03, width + 0.06, depth + 0.06)
      // The names of the pins go on the side that has more room.
      const inward = z > 0 || (z === 0 && boardDepth < 2) ? -1 : 1
      const rowZ = z + inward * (depth / 2 + 0.11)
      context.font = `500 0.1px ${FONT}`

      for (let column = 0; column < header.columns; column += 1) {
        const pitch = header.pitch ?? PIN_PITCH
        const pinX = x + (column - (header.columns - 1) / 2) * pitch
        context.fillText(String(column + 1), pinX, rowZ)
      }

      if (header.label) {
        context.font = `600 0.15px ${FONT}`
        context.fillText(header.label, x, rowZ + inward * 0.16)
      }
    }
  }

  private paintChipTops(context: CanvasRenderingContext2D): void {
    const top = this.plan.depth
    let left = 0

    for (const { width, depth, print } of this.chips) {
      context.fillStyle = '#17181a'
      context.fillRect(left, top, width, this.stripDepth)

      // A dent marks the first leg.
      context.fillStyle = '#08090a'
      context.beginPath()
      context.arc(left + width * 0.12, top + depth * 0.86, Math.min(width, depth) * 0.05, 0, 7)
      context.fill()

      context.fillStyle = '#a9adb3'
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      const longest = Math.max(1, ...print.map(({ length }) => length))
      const size = Math.min((width * 1.35) / longest, (depth * 0.7) / print.length)
      context.font = `500 ${size}px ${FONT}`

      print.forEach((line, index) => {
        const offset = (index - (print.length - 1) / 2) * size * 1.2
        context.fillText(line, left + width / 2, top + depth / 2 + offset)
      })

      left += width
    }
  }

  /** Puts resistors and capacitors on free cells of a grid. */
  private scatter(): PlacedPart[] {
    const { width, depth, texts = [], taken = [], smallParts } = this.plan
    const columns = Math.floor((width - 0.3) / CELL)
    const rows = Math.floor((depth - 0.3) / CELL)
    const isTaken = new Uint8Array(columns * rows)
    const left = (-(columns - 1) / 2) * CELL
    const top = (-(rows - 1) / 2) * CELL

    const block = (area: Area, margin: number): void => {
      const reachX = area.width / 2 + margin
      const reachZ = area.depth / 2 + margin
      const firstColumn = Math.max(0, Math.ceil((area.x - reachX - left) / CELL))
      const lastColumn = Math.min(columns - 1, Math.floor((area.x + reachX - left) / CELL))
      const firstRow = Math.max(0, Math.ceil((area.z - reachZ - top) / CELL))
      const lastRow = Math.min(rows - 1, Math.floor((area.z + reachZ - top) / CELL))

      for (let row = firstRow; row <= lastRow; row += 1) {
        isTaken.fill(1, row * columns + firstColumn, row * columns + lastColumn + 1)
      }
    }

    this.chips.forEach((chip) => block(chip, 0.36))
    this.headers.forEach((header) => {
      const area = headerArea(header)
      const labelWidth = (header.label?.length ?? 0) * 0.1
      block({ ...area, width: Math.max(area.width, labelWidth) }, 0.5)
    })
    taken.forEach((area) => block(area, 0.14))
    texts.forEach(({ text, x, z, size }) =>
      block({ x, z, width: text.length * size * 0.6, depth: size }, 0.14),
    )

    const free = Uint32Array.from({ length: columns * rows }, (_, cell) => cell).filter(
      (cell) => isTaken[cell] === 0,
    )
    const random = createRandom(columns * 131 + rows)
    const parts: PlacedPart[] = []
    const count = Math.min(smallParts, free.length)

    // A partial shuffle takes each free cell at most once.
    for (let index = 0; index < count; index += 1) {
      const pick = index + Math.floor(random() * (free.length - index))
      const cell = free[pick] ?? 0
      free[pick] = free[index] ?? 0
      const chance = random()
      const kind = chance < 0.5 ? 'resistor' : chance < 0.94 ? 'capacitor' : 'light'
      const letter = kind === 'resistor' ? 'R' : kind === 'capacitor' ? 'C' : 'D'

      parts.push({
        kind,
        x: left + (cell % columns) * CELL,
        z: top + Math.floor(cell / columns) * CELL,
        isTurned: random() < 0.4,
        name: `${letter}${index + 1}`,
      })
    }

    return parts
  }
}

/** A printed sticker, such as the one on a battery. The painter works in cm. */
export function createSticker(
  at: Matrix4,
  width: number,
  depth: number,
  paint: (context: CanvasRenderingContext2D) => void,
): Face {
  return {
    at,
    pixels: {
      width: Math.ceil(width * PIXELS_PER_CM),
      height: Math.ceil(depth * PIXELS_PER_CM),
    },
    createGeometry: () => new PlaneGeometry(width, depth).rotateX(-Math.PI / 2),
    paint(context) {
      context.scale(PIXELS_PER_CM, PIXELS_PER_CM)
      paint(context)
    },
  }
}

interface BatteryPrint {
  readonly background: string
  readonly color: string
  readonly title: string
  readonly lines: readonly string[]
}

export function createBatteryLabel(
  at: Matrix4,
  width: number,
  depth: number,
  { background, color, title, lines }: BatteryPrint,
): Face {
  return createSticker(at, width, depth, (context) => {
    context.fillStyle = background
    context.fillRect(0, 0, width, depth)
    context.fillStyle = color
    context.fillRect(0, depth * 0.1, width, depth * 0.03)
    context.fillRect(0, depth * 0.87, width, depth * 0.03)
    context.textBaseline = 'middle'
    context.font = `700 ${depth * 0.34}px ${FONT}`
    context.fillText(title, width * 0.05, depth * 0.38)
    context.font = `500 ${depth * 0.13}px ${FONT}`

    lines.forEach((line, index) => {
      context.fillText(line, width * 0.05, depth * (0.63 + index * 0.15))
    })

    // A warning sign on the right.
    const size = depth * 0.42
    const right = width - size * 0.75
    context.beginPath()
    context.moveTo(right, depth * 0.5 - size / 2)
    context.lineTo(right + size * 0.55, depth * 0.5 + size * 0.42)
    context.lineTo(right - size * 0.55, depth * 0.5 + size * 0.42)
    context.closePath()
    context.fill()
    context.fillStyle = background
    context.textAlign = 'center'
    context.font = `800 ${size * 0.62}px ${FONT}`
    context.fillText('!', right, depth * 0.5 + size * 0.14)
  })
}
