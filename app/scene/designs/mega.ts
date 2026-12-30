import {
  ConeGeometry,
  CylinderGeometry,
  Matrix4,
  Path,
  Shape,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three'

import { CircuitBoard, createBatteryLabel } from '../circuit-board'
import { addCan, addCoil, addPlug, addScrewTerminal, addUsbSocket, bar } from '../electronics'
import { buildServoLeg } from '../leg-parts'
import { move, PartBuilder } from '../part-builder'
import type { MaterialName } from '../materials'
import { addScrew, box, circleHole, plate, polygon, rod, wire } from '../shapes'
import { addCableTies, addHips, addPlugs, DECK_THICKNESS, DECK_TOP, deckOutline } from './design'
import type { Cables, RobotDesign } from './design'
import type { RobotSpec } from '~/sim/robots'

const BOARD_Y = DECK_TOP + 0.55
const UP = new Vector3(0, 1, 0)

const JUMPER_COLORS: readonly MaterialName[] = [
  'wireRed',
  'wireYellow',
  'wireGreen',
  'wireBlue',
  'wireWhite',
  'wireBlack',
  'wireYellow',
  'wireBlue',
]

/** A long hole with trimmed corners. */
function slot(x: number, y: number, length: number, width: number, angle: number): Path {
  const half = length / 2
  const side = width / 2
  const cut = width * 0.35
  const origin = new Vector2()
  const corners = [
    new Vector2(-half, -side + cut),
    new Vector2(-half + cut, -side),
    new Vector2(half - cut, -side),
    new Vector2(half, -side + cut),
    new Vector2(half, side - cut),
    new Vector2(half - cut, side),
    new Vector2(-half + cut, side),
    new Vector2(-half, side - cut),
  ]

  return polygon(
    new Path(),
    corners.map((corner) => corner.rotateAround(origin, angle).add(new Vector2(x, y))),
  )
}

function deckShape(spec: RobotSpec): Shape {
  const shape = deckOutline(spec, 0.88, true)
  shape.holes.push(circleHole(0, 0, 0.9))

  for (const signX of [1, -1]) {
    shape.holes.push(slot(signX * 9.6, 0, 2.6, 0.9, Math.PI / 2))

    for (const signY of [1, -1]) {
      shape.holes.push(
        slot(signX * 4.6, signY * 1.9, 3.6, 1.1, signX * signY * 0.38),
        circleHole(signX * 4.1, signY * 4, 0.32),
        circleHole(signX * 5.3, signY * 4, 0.32),
        circleHole(signX * 7.7, signY * 3.6, 0.32),
      )
    }
  }

  shape.holes.push(slot(0, 3.3, 2, 1, Math.PI / 2), slot(0, -3.3, 2, 1, Math.PI / 2))

  return shape
}

/** Side wall between the decks, with a row of holes. */
function railShape(): Shape {
  const shape = polygon(new Shape(), [
    new Vector2(-1.7, -2),
    new Vector2(1.7, -2),
    new Vector2(1.7, 2),
    new Vector2(-1.7, 2),
  ])

  for (const x of [-0.85, 0.85]) {
    shape.holes.push(circleHole(x, -0.9, 0.5), circleHole(x, 0.7, 0.5))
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

  const rail = railShape()

  for (const x of [-4.6, 4.6]) {
    for (const z of [-4.35, 4.13]) {
      builder.add('print', plate(rail, 0.22), move(x, 0, z))
    }
  }

  for (const x of [-7.1, 7.1]) {
    for (const z of [-3.1, 3.1]) {
      builder.add('steel', rod(new Vector3(x, -2, z), new Vector3(x, 2, z), 0.22))
      addScrew(builder, new Vector3(x, DECK_TOP, z), UP)
      addScrew(builder, new Vector3(x, -DECK_TOP, z), UP.clone().negate())
    }
  }

  return builder
}

/** The Arduino Mega. Sizes and places are close to the real board. */
const CONTROLLER = new CircuitBoard(
  {
    width: 10.2,
    depth: 5.3,
    color: 'blue',
    chips: [
      {
        x: -1.1,
        z: 0.1,
        width: 1.4,
        depth: 1.4,
        legs: 25,
        sides: 4,
        print: ['ATMEL', 'MEGA2560', '16AU'],
      },
      { x: 3, z: -0.55, width: 0.52, depth: 0.52, legs: 8, sides: 4, print: ['16U2', 'MU'] },
      { x: 1.6, z: -1.2, width: 0.65, depth: 0.36, legs: 3, sides: 2, print: ['NCP1117'] },
      { x: 0.9, z: 1.35, width: 0.5, depth: 0.4, legs: 4, sides: 2, print: ['LM358'] },
    ],
    headers: [
      { kind: 'socket', x: -1.75, z: -2.4, columns: 10, label: 'PWM' },
      { kind: 'socket', x: 0.75, z: -2.4, columns: 8, label: 'COMMUNICATION' },
      { kind: 'socket', x: -1.75, z: 2.4, columns: 8, label: 'ANALOG IN' },
      { kind: 'socket', x: 0.75, z: 2.4, columns: 8, label: 'POWER' },
      { kind: 'pins', x: 2.9, z: 0.35, columns: 3, rows: 2, label: 'ICSP' },
    ],
    texts: [
      { text: 'MEGA', x: 0.75, z: -0.3, size: 0.42 },
      { text: '2560', x: 0.75, z: 0.12, size: 0.26 },
    ],
    taken: [
      { x: 4.6, z: -1.55, width: 1.9, depth: 1.4 },
      { x: 4.4, z: 1.65, width: 1.6, depth: 1.1 },
      { x: 2.55, z: 1.15, width: 0.8, depth: 0.8 },
      { x: 3.35, z: 1.8, width: 0.8, depth: 0.8 },
      { x: 0.45, z: 0.72, width: 1.2, depth: 0.5 },
      { x: -2.75, z: -1.4, width: 0.75, depth: 0.75 },
    ],
    smallParts: 58,
  },
  move(5.3, BOARD_Y + 0.08, 0),
)

const SHIELD = new CircuitBoard(
  { width: 3.7, depth: 5.2, color: 'blue', smallParts: 0 },
  move(0.2, BOARD_Y + 1.13, 0),
)

/** Two side boards take the servo plugs: one row each for ground, power and signal. */
const SERVO_BOARDS = [-1, 1].map(
  (side) =>
    new CircuitBoard(
      {
        width: 4.2,
        depth: 1.6,
        color: 'green',
        headers: [{ kind: 'pins', x: 0, z: 0, columns: 10, rows: 3, pitch: 0.3 }],
        smallParts: 6,
      },
      move(0, BOARD_Y + 0.08, side * 4.1),
    ),
)

const REGULATOR = new CircuitBoard(
  {
    width: 2.4,
    depth: 4.4,
    color: 'green',
    chips: [
      { x: 0.45, z: -1.6, width: 0.5, depth: 0.4, legs: 4, sides: 2, print: ['DC-DC', 'E1'] },
    ],
    texts: [{ text: '6V 20A', x: -0.3, z: 0.98, size: 0.16 }],
    taken: [
      { x: 0.4, z: 1.5, width: 1, depth: 1 },
      { x: -0.6, z: 1.6, width: 0.7, depth: 0.7 },
      { x: -0.4, z: 0.2, width: 1.4, depth: 1.4 },
      { x: -0.6, z: -1.55, width: 0.8, depth: 1.2 },
      { x: 0.75, z: -0.4, width: 0.4, depth: 2 },
    ],
    smallParts: 14,
  },
  move(-3.7, BOARD_Y + 0.08, 0),
)

const BOARDS = [CONTROLLER, SHIELD, ...SERVO_BOARDS, REGULATOR]

const BATTERY_LABELS = [-1, 1].map((side) =>
  createBatteryLabel(
    move(-0.4, -0.42, side * 2.01).multiply(
      new Matrix4()
        .makeRotationY(side < 0 ? Math.PI : 0)
        .multiply(new Matrix4().makeRotationX(Math.PI / 2)),
    ),
    6.4,
    2,
    {
      background: '#e0a526',
      color: '#17181b',
      title: 'LiPo 3S 11.1 V',
      lines: ['5000 mAh   50C', 'Do not puncture or short'],
    },
  ),
)

function addController(builder: PartBuilder): void {
  const top = BOARD_Y + 0.08
  addUsbSocket(builder, move(9.9, top, -1.55))

  // Power socket: a block with a round front and a pin in the middle.
  builder.add('plastic', box(1.4, 1.1, 0.95, 0.06), move(9.9, top + 0.55, 1.65))
  const forward = new Matrix4().makeRotationZ(-Math.PI / 2)
  const disc = (radius: number, length: number) => new CylinderGeometry(radius, radius, length, 28)
  builder.add('spot', disc(0.36, 0.12), move(10.57, top + 0.57, 1.65).multiply(forward))
  builder.add('steel', disc(0.3, 0.13), move(10.57, top + 0.57, 1.65).multiply(forward))
  builder.add('lens', disc(0.25, 0.14), move(10.57, top + 0.57, 1.65).multiply(forward))
  builder.addFine('steel', disc(0.06, 0.16), move(10.58, top + 0.57, 1.65).multiply(forward))

  addCan(builder, move(7.85, top, 1.15), 0.31, 0.62)
  addCan(builder, move(8.65, top, 1.8), 0.31, 0.62)

  // Crystal with its frequency, and the reset button on four legs.
  builder.add('steel', box(1, 0.3, 0.38, 0.13), move(5.75, top + 0.15, 0.72))
  builder.add('steel', bar(0.58, 0.2, 0.58), move(2.55, top + 0.1, -1.4))
  builder.add('wireRed', disc(0.16, 0.16), move(2.55, top + 0.26, -1.4))

  for (const x of [-0.34, 0.34]) {
    for (const z of [-0.2, 0.2]) {
      builder.addFine('steel', bar(0.12, 0.03, 0.08), move(2.55 + x, top + 0.02, -1.4 + z))
      builder.addFine('spot', disc(0.045, 0.012), move(2.55 + x * 0.65, top + 0.202, -1.4 + z))
    }
  }

  for (const x of [0.7, 9]) {
    for (const z of [-2.2, 2.2]) {
      builder.add('steel', rod(new Vector3(x, DECK_TOP, z), new Vector3(x, BOARD_Y, z), 0.16))
    }
  }
}

/** The servo shield on top of the controller: a dense block of light pin headers. */
function addShield(builder: PartBuilder): void {
  const top = BOARD_Y + 1.13

  for (let column = 0; column < 7; column += 1) {
    const x = -1.25 + column * 0.45
    builder.add('pins', bar(0.34, 0.33, 4.4), move(x, top + 0.165, 0))

    for (let row = 0; row < 14; row += 1) {
      const z = -2.05 + row * 0.315
      builder.addFine('pins', box(0.37, 0.35, 0.295, 0.04), move(x, top + 0.175, z))
      builder.add('gold', bar(0.06, 0.56, 0.06), move(x, top + 0.58, z))
      builder.addFine('steel', new ConeGeometry(0.07, 0.1, 8), move(x, top - 0.2, z))
    }
  }

  for (const side of [-1, 1]) {
    addScrew(builder, new Vector3(-1.86, BOARD_Y + 0.08, side * 4.1), UP)
    addScrew(builder, new Vector3(1.86, BOARD_Y + 0.08, side * 4.1), UP)
  }
}

function addPower(builder: PartBuilder): void {
  // Voltage regulator with a coil, and colored jumpers over to the shield.
  const top = BOARD_Y + 0.08
  addCan(builder, move(-3.3, top, 1.5), 0.45, 0.95)
  addCan(builder, move(-4.3, top, 1.6), 0.3, 0.72)
  addScrewTerminal(
    builder,
    move(-4.38, top, -1.55).multiply(new Matrix4().makeRotationY(-Math.PI / 2)),
    2,
  )
  addCoil(builder, move(-4.1, top, 0.2), 0.42, 0.17)
  builder.add('glowRed', bar(0.16, 0.07, 0.1), move(-4.7, top + 0.04, 1))

  JUMPER_COLORS.forEach((color, index) => {
    const from = new Vector3(-1.75, BOARD_Y + 1.35, -1.5 + index * 0.36)
    const to = new Vector3(-3, BOARD_Y + 0.2, -1.25 + index * 0.24)
    const peak = new Vector3(-2.75, BOARD_Y + 2.1 + (index % 3) * 0.16, -1.45 + index * 0.32)
    builder.add(color, wire([from, peak, to], 0.06))
    addPlug(builder, from, peak, 1)
    builder.addFine('steel', new ConeGeometry(0.1, 0.16, 10), move(to.x, top + 0.08, to.z))
  })

  // Pin fin heatsink.
  builder.add('plastic', box(3.6, 0.45, 4.9, 0.05), move(-7, BOARD_Y + 0.05, 0))

  for (let column = 0; column < 7; column += 1) {
    for (let row = 0; row < 10; row += 1) {
      const x = -8.5 + column * 0.5
      const z = -2.15 + row * 0.478
      builder.add('plastic', box(0.24, 1, 0.24, 0.03), move(x, BOARD_Y + 0.7, z))
    }
  }

  // Power switch and a push button at the back.
  const tail = new Vector3(-9.9, DECK_TOP, 0)
  builder.add('steel', new CylinderGeometry(0.42, 0.42, 0.16, 6), move(tail.x, tail.y + 0.08, 0))
  builder.add('steel', new CylinderGeometry(0.28, 0.28, 0.45, 16), move(tail.x, tail.y + 0.3, 0))
  builder.add('steel', rod(tail, new Vector3(-10.25, DECK_TOP + 1.35, 0), 0.12))

  for (const z of [-1.7, 1.7]) {
    builder.add(
      'steel',
      new TorusGeometry(0.34, 0.08, 8, 20).rotateX(Math.PI / 2),
      move(-9.7, DECK_TOP + 0.05, z),
    )
    builder.add(
      z < 0 ? 'glowBlue' : 'plastic',
      new CylinderGeometry(0.27, 0.27, 0.14, 18),
      move(-9.7, DECK_TOP + 0.06, z),
    )
  }

  // Battery between the decks, held by two straps, with its plug at the side.
  builder.add('battery', box(11.5, 2.9, 4, 0.3), move(-0.5, -0.45, 0))

  for (const x of [-4.2, 3.4]) {
    builder.add('rubber', box(0.9, 3.05, 4.15, 0.12), move(x, -0.45, 0))
  }

  // The two halves of the yellow power plug, with grips on both sides.
  builder.add('connector', box(0.8, 0.86, 1, 0.1), move(2, 0.2, 4.9))
  builder.add('connector', box(0.76, 0.78, 0.92, 0.08), move(2.84, 0.2, 4.9))

  for (let rib = 0; rib < 5; rib += 1) {
    const x = 1.74 + rib * 0.13
    builder.addFine('connector', bar(0.05, 0.6, 1.05), move(x, 0.2, 4.9))
  }

  for (const [y, color] of [
    [0.4, 'wireRed'],
    [0.04, 'wireBlack'],
  ] as const) {
    const sleeve = new Matrix4().makeRotationZ(Math.PI / 2)
    builder.add(
      color,
      new CylinderGeometry(0.21, 0.21, 0.5, 16),
      move(3.4, y, 4.9).multiply(sleeve),
    )
  }

  for (const [index, color] of (['wireRed', 'wireBlack'] as const).entries()) {
    const height = 0.4 - index * 0.36
    const lead = [
      new Vector3(5.1, height, 0.9),
      new Vector3(6.4, height, 2.4),
      new Vector3(5.2, height, 4.7),
      new Vector3(3.3, height, 4.9),
    ]
    builder.add(color, wire(lead, 0.17))
  }
}

const CABLES: Cables = {
  strands: ['#ff9a2e', '#d6401c', '#6e3218'],
  startCable(mount, slotIndex) {
    const side = Math.sign(mount.z)
    const forward = Math.sign(mount.x)
    const x = forward * 0.95 + slotIndex * 0.3
    const points = [new Vector3(x, 3.7, side * 4.1), new Vector3(x, 4.7, side * 4.1)]

    // Corner legs are further away, so their cables arc along the edge of the deck.
    if (forward !== 0) {
      const middle = forward * (4.4 + slotIndex * 0.3)
      points.push(new Vector3(middle, 4.2 + slotIndex * 0.3, side * (4.5 + slotIndex * 0.2)))
    }

    return points
  },
}

function buildElectronics(spec: RobotSpec): PartBuilder {
  const builder = new PartBuilder()
  BOARDS.forEach((board) => board.addTo(builder))
  addController(builder)
  addShield(builder)
  addPower(builder)
  addCableTies(builder, spec)
  addPlugs(builder, spec, CABLES)

  return builder
}

/** The robot from the photo: black printed parts, an Arduino Mega and orange servo cables. */
export const MEGA_DESIGN: RobotDesign = {
  id: 'mega',
  palette: {
    print: '#1b1b1d',
    accent: '#2a2a2d',
    servo: '#0f0f11',
    label: { color: '#43214f', name: 'MG996R' },
    battery: '#262a31',
    shell: '#1b1b1d',
  },
  buildLimb: (spec) => buildServoLeg(spec, 'truss'),
  faces: [...BOARDS, ...BATTERY_LABELS],
  buildChassis,
  buildElectronics,

  cables: CABLES,
}
