import {
  BoxGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  LatheGeometry,
  Matrix4,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'

import { STEEP } from './cables'
import type { MaterialName } from './materials'
import { move } from './part-builder'
import type { PartBuilder } from './part-builder'
import { box } from './shapes'

/** Distance between two pins of a standard header, in cm. */
export const PIN_PITCH = 0.254

/** A box with sharp edges, for parts so small that a rounded edge would not show. */
export function bar(width: number, height: number, depth: number): BoxGeometry {
  return new BoxGeometry(width, height, depth)
}

/** Adds parts in the frame of one component. */
type Place = (x: number, y: number, z: number) => Matrix4

function placeIn(at: Matrix4): Place {
  return (x, y, z) => at.clone().multiply(move(x, y, z))
}

export interface ChipSize {
  readonly width: number
  readonly depth: number
  /** Legs on each side. A chip without legs is soldered from below. */
  readonly legs: number
  readonly sides: 2 | 4
}

export const CHIP_HEIGHT = 0.19

/** A black chip with bent legs. `at` is on the board, in the middle of the chip. */
export function addChip(builder: PartBuilder, at: Matrix4, size: ChipSize): void {
  const { width, depth, legs, sides } = size
  const place = placeIn(at)
  builder.add('plastic', box(width, 0.15, depth, 0.025), place(0, CHIP_HEIGHT - 0.075, 0))

  for (let side = 0; side < sides; side += 1) {
    // With two sides, the legs are on the long edges.
    const turn = side * (sides === 4 ? Math.PI / 2 : Math.PI)
    const isTurned = sides === 4 && side % 2 === 1
    const edge = (isTurned ? width : depth) / 2
    const row = (isTurned ? depth : width) * 0.9
    const pitch = row / legs
    const thickness = Math.min(0.045, pitch * 0.5)
    const frame = placeIn(at.clone().multiply(new Matrix4().makeRotationY(turn)))

    for (let leg = 0; leg < legs; leg += 1) {
      const x = (leg + 0.5) * pitch - row / 2
      builder.addFine('steel', bar(thickness, 0.02, 0.07), frame(x, 0.11, edge + 0.03))
      builder.addFine('steel', bar(thickness, 0.11, 0.02), frame(x, 0.06, edge + 0.065))
      builder.addFine('steel', bar(thickness, 0.02, 0.07), frame(x, 0.012, edge + 0.095))
    }
  }
}

export type SmallPart = 'resistor' | 'capacitor' | 'light'

/** A resistor, a ceramic capacitor or a small light, each with a solder pad at both ends. */
export function addSmallPart(builder: PartBuilder, at: Matrix4, kind: SmallPart): void {
  const place = placeIn(at)
  const color: MaterialName =
    kind === 'resistor' ? 'spot' : kind === 'capacitor' ? 'pins' : 'glowGreen'
  const height = kind === 'capacitor' ? 0.09 : 0.055
  builder.addFine(color, bar(0.13, height, 0.095), place(0, height / 2, 0))

  for (const x of [-0.08, 0.08]) {
    builder.addFine('steel', bar(0.035, height + 0.006, 0.1), place(x, height / 2, 0))
  }
}

/** An aluminium capacitor with a rounded rim, a vent on top and a dark stripe for its minus side. */
export function addCan(builder: PartBuilder, at: Matrix4, radius: number, height: number): void {
  const place = placeIn(at)
  const outline = [
    new Vector2(radius * 0.96, 0.05),
    new Vector2(radius, 0.09),
    new Vector2(radius, 0.14),
    new Vector2(radius * 0.92, 0.18),
    new Vector2(radius, 0.22),
    new Vector2(radius, height - 0.06),
    new Vector2(radius * 0.94, height - 0.01),
    new Vector2(radius * 0.86, height),
    new Vector2(radius * 0.8, height - 0.015),
    new Vector2(0, height - 0.015),
  ]
  builder.add('capacitor', new LatheGeometry(outline, 30), place(0, 0, 0))
  builder.add('plastic', box(radius * 2.1, 0.08, radius * 2.1, 0.03), place(0, 0.04, 0))

  const stripe = new CylinderGeometry(
    radius * 1.006,
    radius * 1.006,
    height - 0.34,
    8,
    1,
    true,
    0.4,
    0.8,
  )
  builder.add('spot', stripe, place(0, height / 2 + 0.07, 0))

  for (const turn of [0.4, 0.4 + Math.PI / 2]) {
    const line = place(0, height - 0.013, 0).multiply(new Matrix4().makeRotationY(turn))
    builder.addFine('spot', bar(radius * 1.3, 0.004, 0.022), line)
  }
}

/** A ring core with copper wire wound around it. */
export function addCoil(builder: PartBuilder, at: Matrix4, radius: number, tube: number): void {
  const flat = at
    .clone()
    .multiply(move(0, tube + 0.03, 0))
    .multiply(new Matrix4().makeRotationX(Math.PI / 2))
  builder.add('pins', new TorusGeometry(radius, tube, 12, 32), flat)

  const turns = 21
  const stepsPerTurn = 8
  const points = Array.from({ length: turns * stepsPerTurn + 1 }, (_, step) => {
    const along = (step / (turns * stepsPerTurn)) * Math.PI * 1.8
    const around = (step / stepsPerTurn) * Math.PI * 2
    const reach = radius + Math.cos(around) * (tube + 0.03)

    return new Vector3(
      Math.cos(along) * reach,
      Math.sin(along) * reach,
      Math.sin(around) * (tube + 0.03),
    )
  })
  const winding = new TubeGeometry(new CatmullRomCurve3(points), turns * 10, 0.036, 5)
  builder.add('copper', winding, flat)
}

/** A black socket strip with a gold contact in every hole. The row runs along x. */
export function addSocketStrip(builder: PartBuilder, at: Matrix4, count: number): void {
  const place = placeIn(at)
  const height = 0.85
  builder.add('plastic', box(count * PIN_PITCH + 0.03, height, 0.25, 0.02), place(0, height / 2, 0))

  for (let pin = 0; pin < count; pin += 1) {
    const x = (pin - (count - 1) / 2) * PIN_PITCH
    builder.addFine('capacitor', bar(0.13, 0.004, 0.13), place(x, height + 0.001, 0))
    builder.addFine('spot', bar(0.105, 0.004, 0.105), place(x, height + 0.003, 0))
    builder.addFine('gold', bar(0.07, 0.004, 0.022), place(x, height + 0.005, 0.03))
    builder.addFine('gold', bar(0.07, 0.004, 0.022), place(x, height + 0.005, -0.03))
  }
}

/** Square gold pins on a notched black base. Columns run along x and rows along z. */
export function addPinHeader(
  builder: PartBuilder,
  at: Matrix4,
  columns: number,
  rows: number,
  pitch = PIN_PITCH,
  height = 0.6,
): void {
  const place = placeIn(at)
  builder.add('plastic', bar(columns * pitch - 0.05, 0.23, rows * pitch - 0.05), place(0, 0.115, 0))

  for (let column = 0; column < columns; column += 1) {
    const x = (column - (columns - 1) / 2) * pitch
    builder.addFine(
      'plastic',
      box(pitch - 0.02, 0.24, rows * pitch - 0.01, 0.03),
      place(x, 0.12, 0),
    )

    for (let row = 0; row < rows; row += 1) {
      const z = (row - (rows - 1) / 2) * pitch
      builder.add('gold', bar(0.06, height, 0.06), place(x, 0.2 + height / 2, z))
    }
  }
}

/** A block with a clamp screw on top and an opening for a wire in front, for every way. */
export function addScrewTerminal(builder: PartBuilder, at: Matrix4, ways: number): void {
  const place = placeIn(at)
  const pitch = 0.5
  builder.add('wireBlue', box(ways * pitch, 0.62, 0.62, 0.04), place(0, 0.31, 0))
  builder.add('wireBlue', box(ways * pitch, 0.2, 0.42, 0.04), place(0, 0.7, -0.06))

  for (let way = 0; way < ways; way += 1) {
    const x = (way - (ways - 1) / 2) * pitch
    builder.add('steel', new CylinderGeometry(0.15, 0.15, 0.06, 20), place(x, 0.8, -0.06))
    builder.addFine('spot', bar(0.26, 0.01, 0.04), place(x, 0.83, -0.06))
    builder.addFine('spot', bar(0.3, 0.3, 0.02), place(x, 0.26, 0.31))
    builder.addFine('steel', bar(0.2, 0.05, 0.02), place(x, 0.36, 0.315))
  }
}

/** The frame of a plug: y along its cable and z across the wires. */
function plugFrame(start: Vector3, next: Vector3): Matrix4 {
  const along = next.clone().sub(start).normalize()
  const across = new Vector3(-along.z, 0, along.x)

  // The same rule as for the wires, so that a plug always fits its cable.
  if (across.lengthSq() < STEEP) {
    across.set(0, 0, 1)
  }

  across.normalize()
  const thick = new Vector3().crossVectors(along, across)

  return new Matrix4().makeBasis(thick, along, across).setPosition(start)
}

/** The black plug at the end of a cable, with the metal of its contacts showing in small windows. */
export function addPlug(builder: PartBuilder, start: Vector3, next: Vector3, wires = 3): void {
  const place = placeIn(plugFrame(start, next))
  const width = wires * PIN_PITCH
  builder.add('plastic', box(0.26, 1.05, width, 0.025), place(0, -0.1, 0))

  for (let wire = 0; wire < wires; wire += 1) {
    const z = (wire - (wires - 1) / 2) * PIN_PITCH

    for (const side of [-0.131, 0.131]) {
      builder.addFine('gold', bar(0.006, 0.2, 0.1), place(side, -0.12, z))
      builder.addFine('spot', bar(0.007, 0.06, 0.11), place(side, 0.03, z))
    }

    if (wire > 0) {
      builder.addFine('spot', bar(0.264, 1.04, 0.008), place(0, -0.1, z - PIN_PITCH / 2))
    }
  }
}

/** A socket for a USB plug. It opens toward +x. */
export function addUsbSocket(builder: PartBuilder, at: Matrix4): void {
  const place = placeIn(at)
  builder.add('steel', box(1.7, 1.1, 1.25, 0.04), place(0, 0.55, 0))
  builder.add('spot', bar(0.02, 0.8, 0.86), place(0.85, 0.55, 0))
  builder.add('wireWhite', box(0.06, 0.34, 0.56, 0.02), place(0.85, 0.55, 0))

  for (const z of [-0.13, 0.13]) {
    for (const y of [0.35, 0.75]) {
      builder.addFine('gold', bar(0.07, 0.03, 0.1), place(0.852, y, z))
    }
  }

  // Folded springs in the top and the sides hold the plug.
  for (const z of [-0.3, 0.3]) {
    builder.addFine('spot', bar(0.6, 0.006, 0.02), place(0.35, 1.1, z - 0.08))
    builder.addFine('spot', bar(0.6, 0.006, 0.02), place(0.35, 1.1, z + 0.08))
    builder.addFine('spot', bar(0.02, 0.006, 0.18), place(0.05, 1.1, z))
  }

  builder.addFine('spot', bar(0.012, 0.006, 1.15), place(-0.35, 1.1, 0))
}
