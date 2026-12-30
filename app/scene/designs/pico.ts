import { CylinderGeometry, Matrix4, SphereGeometry, TorusGeometry, Vector3 } from 'three'

import type { RobotSpec } from '~/sim/robots'

import { CircuitBoard, createBatteryLabel } from '../circuit-board'
import { addSmallPart, bar } from '../electronics'
import { buildServoLeg } from '../leg-parts'
import type { MaterialName } from '../materials'
import { move, PartBuilder } from '../part-builder'
import { addScrew, box, circleHole, plate, rod, wire } from '../shapes'
import { addCableTies, addHips, addPlugs, DECK_THICKNESS, DECK_TOP, deckOutline } from './design'
import type { Cables, RobotDesign } from './design'

const UP = new Vector3(0, 1, 0)
const LAY = new Matrix4().makeRotationX(-Math.PI / 2)
const TOP = DECK_TOP + 0.2

/** The middle of the body. The same purple board also carries the legs. */
const BODY_BOARD = new CircuitBoard(
  {
    width: 11,
    depth: 5.2,
    color: 'purple',
    chips: [
      {
        x: -2.1,
        z: 0,
        width: 1.3,
        depth: 1.3,
        legs: 16,
        sides: 4,
        print: ['PICO', 'SERVO 18', 'V2'],
      },
      { x: -3.9, z: 1.4, width: 0.55, depth: 0.42, legs: 4, sides: 2, print: ['5V'] },
      { x: 3.2, z: 1.75, width: 0.7, depth: 0.42, legs: 7, sides: 2, print: ['GYRO'] },
    ],
    headers: [
      { kind: 'pins', x: -2.1, z: -2.2, columns: 9, label: 'LEFT' },
      { kind: 'pins', x: -2.1, z: 2.2, columns: 9, label: 'RIGHT' },
    ],
    texts: [
      { text: 'pico', x: 3.6, z: -1.65, size: 0.6 },
      { text: 'made by hand', x: 3.6, z: -1.1, size: 0.2 },
    ],
    taken: [
      { x: 1, z: 0, width: 2.4, depth: 2.7 },
      { x: 4.2, z: 0.2, width: 2.4, depth: 2 },
      { x: -4.9, z: 0, width: 1.2, depth: 1.2 },
      { x: -4.6, z: -1.6, width: 1.2, depth: 1.2 },
    ],
    smallParts: 60,
  },
  move(0, TOP, 0),
)

const BATTERY_LABELS = [-1, 1].map((side) =>
  createBatteryLabel(
    move(0, -0.35, side * 1.96).multiply(
      new Matrix4()
        .makeRotationY(side < 0 ? Math.PI : 0)
        .multiply(new Matrix4().makeRotationX(Math.PI / 2)),
    ),
    6,
    1.5,
    {
      background: '#d7dadf',
      color: '#17181b',
      title: 'LiPo 3.7 V',
      lines: ['600 mAh', 'Handle with care'],
    },
  ),
)

function buildChassis(spec: RobotSpec): PartBuilder {
  const builder = new PartBuilder()
  const shape = deckOutline(spec, 0.9, true)

  for (const x of [-7, 7]) {
    shape.holes.push(circleHole(x, 0, 0.5))
  }

  builder.add('boardPurple', plate(shape, DECK_THICKNESS), move(0, 2, 0).multiply(LAY))
  builder.add('print', plate(shape, DECK_THICKNESS), move(0, -DECK_TOP, 0).multiply(LAY))
  addHips(builder, spec)

  for (const x of [-6.6, 6.6]) {
    for (const z of [-2.7, 2.7]) {
      builder.add('gold', rod(new Vector3(x, -2, z), new Vector3(x, 2, z), 0.3))
      addScrew(builder, new Vector3(x, DECK_TOP, z), UP)
      addScrew(builder, new Vector3(x, -DECK_TOP, z), UP.clone().negate())
    }
  }

  return builder
}

/** A radio module under a steel cover, with its antenna drawn on the board. */
function addRadio(builder: PartBuilder): void {
  builder.add('plastic', box(2.2, 0.14, 2.5, 0.03), move(1, TOP + 0.07, 0))
  builder.add('steel', box(1.95, 0.3, 1.75, 0.06), move(1, TOP + 0.26, 0.3))
  builder.addFine('spot', bar(1.1, 0.006, 0.2), move(1, TOP + 0.413, 0.1))
  builder.addFine('spot', bar(0.7, 0.006, 0.12), move(0.8, TOP + 0.413, 0.5))

  for (let bend = 0; bend < 6; bend += 1) {
    const x = 0.2 + bend * 0.32
    builder.addFine('gold', bar(0.05, 0.01, 0.42), move(x, TOP + 0.145, -0.94))

    if (bend < 5) {
      const z = bend % 2 === 0 ? -1.13 : -0.75
      builder.addFine('gold', bar(0.37, 0.01, 0.05), move(x + 0.16, TOP + 0.145, z))
    }
  }

  for (const side of [-1, 1]) {
    for (let pad = 0; pad < 10; pad += 1) {
      builder.addFine(
        'gold',
        bar(0.05, 0.08, 0.12),
        move(1 + side * 1.12, TOP + 0.05, -0.4 + pad * 0.17),
      )
    }
  }
}

