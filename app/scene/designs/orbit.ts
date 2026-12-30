import { CylinderGeometry, Matrix4, Path, Shape, TorusGeometry, Vector2, Vector3 } from 'three'

import type { RobotSpec } from '~/sim/robots'

import { CircuitBoard } from '../circuit-board'
import { bar } from '../electronics'
import { buildServoLeg } from '../leg-parts'
import { move, PartBuilder } from '../part-builder'
import { addScrew, box, circleHole, plate, polygon, rod, wire } from '../shapes'
import { addCableTies, addHips, addPlugs, DECK_THICKNESS, DECK_TOP, deckOutline } from './design'
import type { Cables, MovingPart, RobotDesign } from './design'

const BOARD_Y = DECK_TOP + 0.6
const TOP_PLATE_Y = 5.5
const LIDAR_Y = TOP_PLATE_Y + 1.25
const UP = new Vector3(0, 1, 0)

/** Six long windows between the legs, like in the stress plot of the original part. */
function deckShape(spec: RobotSpec): Shape {
  const shape = deckOutline(spec, 0.8, false)
  shape.holes.push(circleHole(0, 0, 0.85))

  for (let leg = 0; leg < 6; leg += 1) {
    const angle = (leg * Math.PI) / 3
    const origin = new Vector2()
    const window = [
      new Vector2(2.4, -0.35),
      new Vector2(3, -0.75),
      new Vector2(4.9, -0.75),
      new Vector2(5.5, -0.3),
      new Vector2(5.5, 0.3),
      new Vector2(4.9, 0.75),
      new Vector2(3, 0.75),
      new Vector2(2.4, 0.35),
    ]
    shape.holes.push(
      polygon(
        new Path(),
        window.map((corner) => corner.rotateAround(origin, angle)),
      ),
    )
  }

  return shape
}

function buildChassis(spec: RobotSpec): PartBuilder {
  const builder = new PartBuilder()
  const shape = deckShape(spec)
  const lay = new Matrix4().makeRotationX(-Math.PI / 2)

  for (const y of [DECK_TOP - DECK_THICKNESS, -DECK_TOP]) {
    builder.add('print', plate(shape, DECK_THICKNESS), move(0, y, 0).multiply(lay))
  }

  addHips(builder, spec)

  // Posts between the decks, two between each pair of legs.
  for (let post = 0; post < 6; post += 1) {
    const angle = (post * Math.PI) / 3
    const x = Math.cos(angle) * 6.1
    const z = Math.sin(angle) * 6.1
    builder.add('accent', rod(new Vector3(x, -2, z), new Vector3(x, 2, z), 0.3))
    addScrew(builder, new Vector3(x, DECK_TOP, z), UP)
    addScrew(builder, new Vector3(x, -DECK_TOP, z), UP.clone().negate())
  }

  return builder
}

/** A Raspberry Pi. Sizes and places are close to the real board. */
const COMPUTER = new CircuitBoard(
  {
    width: 8.5,
    depth: 5.6,
    color: 'green',
    chips: [
      {
        x: 2.4,
        z: -0.2,
        width: 1.1,
        depth: 1.4,
        legs: 0,
        sides: 2,
        print: ['LPDDR4', '8 GB', 'D9WHZ'],
      },
      { x: -1.6, z: -0.5, width: 0.7, depth: 0.7, legs: 12, sides: 4, print: ['VL805', 'USB 3.0'] },
      { x: -1.5, z: 1.5, width: 0.6, depth: 0.6, legs: 10, sides: 4, print: ['BCM', '54213'] },
      { x: 3.65, z: -1.4, width: 0.45, depth: 0.45, legs: 7, sides: 4, print: ['MXL', '7704'] },
    ],
    headers: [{ kind: 'pins', x: 0.6, z: -2.4, columns: 20, rows: 2, label: 'GPIO' }],
    texts: [
      { text: 'Raspberry Pi 4', x: 1.5, z: 1.45, size: 0.3 },
      { text: 'Model B', x: 1.1, z: 1.78, size: 0.17 },
    ],
    taken: [
      { x: -3.6, z: 0, width: 2.1, depth: 5.6 },
      { x: 0.6, z: -0.2, width: 1.7, depth: 1.7 },
      { x: 1.8, z: 2.5, width: 3.8, depth: 0.9 },
      { x: 4, z: 1.4, width: 0.4, depth: 0.8 },
    ],
    smallParts: 62,
  },
  move(0, BOARD_Y + 0.08, 0),
)

/** The camera board stands up and faces forward. */
const CAMERA = new CircuitBoard(
  {
    width: 2.4,
    depth: 2.3,
    color: 'green',
    texts: [{ text: 'HQ CAM', x: -0.4, z: -0.95, size: 0.2 }],
    taken: [{ x: 0, z: -0.05, width: 1.2, depth: 1.2 }],
    smallParts: 14,
  },
  move(6.83, DECK_TOP + 1.5, 0)
    .multiply(new Matrix4().makeRotationZ(-Math.PI / 2))
    .multiply(new Matrix4().makeRotationY(Math.PI / 2)),
)

