import {
  CylinderGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three'

import type { RobotSpec } from '~/sim/robots'

import { CircuitBoard, createBatteryLabel } from '../circuit-board'
import { bar } from '../electronics'
import { buildServoLeg } from '../leg-parts'
import { move, PartBuilder } from '../part-builder'
import { addScrew, box, circleHole, plate, rod, wire } from '../shapes'
import { addCableTies, addHips, addPlugs, DECK_THICKNESS, DECK_TOP, deckOutline } from './design'
import type { Cables, RobotDesign } from './design'

/** The shell is half of an ellipsoid that stands on the deck. */
const SHELL = new Vector3(8.7, 4.7, 5.5)
const SHELL_Y = DECK_TOP + 0.35
const UP = new Vector3(0, 1, 0)

/** Directions of the spots on the right side. The left side mirrors them. */
const SPOTS = [
  { direction: new Vector3(0.52, 0.62, 0.52), size: 0.2 },
  { direction: new Vector3(0, 0.72, 0.66), size: 0.25 },
  { direction: new Vector3(-0.5, 0.6, 0.56), size: 0.21 },
  { direction: new Vector3(-0.72, 0.68, 0.24), size: 0.15 },
  { direction: new Vector3(0.2, 0.34, 0.92), size: 0.15 },
]

/** The ultrasonic sensor stands up and faces forward. */
const SONAR = new CircuitBoard(
  {
    width: 4.7,
    depth: 2.1,
    color: 'blue',
    texts: [{ text: 'HC-SR04', x: 0, z: -0.2, size: 0.17 }],
    taken: [
      { x: -1.3, z: 0, width: 1.7, depth: 1.7 },
      { x: 1.3, z: 0, width: 1.7, depth: 1.7 },
      { x: 0, z: -0.6, width: 0.9, depth: 0.4 },
      { x: 0, z: 0.85, width: 1.2, depth: 0.3 },
    ],
    smallParts: 12,
  },
  move(10.5, 3.95, 0)
    .multiply(new Matrix4().makeRotationZ(-Math.PI / 2))
    .multiply(new Matrix4().makeRotationY(Math.PI / 2)),
)

const CHARGER = new CircuitBoard(
  {
    width: 2.6,
    depth: 3.2,
    color: 'green',
    chips: [
      { x: 0.2, z: -0.55, width: 0.55, depth: 0.42, legs: 4, sides: 2, print: ['TP4056', '42B'] },
    ],
    texts: [{ text: 'CHARGE 5V', x: 0.35, z: 0.1, size: 0.17 }],
    taken: [
      { x: -1.1, z: -0.7, width: 1, depth: 1.1 },
      { x: -1, z: 0.75, width: 0.9, depth: 1 },
      { x: -0.8, z: 1.05, width: 0.9, depth: 0.7 },
    ],
    smallParts: 16,
  },
  move(-8.2, DECK_TOP + 0.28, 0),
)

const BOARDS = [SONAR, CHARGER]

const BATTERY_LABELS = [-1, 1].map((side) =>
  createBatteryLabel(
    move(-0.5, -0.7, side * 1.81).multiply(
      new Matrix4()
        .makeRotationY(side < 0 ? Math.PI : 0)
        .multiply(new Matrix4().makeRotationX(Math.PI / 2)),
    ),
    5,
    1.5,
    {
      background: '#e8b83a',
      color: '#17181b',
      title: 'Li-ion 7.4 V',
      lines: ['1500 mAh   25C', 'Charge at 8.4 V only'],
    },
  ),
)

function buildChassis(spec: RobotSpec): PartBuilder {
  const builder = new PartBuilder()
  const lay = new Matrix4().makeRotationX(-Math.PI / 2)
  const shape = deckOutline(spec, 0.86, true)

  for (const x of [-5.6, -2.8, 0, 2.8, 5.6]) {
    shape.holes.push(circleHole(x, 0, 0.85))
  }

  for (const y of [DECK_TOP - DECK_THICKNESS, -DECK_TOP]) {
    builder.add('print', plate(shape, DECK_THICKNESS), move(0, y, 0).multiply(lay))
  }

  addHips(builder, spec)

  for (const x of [-7.4, 7.4]) {
    for (const z of [-2.4, 2.4]) {
      builder.add('accent', rod(new Vector3(x, -2, z), new Vector3(x, 2, z), 0.26))
      addScrew(builder, new Vector3(x, DECK_TOP, z), UP)
      addScrew(builder, new Vector3(x, -DECK_TOP, z), UP.clone().negate())
    }
  }

  return builder
}

function addShell(builder: PartBuilder): void {
  const base = move(-0.6, SHELL_Y, 0)
  const dome = new SphereGeometry(1, 56, 24, 0, Math.PI * 2, 0, Math.PI / 2)
  builder.add('shell', dome.scale(SHELL.x, SHELL.y, SHELL.z), base)

  // The seam between the wings and the rim around the bottom.
  const seam = new TorusGeometry(1.003, 0.014, 6, 56, Math.PI)
  builder.add('spot', seam.scale(SHELL.x, SHELL.y, 7), base)
  const rim = new TorusGeometry(1, 0.03, 8, 72).rotateX(Math.PI / 2)
  builder.add('spot', rim.scale(SHELL.x, 7, SHELL.z), base)

  for (const { direction, size } of SPOTS) {
    for (const side of [-1, 1]) {
      const toward = direction
        .clone()
        .setZ(direction.z * side)
        .normalize()
      const cap = new SphereGeometry(1.006, 22, 6, 0, Math.PI * 2, 0, size)
      cap.applyQuaternion(new Quaternion().setFromUnitVectors(UP, toward))
      builder.add('spot', cap.scale(SHELL.x, SHELL.y, SHELL.z), base)
    }
  }

  // Four short posts carry it.
  for (const x of [-5, 4]) {
    for (const z of [-3, 3]) {
      const foot = new Vector3(x, DECK_TOP, z)
      builder.add('steel', rod(foot, foot.clone().setY(SHELL_Y + 1.6), 0.18))
    }
  }
}

/** A dark head with an ultrasonic sensor for eyes, two lamps and a pair of antennae. */
function addHead(builder: PartBuilder): void {
  const forward = new Matrix4().makeRotationZ(-Math.PI / 2)
  const disc = (radius: number, length: number) => new CylinderGeometry(radius, radius, length, 28)
  const eyeY = 3.95

  builder.add('spot', new SphereGeometry(1, 32, 20).scale(2.9, 2.35, 3.1), move(8, 3.35, 0))

  for (const z of [-1.3, 1.3]) {
    builder.add('steel', disc(0.84, 1.15), move(11, eyeY, z).multiply(forward))
    builder.add('plastic', disc(0.7, 1.19), move(11, eyeY, z).multiply(forward))
    builder.add('steel', disc(0.3, 1.21), move(11, eyeY, z).multiply(forward))
    builder.add(
      'steel',
      new TorusGeometry(0.78, 0.07, 8, 28).rotateY(Math.PI / 2),
      move(11.56, eyeY, z),
    )

    // A wire mesh covers each eye.
    for (let line = -4; line <= 4; line += 1) {
      const offset = line * 0.15
      const length = 2 * Math.sqrt(0.7 ** 2 - offset ** 2)
      builder.addFine('capacitor', bar(0.014, length, 0.018), move(11.615, eyeY, z + offset))
      builder.addFine('capacitor', bar(0.014, 0.018, length), move(11.62, eyeY + offset, z))
    }

    const lamp = move(10.75, eyeY - 1.5, z * 1.35)
    builder.add('steel', disc(0.3, 0.5), lamp.clone().multiply(forward))
    builder.add('glowBlue', new SphereGeometry(0.24, 14, 10), move(11, eyeY - 1.5, z * 1.35))

    const antenna = [
      new Vector3(8.4, 5.3, z * 0.75),
      new Vector3(9.2, 6.9, z * 1.1),
      new Vector3(10.9, 7.9, z * 1.75),
    ]
    builder.add('spot', wire(antenna, 0.09))
    builder.add('accent', new SphereGeometry(0.34, 16, 12), move(10.9, 7.9, z * 1.75))
  }

  builder.add('steel', box(0.1, 0.3, 0.8, 0.05), move(10.52, eyeY + 0.72, 0))

  for (let pin = 0; pin < 4; pin += 1) {
    builder.add(
      'connector',
      box(0.35, 0.07, 0.07, 0.01),
      move(10.15, eyeY - 0.85, -0.4 + pin * 0.26),
    )
  }
}

/** A small battery, a charging socket and a switch at the back. */
function addTail(builder: PartBuilder): void {
  builder.add('battery', box(9.5, 2.3, 3.6, 0.3), move(-0.5, -0.7, 0))
  builder.add('steel', box(0.8, 0.36, 0.95, 0.12), move(-9.35, DECK_TOP + 0.45, -0.7))
  builder.add('lens', box(0.06, 0.16, 0.7, 0.04), move(-9.77, DECK_TOP + 0.45, -0.7))
  builder.add('plastic', box(0.7, 0.4, 0.9, 0.04), move(-9.2, DECK_TOP + 0.45, 0.75))
  builder.add('steel', box(0.3, 0.3, 0.25, 0.03), move(-9.6, DECK_TOP + 0.5, 0.65))
  builder.add('glowGreen', box(0.16, 0.12, 0.16, 0.02), move(-9.3, DECK_TOP + 0.34, 0.05))

  for (const [index, color] of (['wireRed', 'wireBlack'] as const).entries()) {
    const z = index * 0.35 - 0.2
    const lead = [
      new Vector3(-5.2, 0, z),
      new Vector3(-7.6, 0.4, z * 2),
      new Vector3(-9.9, 1.4, z * 2),
      new Vector3(-9, DECK_TOP + 0.3, z + 1.2),
    ]
    builder.add(color, wire(lead, 0.13))
  }
}

const CABLES: Cables = {
  strands: ['#f59a2a', '#c23a1b', '#5f2d17'],
  startCable(mount, slotIndex, scale) {
    const outward = new Vector3(Math.cos(mount.angle), 0, -Math.sin(mount.angle))
    const across = new Vector3(-outward.z, 0, outward.x).multiplyScalar(slotIndex * 0.84)
    const hip = new Vector3(mount.x / scale, 0, mount.z / scale)

    return [
      hip
        .clone()
        .addScaledVector(outward, -5.4)
        .add(across)
        .setY(DECK_TOP + 0.3),
      hip
        .clone()
        .addScaledVector(outward, -4.6)
        .add(across)
        .setY(DECK_TOP + 0.42),
    ]
  },
}

function buildElectronics(spec: RobotSpec): PartBuilder {
  const builder = new PartBuilder()
  BOARDS.forEach((board) => board.addTo(builder))
  addShell(builder)
  addHead(builder)
  addTail(builder)
  addCableTies(builder, spec)
  addPlugs(builder, spec, CABLES)

  return builder
}

/** A small ladybug: a red shell with black spots, blue micro servos and sonar eyes. */
export const SCOUT_DESIGN: RobotDesign = {
  id: 'scout',
  palette: {
    print: '#26282c',
    accent: '#f2b035',
    servo: '#1f55b8',
    label: { color: '#d9dde3', name: 'MG90S' },
    battery: '#3b4250',
    shell: '#c9281c',
  },
  faces: [...BOARDS, ...BATTERY_LABELS],
  buildLimb: (spec) => buildServoLeg(spec, 'claw'),
  buildChassis,
  buildElectronics,

  cables: CABLES,
}
