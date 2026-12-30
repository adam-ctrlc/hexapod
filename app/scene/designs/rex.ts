import {
  CylinderGeometry,
  Matrix4,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three'

import type { RobotSpec } from '~/sim/robots'

import { CircuitBoard } from '../circuit-board'
import { addCan, addPlug, addScrewTerminal, bar } from '../electronics'
import type { LimbPart } from '../limbs'
import { move, PartBuilder } from '../part-builder'
import { addScrew, box, circleHole, plate, polygon, rod, wire } from '../shapes'
import type { MovingPart, RobotDesign } from './design'

const UP = new Vector3(0, 1, 0)
const ALONG_X = new Matrix4().makeRotationZ(-Math.PI / 2)
const ALONG_Z = new Matrix4().makeRotationX(Math.PI / 2)
const TOP = 4.1

const MOTION_BOARD = new CircuitBoard(
  {
    width: 4.8,
    depth: 3.6,
    color: 'green',
    chips: [
      {
        x: 0.35,
        z: -0.35,
        width: 1.1,
        depth: 1.1,
        legs: 16,
        sides: 4,
        print: ['STM32', 'H743', 'ARM'],
      },
      { x: 0.35, z: 1.05, width: 0.7, depth: 0.42, legs: 7, sides: 2, print: ['IMU 6X'] },
    ],
    headers: [{ kind: 'pins', x: 1.85, z: -0.85, columns: 2, rows: 5 }],
    texts: [{ text: 'MOTION', x: -0.9, z: -1.55, size: 0.22 }],
    taken: [
      { x: -1.6, z: 1, width: 0.9, depth: 0.9 },
      { x: 1.85, z: 0.75, width: 0.9, depth: 1.2 },
      { x: -1.8, z: -0.6, width: 0.6, depth: 1.2 },
      { x: -0.9, z: 1.45, width: 0.3, depth: 0.3 },
    ],
    smallParts: 26,
  },
  move(4.2, TOP + 0.28, 0),
)

const disc = (radius: number, length: number, sides = 32) =>
  new CylinderGeometry(radius, radius, length, sides)

/** Screws in a circle on a round cap that faces along z. */
function addScrewRing(builder: PartBuilder, x: number, z: number, radius: number, count: number) {
  const normal = new Vector3(0, 0, Math.sign(z))

  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2
    const at = new Vector3(x + Math.cos(angle) * radius, Math.sin(angle) * radius, z)
    addScrew(builder, at, normal)
  }
}

function buildChassis(spec: RobotSpec): PartBuilder {
  const builder = new PartBuilder()

  builder.add('shell', box(23.5, 5.6, 7.6, 1.3), move(0, 1.2, 0))
  builder.add('print', box(22, 3, 6.4, 0.8), move(0, -1.8, 0))
  builder.add('print', box(4.4, 6.4, 7, 0.9), move(10.6, 0.6, 0))
  builder.add('print', box(4.4, 6.4, 7, 0.9), move(-10.6, 0.6, 0))

  // The hip motors lie along the body, one behind each shoulder.
  for (const { x, z } of spec.mounts) {
    const side = Math.sign(z)
    const end = Math.sign(x)
    builder.add('print', disc(2.3, 5.2), move(x, 0, z * 0.72).multiply(ALONG_X))
    builder.add('accent', disc(1.75, 5.5), move(x, 0, z * 0.72).multiply(ALONG_X))
    builder.add('steel', disc(0.7, 5.7), move(x, 0, z * 0.72).multiply(ALONG_X))
    addScrew(builder, new Vector3(x - end * 5.2, 3.3, side * 3.72), new Vector3(0, 0, side))
  }

  return builder
}