const BOARDS = [COMPUTER, CAMERA]

function addComputer(builder: PartBuilder): void {
  const top = BOARD_Y + 0.08

  // Two double USB sockets, with a blue tongue and four contacts in each opening.
  for (const z of [-1.8, 0]) {
    builder.add('steel', box(1.7, 1.5, 1.35, 0.05), move(-3.7, top + 0.76, z))

    for (const y of [0.42, 1.08]) {
      builder.add('spot', bar(0.02, 0.5, 1.16), move(-4.55, top + y, z))
      builder.add('wireBlue', bar(0.05, 0.15, 0.98), move(-4.56, top + y + 0.1, z))

      for (const contact of [-0.33, -0.11, 0.11, 0.33]) {
        builder.addFine('gold', bar(0.055, 0.02, 0.1), move(-4.561, top + y + 0.02, z + contact))
      }
    }

    builder.addFine('spot', bar(1.1, 0.006, 0.02), move(-3.7, top + 1.512, z - 0.25))
    builder.addFine('spot', bar(1.1, 0.006, 0.02), move(-3.7, top + 1.512, z + 0.25))
  }

  // Network socket with eight contacts and two lights.
  builder.add('steel', box(2, 1.3, 1.55, 0.05), move(-3.5, top + 0.66, 1.85))
  builder.add('spot', bar(0.02, 0.76, 1.1), move(-4.5, top + 0.62, 1.85))

  for (let contact = 0; contact < 8; contact += 1) {
    const z = 1.85 + (contact - 3.5) * 0.11
    builder.addFine('gold', bar(0.03, 0.3, 0.04), move(-4.505, top + 0.8, z))
  }

  builder.addFine('glowGreen', bar(0.02, 0.1, 0.16), move(-4.505, top + 1.14, 1.4))
  builder.addFine('connector', bar(0.02, 0.1, 0.16), move(-4.505, top + 1.14, 2.3))

  // Processor with a finned cooler, and the small video sockets.
  builder.add('steel', box(1.5, 0.22, 1.5, 0.03), move(0.6, top + 0.11, -0.2))

  for (let fin = 0; fin < 9; fin += 1) {
    builder.add('accent', bar(0.07, 0.55, 1.45), move(-0.06 + fin * 0.165, top + 0.47, -0.2))
  }

  for (const x of [0.4, 1.8, 3.2]) {
    builder.add('steel', box(0.8, 0.32, 0.7, 0.05), move(x, top + 0.16, 2.55))
    builder.addFine('spot', box(0.62, 0.17, 0.02, 0.01), move(x, top + 0.17, 2.905))
    builder.addFine('wireWhite', bar(0.44, 0.04, 0.03), move(x, top + 0.17, 2.906))
  }

  builder.add('glowGreen', bar(0.14, 0.07, 0.2), move(4, top + 0.04, 1.6))
  builder.add('glowRed', bar(0.14, 0.07, 0.2), move(4, top + 0.04, 1.25))
}

/** The raised plate that carries the lidar, with the fixed half of the sensor. */
function addLidarBase(builder: PartBuilder): void {
  const lay = new Matrix4().makeRotationX(-Math.PI / 2)
  const top = new Shape().absarc(0, 0, 4.1, 0, Math.PI * 2, false)

  for (let hole = 0; hole < 6; hole += 1) {
    const angle = ((hole + 0.5) * Math.PI) / 3
    top.holes.push(circleHole(Math.cos(angle) * 3.5, Math.sin(angle) * 3.5, 0.28))
  }

  builder.add('print', plate(top, 0.28), move(0, TOP_PLATE_Y, 0).multiply(lay))

  for (const x of [-2.4, 2.9]) {
    for (const z of [-2.35, 2.35]) {
      const foot = new Vector3(x, DECK_TOP, z)
      const head = new Vector3(x, TOP_PLATE_Y, z)
      builder.add('steel', rod(foot, head, 0.2))
      addScrew(builder, head.clone().setY(TOP_PLATE_Y + 0.28), UP)
    }
  }

  builder.add('plastic', new CylinderGeometry(3, 3.2, 0.8, 40), move(0, TOP_PLATE_Y + 0.68, 0))
  builder.add(
    'glowBlue',
    new TorusGeometry(3.02, 0.06, 8, 56).rotateX(Math.PI / 2),
    move(0, TOP_PLATE_Y + 1.06, 0),
  )
}