/** A small screen stands at the front and shows two eyes. */
function addScreen(builder: PartBuilder): void {
  const lean = move(8, TOP + 1.7, 0).multiply(new Matrix4().makeRotationZ(0.16))
  const place = (x: number, y: number, z: number): Matrix4 => lean.clone().multiply(move(x, y, z))

  builder.add('boardPurple', box(0.2, 3.2, 4.6, 0.06), place(0, 0, 0))
  builder.add('lens', box(0.18, 2.3, 4.2, 0.05), place(0.18, 0.2, 0))
  builder.add('gold', bar(0.05, 0.16, 1.6), place(0.12, -1.35, 0))

  for (const z of [-1, 1]) {
    builder.add('glowBlue', box(0.05, 1.25, 0.95, 0.02), place(0.28, 0.25, z))
    builder.add('wireWhite', bar(0.04, 0.32, 0.26), place(0.31, 0.6, z + 0.2))
    addScrew(builder, new Vector3(0.12, 1.4, z * 2.05), new Vector3(1, 0, 0), lean)
  }

  builder.add('glowBlue', bar(0.04, 0.12, 0.7), place(0.28, -0.7, 0))

  for (const z of [-0.45, -0.15, 0.15, 0.45]) {
    const lead = [
      new Vector3(7.8, TOP + 0.5, z),
      new Vector3(7.1, TOP + 1, z),
      new Vector3(6, TOP + 0.05, z),
    ]
    builder.add(z < 0 ? 'wireRed' : 'wireBlue', wire(lead, 0.07))
  }
}

/** Lights in a ring, a buzzer, a button and the charging socket at the back. */
function addExtras(builder: PartBuilder): void {
  const colors: readonly MaterialName[] = ['glowRed', 'glowWarm', 'glowGreen', 'glowBlue']

  for (let light = 0; light < 8; light += 1) {
    const angle = (light / 8) * Math.PI * 2
    const at = move(4.2 + Math.cos(angle) * 0.75, TOP, 0.2 + Math.sin(angle) * 0.75)
    builder.add('wireWhite', bar(0.3, 0.12, 0.3), at.clone().multiply(move(0, 0.06, 0)))
    builder.add(
      colors[light % 4] ?? 'glowBlue',
      bar(0.18, 0.05, 0.18),
      at.multiply(move(0, 0.14, 0)),
    )
  }

  builder.add('plastic', new CylinderGeometry(0.5, 0.5, 0.5, 26), move(-4.6, TOP + 0.25, -1.6))
  builder.add('spot', new CylinderGeometry(0.1, 0.1, 0.02, 14), move(-4.6, TOP + 0.51, -1.6))
  builder.add('steel', bar(0.55, 0.22, 0.55), move(-4.7, TOP + 0.11, 0))
  builder.add('wireYellow', new CylinderGeometry(0.17, 0.17, 0.2, 18), move(-4.7, TOP + 0.3, 0))
  builder.add('steel', box(0.8, 0.34, 0.95, 0.14), move(-7.9, TOP + 0.17, 0))
  builder.add('lens', box(0.04, 0.18, 0.7, 0.06), move(-8.3, TOP + 0.17, 0))

  for (const z of [-0.95, 0.95]) {
    addSmallPart(builder, move(-7.6, TOP - 0.18, z), 'light')
  }

  // A tail made of a springy antenna.
  const tail = [
    new Vector3(-7.4, TOP, 1.6),
    new Vector3(-8.6, TOP + 2.6, 1.8),
    new Vector3(-10.8, TOP + 5.2, 1.6),
  ]
  builder.add('plastic', wire(tail, 0.11))
  builder.add('glowGreen', new SphereGeometry(0.36, 18, 12), move(-10.8, TOP + 5.2, 1.6))
  builder.add(
    'gold',
    new TorusGeometry(0.24, 0.08, 8, 18).rotateX(Math.PI / 2),
    move(-7.4, TOP - 0.12, 1.6),
  )

  builder.add('battery', box(8.6, 2.2, 3.9, 0.35), move(0, -0.35, 0))
  builder.add('rubber', box(0.6, 2.4, 4.05, 0.1), move(-3.6, -0.35, 0))
  builder.add('rubber', box(0.6, 2.4, 4.05, 0.1), move(3.6, -0.35, 0))
}

const CABLES: Cables = {
  strands: ['#f5a623', '#d33a22', '#6b3a1e'],
  startCable(mount, slotIndex) {
    const side = Math.sign(mount.z)
    const place = Math.sign(mount.x) * 0.76 - 2.1 + slotIndex * 0.254
    const x = Math.round((place + 2.1) / 0.254) * 0.254 - 2.1
    const points = [new Vector3(x, TOP + 0.75, side * 2.2), new Vector3(x, TOP + 1.7, side * 2.2)]

    if (mount.x > 0) {
      points.push(new Vector3(2.2 + slotIndex * 0.25, TOP + 1.6, side * (3 + slotIndex * 0.2)))
    }

    return points
  },
}

function buildElectronics(spec: RobotSpec): PartBuilder {
  const builder = new PartBuilder()
  BODY_BOARD.addTo(builder)
  addRadio(builder)
  addScreen(builder)
  addExtras(builder)
  addCableTies(builder, spec)
  addPlugs(builder, spec, CABLES)

  return builder
}

/** A tiny robot whose body is one purple circuit board, with eyes on a screen. */
export const PICO_DESIGN: RobotDesign = {
  id: 'pico',
  palette: {
    print: '#b4d334',
    accent: '#5b3aa0',
    servo: '#2a63c4',
    label: { color: '#e9ecf1', name: '3.7 g' },
    battery: '#c3c8d0',
    shell: '#5b3aa0',
  },
  faces: [BODY_BOARD, ...BATTERY_LABELS],
  buildLimb: (spec) => buildServoLeg(spec, 'claw'),
  buildChassis,
  buildElectronics,

  cables: CABLES,
}