/** Side panels, a carry rail, vents and the plugs on the back. */
function addBody(builder: PartBuilder): void {
  for (const side of [-1, 1]) {
    const z = side * 3.86
    builder.add('print', box(10.4, 2.9, 0.24, 0.1), move(0, 1.5, z))

    for (let vent = 0; vent < 7; vent += 1) {
      builder.add('accent', box(0.34, 1.9, 0.3, 0.05), move(-1.4 + vent * 0.75, 1.5, z))
    }

    builder.add('glowGreen', box(1.9, 0.26, 0.3, 0.06), move(-3.7, 2.2, z))
    builder.add('wireWhite', box(1.9, 0.12, 0.28, 0.02), move(-3.7, 1.5, z))
    builder.add('wireWhite', box(1.2, 0.12, 0.28, 0.02), move(-4.05, 1.05, z))

    for (const x of [-4.9, 4.9]) {
      for (const y of [0.4, 2.6]) {
        addScrew(builder, new Vector3(x, y, side * 3.98), new Vector3(0, 0, side))
      }
    }

    // Rails on the back carry extra equipment.
    const railZ = side * 2.5
    builder.add('print', rod(new Vector3(-8, TOP + 1, railZ), new Vector3(7, TOP + 1, railZ), 0.3))

    for (const x of [-7.4, -0.5, 6.4]) {
      builder.add('print', box(0.9, 1.3, 0.9, 0.1), move(x, TOP + 0.45, railZ))
      addScrew(builder, new Vector3(x, TOP + 1.25, railZ), UP)
    }
  }

  // Computer with a finned cover between the rails.
  builder.add('print', box(8.4, 1, 3.6, 0.25), move(-3, TOP + 0.3, 0))

  for (let fin = 0; fin < 11; fin += 1) {
    builder.add('plastic', box(0.2, 0.5, 3.2, 0.04), move(-6.5 + fin * 0.7, TOP + 1, 0))
  }

  MOTION_BOARD.addTo(builder)
  addCan(builder, move(2.6, TOP + 0.28, 1), 0.36, 0.7)
  addScrewTerminal(
    builder,
    move(6.05, TOP + 0.28, 0.75).multiply(new Matrix4().makeRotationY(Math.PI / 2)),
    2,
  )
  builder.add('glowBlue', bar(0.16, 0.08, 0.16), move(3.3, TOP + 0.32, 1.45))

  const leads = ['wireRed', 'wireBlack', 'wireYellow'] as const

  leads.forEach((color, index) => {
    const z = -0.9 + index * 0.3
    const route = [
      new Vector3(2.4, TOP + 0.5, z),
      new Vector3(1.8, TOP + 1.5, z),
      new Vector3(1.1, TOP + 0.6, z),
    ]
    builder.add(color, wire(route, 0.1))
    addPlug(builder, route[0] ?? new Vector3(), route[1] ?? UP, 1)
  })

  // Back: power button, charging contacts and a status light.
  builder.add('steel', disc(0.75, 0.2), move(-12.85, 2.2, 0).multiply(ALONG_X))
  builder.add(
    'glowGreen',
    new TorusGeometry(0.52, 0.08, 8, 28).rotateY(Math.PI / 2),
    move(-12.96, 2.2, 0),
  )

  for (const z of [-0.9, 0, 0.9]) {
    builder.add('connector', box(0.14, 0.9, 0.34, 0.03), move(-12.84, 0, z))
  }
}

/** A short neck and a head with a dark visor, two eyes, a nose and pointed ears. */
function addHead(builder: PartBuilder): void {
  builder.add('print', rod(new Vector3(10.5, 2.5, 0), new Vector3(15.2, 6.6, 0), 1.9))

  for (const step of [0.3, 0.5, 0.7]) {
    const collar = new TorusGeometry(1.95, 0.16, 8, 32)
    collar.lookAt(new Vector3(4.7, 4.1, 0))
    builder.add('accent', collar, move(10.5 + 4.7 * step, 2.5 + 4.1 * step, 0))
  }

  builder.add('shell', box(6.6, 5, 5.8, 1.5), move(17, 8, 0))
  builder.add('shell', box(4.6, 2.7, 3.8, 1), move(20.6, 6.9, 0))
  builder.add('print', box(4.2, 0.9, 3.4, 0.35), move(20.4, 5.35, 0))
  builder.add('rubber', new SphereGeometry(0.8, 24, 16).scale(0.8, 0.75, 1), move(22.95, 7.8, 0))

  builder.add('lens', box(0.9, 1.9, 4.9, 0.4), move(20.05, 9.1, 0))

  for (const z of [-1.25, 1.25]) {
    builder.add('glowBlue', disc(0.52, 0.12), move(20.52, 9.15, z).multiply(ALONG_X))
    builder.add('lens', disc(0.2, 0.16), move(20.55, 9.15, z).multiply(ALONG_X))

    // Ears lean back and out.
    const ear = polygon(new Shape(), [
      new Vector2(-1.2, 0),
      new Vector2(1.1, 0),
      new Vector2(0.35, 2.9),
      new Vector2(-0.5, 3.2),
    ])
    const lean = move(15.6, 10, z * 1.6 - 0.25)
      .multiply(new Matrix4().makeRotationX((z / 1.25) * 0.22))
      .multiply(new Matrix4().makeRotationZ(0.2))
    builder.add('print', plate(ear, 0.5), lean)
    builder.add('accent', disc(1.05, 0.5), move(16.8, 7.6, z * 2.36).multiply(ALONG_Z))
    addScrew(builder, new Vector3(16.8, 7.6, z * 2.57), new Vector3(0, 0, z))
  }

  // Speaker holes in the snout.
  for (const y of [6.4, 6.9]) {
    for (const z of [-1.92, 1.92]) {
      for (let hole = 0; hole < 4; hole += 1) {
        builder.add(
          'plastic',
          disc(0.13, 0.06, 10),
          move(20.1 + hole * 0.45, y, z).multiply(ALONG_Z),
        )
      }
    }
  }
}