/** Camera on a small bracket at the front, with a flat cable back to the computer. */
function addCamera(builder: PartBuilder): void {
  builder.add('accent', box(0.3, 2.7, 2.9, 0.06), move(6.5, DECK_TOP + 1.35, 0))
  builder.add('accent', box(1.5, 0.3, 2.9, 0.06), move(5.8, DECK_TOP + 0.15, 0))
  const forward = new Matrix4().makeRotationZ(-Math.PI / 2)
  const lens = (radius: number, length: number) => new CylinderGeometry(radius, radius, length, 24)
  builder.add('plastic', box(0.5, 1, 1, 0.08), move(7.05, DECK_TOP + 1.55, 0))
  builder.add('steel', lens(0.42, 0.5), move(7.4, DECK_TOP + 1.55, 0).multiply(forward))
  builder.add('lens', lens(0.33, 0.54), move(7.42, DECK_TOP + 1.55, 0).multiply(forward))
  builder.add('glowRed', box(0.08, 0.12, 0.12, 0.02), move(6.85, DECK_TOP + 2.35, 0.85))

  for (const strand of [-3, -2, -1, 0, 1, 2, 3]) {
    const z = strand * 0.13
    const ribbon = [
      new Vector3(6.3, DECK_TOP + 2.5, z),
      new Vector3(5.6, DECK_TOP + 3, z),
      new Vector3(4.7, DECK_TOP + 2, z),
      new Vector3(3.9, BOARD_Y + 0.25, z),
    ]
    builder.add('wireWhite', wire(ribbon, 0.07))
  }
}

/** Four round battery cells in a holder between the decks. */
function addCells(builder: PartBuilder): void {
  const along = new Matrix4().makeRotationZ(Math.PI / 2)

  for (const z of [-2.9, -0.97, 0.97, 2.9]) {
    builder.add('cell', new CylinderGeometry(0.9, 0.9, 6.5, 26), move(0, -0.75, z).multiply(along))
    builder.add(
      'steel',
      new CylinderGeometry(0.36, 0.36, 6.8, 18),
      move(0, -0.75, z).multiply(along),
    )
  }

  for (const x of [-3.55, 3.55]) {
    builder.add('plastic', box(0.3, 2.2, 7.9, 0.06), move(x, -0.8, 0))
  }

  builder.add('plastic', box(7.3, 0.25, 7.9, 0.06), move(0, -1.85, 0))
}

const CABLES: Cables = {
  strands: ['#3c3d42', '#b3341d', '#1d1d20'],
  startCable(mount, slotIndex) {
    const outward = new Vector3(Math.cos(mount.angle), 0, -Math.sin(mount.angle))
    const across = new Vector3(-outward.z, 0, outward.x).multiplyScalar(slotIndex * 0.84)

    return [
      outward
        .clone()
        .multiplyScalar(3.3)
        .add(across)
        .setY(DECK_TOP + 0.34),
      outward
        .clone()
        .multiplyScalar(4.2)
        .add(across)
        .setY(DECK_TOP + 0.48),
    ]
  },
}

function buildElectronics(spec: RobotSpec): PartBuilder {
  const builder = new PartBuilder()
  BOARDS.forEach((board) => board.addTo(builder))
  addComputer(builder)
  addLidarBase(builder)
  addCamera(builder)
  addCells(builder)
  addCableTies(builder, spec)
  addPlugs(builder, spec, CABLES)

  // Power button with a lit ring.
  builder.add('steel', new CylinderGeometry(0.62, 0.62, 0.2, 28), move(-5.9, DECK_TOP + 0.1, 0))
  builder.add(
    'glowBlue',
    new TorusGeometry(0.42, 0.06, 8, 28).rotateX(Math.PI / 2),
    move(-5.9, DECK_TOP + 0.21, 0),
  )

  return builder
}

/** The turning half of the lidar: a drum with a window for the laser and one for the sensor. */
function buildLidar(spec: RobotSpec): MovingPart {
  const builder = new PartBuilder()
  builder.add('plastic', new CylinderGeometry(2.75, 2.85, 1.5, 44), move(0, 0.75, 0))
  builder.add('plastic', new CylinderGeometry(2.45, 2.75, 0.25, 44), move(0, 1.62, 0))
  builder.add('accent', new CylinderGeometry(1.5, 1.5, 0.08, 36), move(0, 1.78, 0))
  builder.add('wireWhite', box(1.1, 0.04, 0.16, 0.01), move(0.55, 1.84, 0))
  builder.add('lens', box(0.4, 0.95, 1.5, 0.12), move(2.62, 0.75, 0.95))
  builder.add('lens', box(0.4, 0.95, 0.9, 0.12), move(2.62, 0.75, -1))
  builder.add('glowRed', box(0.1, 0.2, 0.2, 0.02), move(2.82, 0.75, -1))

  return {
    builder,
    motion: 'spin',
    position: new Vector3(0, LIDAR_Y * spec.partScale, 0),
    speed: 11,
  }
}

/** The round robot from the stress plot: white parts, orange details and a lidar. */
export const ORBIT_DESIGN: RobotDesign = {
  id: 'orbit',
  palette: {
    print: '#dedbd4',
    accent: '#ee7424',
    servo: '#1c1d21',
    label: { color: '#1f3d57', name: 'DS3218' },
    battery: '#1d8a9c',
    shell: '#dedbd4',
  },
  faces: BOARDS,
  buildLimb: (spec) => buildServoLeg(spec, 'taper'),
  buildChassis,
  buildElectronics,
  buildMovingParts: (spec) => [buildLidar(spec)],

  cables: CABLES,
}
