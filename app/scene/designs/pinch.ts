import {
  ConeGeometry,
  CylinderGeometry,
  Matrix4,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three'

import type { RobotSpec } from '~/sim/robots'

import { CircuitBoard } from '../circuit-board'
import { addPlug, bar } from '../electronics'
import { buildServoLeg } from '../leg-parts'
import { move, PartBuilder } from '../part-builder'
import { addScrew, box, circleHole, plate, rod, wire } from '../shapes'
import { addCableTies, addHips, addPlugs, DECK_THICKNESS, DECK_TOP, deckOutline } from './design'
import type { Cables, MovingPart, RobotDesign } from './design'

const UP = new Vector3(0, 1, 0)
const LAY = new Matrix4().makeRotationX(-Math.PI / 2)

/** The shell is half of an ellipsoid that floats above the hips and their cables. */
const SHELL = new Vector3(9.4, 3.5, 9.2)
const SHELL_AT = new Vector3(-0.6, 4.35, 0)

/** Where the moving finger of each claw turns. */
const CLAW = new Vector3(18.4, 3.9, 5.1)

const BRAIN = new CircuitBoard(
  {
    width: 3.6,
    depth: 2.8,
    color: 'blue',
    chips: [
      { x: 0.1, z: 0.6, width: 0.8, depth: 0.8, legs: 10, sides: 4, print: ['RP2350', 'TIDE'] },
      { x: 1.3, z: 0.6, width: 0.5, depth: 0.4, legs: 4, sides: 2, print: ['IMU'] },
    ],
    headers: [{ kind: 'pins', x: 0, z: -1.05, columns: 11, label: 'I/O' }],
    texts: [{ text: 'TIDE', x: -1.15, z: 1.05, size: 0.26 }],
    taken: [{ x: -1.2, z: 0.1, width: 0.9, depth: 1.1 }],
    smallParts: 20,
  },
  move(-3.2, SHELL_AT.y + SHELL.y + 0.42, 0),
)

function buildChassis(spec: RobotSpec): PartBuilder {
  const builder = new PartBuilder()
  const shape = deckOutline(spec, 0.86, true)

  for (const x of [-6, -3, 0, 3, 6]) {
    shape.holes.push(circleHole(x, 0, 0.9))
  }

  for (const y of [DECK_TOP - DECK_THICKNESS, -DECK_TOP]) {
    builder.add('print', plate(shape, DECK_THICKNESS), move(0, y, 0).multiply(LAY))
  }

  addHips(builder, spec)

  for (const x of [-6.8, 6.8]) {
    for (const z of [-2.6, 2.6]) {
      builder.add('steel', rod(new Vector3(x, -2, z), new Vector3(x, 2, z), 0.24))
      addScrew(builder, new Vector3(x, -DECK_TOP, z), UP.clone().negate())
    }
  }

  return builder
}

/** A point on the shell in a direction from its middle. */
function onShell(direction: Vector3): Vector3 {
  return direction.clone().normalize().multiply(SHELL).add(SHELL_AT)
}

function addShell(builder: PartBuilder): void {
  const base = move(SHELL_AT.x, SHELL_AT.y, SHELL_AT.z)
  const dome = new SphereGeometry(1, 64, 26, 0, Math.PI * 2, 0, Math.PI / 2)
  builder.add('shell', dome.scale(SHELL.x, SHELL.y, SHELL.z), base)
  builder.add('accent', new CylinderGeometry(1, 0.86, 0.5, 56).scale(9.4, 1, 9.2), base)

  // Rounded knobs around the edge, and rows of bumps over the back.
  for (let index = 0; index < 28; index += 1) {
    const angle = (index / 28) * Math.PI * 2
    const at = new Vector3(Math.cos(angle), 0.02, Math.sin(angle))
    const knob = new SphereGeometry(0.62, 14, 10).scale(1, 0.7, 1)
    const point = onShell(at)
    builder.add('shell', knob, move(point.x, point.y, point.z))
  }

  for (const [ring, count] of [
    [0.45, 16],
    [0.95, 11],
  ] as const) {
    for (let index = 0; index < count; index += 1) {
      const angle = ((index + 0.5) / count) * Math.PI * 2
      const direction = new Vector3(Math.cos(angle), ring, Math.sin(angle))
      const point = onShell(direction)

      // Leave room for the board at the back.
      if (ring > 0.9 && point.x < -3) {
        continue
      }

      const bump = new SphereGeometry(ring > 0.9 ? 0.4 : 0.34, 12, 8)
      builder.add('accent', bump, move(point.x, point.y - 0.06, point.z))
    }
  }

  for (const x of [-5.4, 4.6]) {
    for (const z of [-3, 3]) {
      const foot = new Vector3(x, DECK_TOP, z)
      builder.add('steel', rod(foot, foot.clone().setY(SHELL_AT.y), 0.24))
    }
  }
}

/** Eyes on stalks, a row of mouth parts and two feelers. */
function addFace(builder: PartBuilder): void {
  builder.add('print', box(2.4, 2, 5.2, 0.6), move(9.2, 3.9, 0))

  for (const side of [-1, 1]) {
    const foot = new Vector3(8.9, 4.6, side * 1.7)
    const eye = new Vector3(9.9, 8.3, side * 2.3)
    builder.add('shell', wire([foot, new Vector3(9.8, 6.4, side * 1.9), eye], 0.36))
    builder.add('spot', new SphereGeometry(1, 28, 20), move(eye.x, eye.y + 0.5, eye.z))
    builder.add(
      'glowBlue',
      new SphereGeometry(0.42, 18, 12),
      move(eye.x + 0.68, eye.y + 0.62, eye.z),
    )
    builder.add(
      'accent',
      new TorusGeometry(0.62, 0.14, 8, 24).rotateX(Math.PI / 2),
      move(eye.x, eye.y - 0.32, eye.z),
    )

    const feeler = [
      new Vector3(10.1, 4.5, side * 0.7),
      new Vector3(12, 5.8, side * 1.2),
      new Vector3(13.6, 5.7, side * 2.3),
    ]
    builder.add('accent', wire(feeler, 0.1))

    for (const [index, reach] of [0.6, 1.35, 2.1].entries()) {
      const plateAt = move(10.4 - index * 0.06, 3.6, side * reach)
      builder.add('accent', box(0.35, 1.5 - index * 0.25, 0.62, 0.14), plateAt)
    }
  }
}

/** One half of a claw, seen from above. It points along x, with its teeth toward +y. */
function fingerShape(length: number, width: number): Shape {
  const shape = new Shape()
  shape.moveTo(-0.6, 0.35)
  shape.lineTo(-0.5, -width * 0.7)
  shape.quadraticCurveTo(length * 0.55, -width * 1.35, length, 0.5)
  shape.quadraticCurveTo(length * 0.72, -0.25, length * 0.5, 0.05)

  // Three teeth along the inner edge.
  for (const share of [0.44, 0.31, 0.18]) {
    shape.lineTo(length * share, 0.42)
    shape.lineTo(length * (share - 0.06), 0.04)
  }

  shape.closePath()
  return shape
}

/** An arm with two joints and the fixed half of a claw on each side. */
function addArms(builder: PartBuilder): void {
  for (const side of [-1, 1]) {
    const shoulder = new Vector3(8.2, 3.3, side * 3.4)
    const elbow = new Vector3(12, 4.7, side * 6.7)
    const wrist = new Vector3(15.1, 3.9, side * 5.6)

    builder.add('shell', rod(shoulder, elbow, 0.78))
    builder.add('shell', rod(elbow, wrist, 0.7))

    for (const joint of [shoulder, elbow, wrist]) {
      builder.add('print', new SphereGeometry(1.02, 24, 16), move(joint.x, joint.y, joint.z))
      builder.add('steel', new CylinderGeometry(0.5, 0.5, 2.1, 20), move(joint.x, joint.y, joint.z))
      addScrew(builder, joint.clone().setY(joint.y + 1.05), UP)
    }

    const palm = new SphereGeometry(1, 32, 20).scale(2.6, 1.35, 2)
    builder.add('shell', palm, move(16.9, 3.9, side * 5.4))
    builder.add(
      'spot',
      new CylinderGeometry(0.62, 0.62, 2.5, 24),
      move(CLAW.x, CLAW.y, side * CLAW.z),
    )
    addScrew(builder, new Vector3(CLAW.x, CLAW.y + 1.24, side * CLAW.z), UP)

    // The outer finger does not move. Its teeth face the middle of the robot.
    const outer = plate(fingerShape(5.6, 1.5), 1.3, 0.16)
    const flip = new Matrix4().makeScale(1, side > 0 ? 1 : -1, side > 0 ? 1 : -1)
    const at = move(17.6, CLAW.y, side * 6.1)
      .multiply(LAY)
      .multiply(flip)
      .multiply(move(0, 0, -0.65))
    builder.add('shell', outer, at)

    // Its motor cable runs along the arm.
    const cable = [
      new Vector3(7.6, 3.2, side * 2.2),
      new Vector3(9.6, 5.1, side * 4.4),
      new Vector3(12.2, 5.9, side * 6.6),
      new Vector3(14.8, 5.2, side * 5.6),
      new Vector3(16.6, 4.9, side * 5.2),
    ]
    builder.add('wireBlack', wire(cable, 0.13))
  }
}

/** The computer on top of the shell, with a radio module and a battery behind it. */
function addBrain(builder: PartBuilder): void {
  const y = SHELL_AT.y + SHELL.y
  builder.add('print', box(4.2, 0.9, 3.4, 0.16), move(-3.2, y - 0.2, 0))
  BRAIN.addTo(builder)
  builder.add('steel', box(0.8, 0.16, 0.95, 0.04), move(-4.4, y + 0.5, 0.1))
  builder.addFine('gold', bar(0.05, 0.01, 0.7), move(-4.9, y + 0.425, 0.1))
  builder.add('glowGreen', bar(0.14, 0.06, 0.1), move(-1.7, y + 0.45, -0.5))

  const lead = new Vector3(-3.6, y + 0.9, -1.05)
  const over = new Vector3(-3.9, y + 1.7, -1.9)
  builder.add('wireYellow', wire([lead, over, new Vector3(-4.4, y - 0.4, -3.3)], 0.08))
  addPlug(builder, lead, new Vector3(lead.x, lead.y + 1, lead.z), 2)

  builder.add('battery', box(9.8, 2.4, 3.9, 0.3), move(-0.4, -0.6, 0))
  builder.add('rubber', box(0.8, 2.6, 4.1, 0.1), move(-3, -0.6, 0))
  builder.add('rubber', box(0.8, 2.6, 4.1, 0.1), move(2.4, -0.6, 0))

  // Little spikes at the back.
  for (const z of [-2.4, 0, 2.4]) {
    const spike = new ConeGeometry(0.42, 1.5, 14)
    spike.applyQuaternion(
      new Quaternion().setFromUnitVectors(UP, new Vector3(-1, 0.25, 0).normalize()),
    )
    const at = onShell(new Vector3(-1, 0.12, z * 0.16))
    builder.add('accent', spike, move(at.x - 0.5, at.y + 0.1, at.z))
  }
}

/** The finger that opens and closes each claw. */
function buildFingers(spec: RobotSpec): MovingPart[] {
  return [-1, 1].map((side) => {
    const builder = new PartBuilder()
    const flip = new Matrix4().makeScale(1, side > 0 ? -1 : 1, side > 0 ? -1 : 1)
    const finger = plate(fingerShape(5, 1.25), 1.1, 0.14)
    // Turned a little outward, so the claw is half open in the middle of its swing.
    const rest = new Matrix4().makeRotationY(side * 0.2)
    const lay = LAY.clone()
      .multiply(flip)
      .multiply(move(0, 0, -0.55))
    builder.add('shell', finger, rest.multiply(move(0.2, 0, -side * 0.75)).multiply(lay))
    builder.add('print', new CylinderGeometry(0.85, 0.85, 1.5, 26))

    return {
      builder,
      motion: 'wag',
      position: new Vector3(CLAW.x, CLAW.y, side * CLAW.z).multiplyScalar(spec.partScale),
      speed: 2.6,
      angle: side * 0.2,
    }
  })
}

const CABLES: Cables = {
  strands: ['#f0c36a', '#c4452b', '#4a2a1c'],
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
  addShell(builder)
  addFace(builder)
  addArms(builder)
  addBrain(builder)
  addCableTies(builder, spec)
  addPlugs(builder, spec, CABLES)

  return builder
}

/** A coral crab with a wide shell, eyes on stalks and working claws. */
export const PINCH_DESIGN: RobotDesign = {
  id: 'pinch',
  palette: {
    print: '#3a2f33',
    accent: '#f3d9b1',
    servo: '#17181b',
    label: { color: '#24707a', name: 'MG996R' },
    battery: '#3b4250',
    shell: '#e2583a',
  },
  faces: [BRAIN],
  buildLimb: (spec) => buildServoLeg(spec, 'claw'),
  buildChassis,
  buildElectronics,
  buildMovingParts: buildFingers,

  cables: CABLES,
}