function buildElectronics(): PartBuilder {
  const builder = new PartBuilder()
  addBody(builder)
  addHead(builder)

  return builder
}

function buildTail(): MovingPart {
  const builder = new PartBuilder()
  const points = [
    new Vector3(0, 0, 0),
    new Vector3(-2.2, 1, 0),
    new Vector3(-4, 3, 0),
    new Vector3(-4.7, 5.6, 0),
  ]
  builder.add('print', new SphereGeometry(0.95, 20, 14))
  builder.add('print', wire(points, 0.42))

  points.slice(1).forEach((point, index) => {
    builder.add(
      'accent',
      new SphereGeometry(0.62 - index * 0.04, 16, 12),
      move(point.x, point.y, 0),
    )
  })

  return { builder, position: new Vector3(-12.6, 3.6, 0), motion: 'wag', speed: 7 }
}

/** Hip block, thigh with the big knee motor, and a slim shin on a rubber ball. */
function buildLimb({ leg, footRadius }: RobotSpec): LimbPart[] {
  const hip = new PartBuilder()
  hip.add('print', box(3.2, 3.6, 3, 0.7), move(leg.coxa * 0.5, 0, 0))

  const thigh = new PartBuilder()
  const profile = new Shape()
  profile.absarc(0, 0, 2.25, Math.PI / 2, Math.PI * 1.5, false)
  profile.quadraticCurveTo(leg.femur * 0.55, -1.9, leg.femur, -1.55)
  profile.absarc(leg.femur, 0, 1.55, -Math.PI / 2, Math.PI / 2, false)
  profile.quadraticCurveTo(leg.femur * 0.5, 2.6, 0, 2.25)
  thigh.add('shell', plate(profile, 2.3, 0.3), move(0, 0, -1.15))
  thigh.add('print', disc(2, 3.2), ALONG_Z)
  thigh.add('accent', disc(1.35, 3.4), ALONG_Z)
  thigh.add('print', disc(1.3, 2.9), move(leg.femur, 0, 0).multiply(ALONG_Z))

  for (const side of [-1, 1]) {
    addScrewRing(thigh, 0, side * 1.6, 1.68, 6)
    thigh.add('print', box(4, 1.5, 0.2, 0.08), move(leg.femur * 0.52, 0.15, side * 1.2))
    addScrew(thigh, new Vector3(leg.femur, 0, side * 1.45), new Vector3(0, 0, side))
    addScrew(thigh, new Vector3(3.2, 0.15, side * 1.3), new Vector3(0, 0, side))
    addScrew(thigh, new Vector3(6.1, 0.15, side * 1.3), new Vector3(0, 0, side))
  }

  const shin = new PartBuilder()
  const blade = new Shape()
  blade.absarc(0, 0, 1.35, Math.PI / 2, Math.PI * 1.5, false)
  blade.quadraticCurveTo(leg.tibia * 0.4, -1.5, leg.tibia, -0.55)
  blade.lineTo(leg.tibia, 0.55)
  blade.quadraticCurveTo(leg.tibia * 0.45, 0.3, 0, 1.35)
  blade.holes.push(
    circleHole(3, -0.45, 0.42),
    circleHole(4.5, -0.5, 0.34),
    circleHole(5.8, -0.4, 0.27),
  )
  shin.add('print', plate(blade, 1.3, 0.12), move(0, 0, -0.65))
  shin.add('accent', disc(0.85, 1.7), ALONG_Z)
  shin.add('accent', disc(0.78, 1), move(leg.tibia - 1.1, 0, 0).multiply(ALONG_X))
  shin.add('rubber', new SphereGeometry(footRadius, 24, 16), move(leg.tibia, 0, 0))

  return [
    { builder: hip, loadAt: () => 0.5 },
    { builder: thigh, loadAt: (x) => 0.44 - 0.016 * x },
    { builder: shin, loadAt: (x) => 0.26 - 0.02 * x },
  ]
}

/** A yellow robot dog with a head and a tail that wags. */
export const REX_DESIGN: RobotDesign = {
  id: 'rex',
  palette: {
    print: '#232427',
    accent: '#4a4d54',
    servo: '#232427',
    battery: '#33363c',
    shell: '#f0b323',
  },
  faces: [MOTION_BOARD],
  buildChassis,
  buildElectronics,
  buildMovingParts: () => [buildTail()],
  buildLimb,
}
