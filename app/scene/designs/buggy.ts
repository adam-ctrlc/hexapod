import {
  CatmullRomCurve3,
  CylinderGeometry,
  LatheGeometry,
  Matrix4,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'

import type { RobotSpec } from '~/sim/robots'

import { createBatteryLabel } from '../circuit-board'
import { SUSPENSION } from '../limbs'
import type { LimbPart } from '../limbs'
import { move, PartBuilder } from '../part-builder'
import { addScrew, box, plate, polygon, rod, wire } from '../shapes'
import type { RobotDesign } from './design'

const ALONG_X = new Matrix4().makeRotationZ(-Math.PI / 2)
const ALONG_Z = new Matrix4().makeRotationX(Math.PI / 2)

const disc = (radius: number, length: number, sides = 32) =>
  new CylinderGeometry(radius, radius, length, sides)

/** Reads from behind the buggy. */
const BATTERY_LABEL = createBatteryLabel(
  move(-4.3, 5.41, 0).multiply(new Matrix4().makeRotationY(-Math.PI / 2)),
  4.1,
  2.7,
  {
    background: '#f0bf35',
    color: '#17181b',
    title: 'LiPo 2S',
    lines: ['7.4 V  5200 mAh', '60C  hard case'],
  },
)

function buildChassis(): PartBuilder {
  const builder = new PartBuilder()

  // A long tray with a raised nose, and a wall for the suspension at each end.
  const tray = polygon(new Shape(), [
    new Vector2(-13, -1.6),
    new Vector2(-11.5, -2.4),
    new Vector2(10, -2.4),
    new Vector2(14.4, -0.2),
    new Vector2(14.4, 0.4),
    new Vector2(10, -1.2),
    new Vector2(-11.2, -1.2),
    new Vector2(-13, -0.6),
  ])
  builder.add('print', plate(tray, 7.4), move(0, 0, -3.7))

  for (const x of [-10, 10]) {
    builder.add('print', box(2.2, 5.4, 5.6, 0.4), move(x, 1.2, 0))
    builder.add('print', box(1.2, 0.8, 7.6, 0.2), move(x, 3.5, 0))
    builder.add('accent', box(1.4, 1, 8.6, 0.2), move(x, SUSPENSION.armHeight, 0))
  }

  return builder
}

/** Painted body panels, a dark canopy, lamps, bumper and a rear wing. */
function addBody(builder: PartBuilder): void {
  const panel = polygon(new Shape(), [
    new Vector2(-8.4, -1),
    new Vector2(8, -1),
    new Vector2(14, 0.6),
    new Vector2(13.4, 1.7),
    new Vector2(6.8, 3.4),
    new Vector2(-6.6, 3.8),
    new Vector2(-8.4, 2.6),
  ])
  builder.add('shell', plate(panel, 6.2, 0.35), move(0, 0, -3.1))
  builder.add(
    'wireWhite',
    box(6.4, 0.1, 1, 0.04),
    move(10.2, 2.72, 0).multiply(new Matrix4().makeRotationZ(-0.255)),
  )

  const canopy = new SphereGeometry(1, 40, 22, 0, Math.PI * 2, 0, Math.PI / 2)
  builder.add('lens', canopy.scale(4.6, 3.6, 2.6), move(0.6, 3.3, 0))
  builder.add(
    'print',
    new TorusGeometry(1, 0.05, 8, 48).rotateX(Math.PI / 2).scale(4.65, 5, 2.65),
    move(0.6, 3.42, 0),
  )

  // Roll cage over the canopy.
  for (const side of [-1, 1]) {
    const bars = [
      new Vector3(6.2, 3.4, side * 2.7),
      new Vector3(2.4, 7.2, side * 2),
      new Vector3(-2.6, 7.4, side * 2),
      new Vector3(-6.6, 3.6, side * 2.7),
    ]
    bars.slice(1).forEach((point, index) => {
      const from = bars[index]

      if (from) {
        builder.add('steel', rod(from, point, 0.24))
        builder.add('steel', new SphereGeometry(0.27, 12, 8), move(point.x, point.y, point.z))
      }
    })

    // Lamps, bumper brackets and side steps.
    builder.add('steel', disc(1, 0.7), move(13.2, 1.7, side * 2).multiply(ALONG_X))
    builder.add('glowWarm', disc(0.8, 0.78), move(13.25, 1.7, side * 2).multiply(ALONG_X))
    builder.add('glowRed', box(0.24, 0.5, 1.5, 0.08), move(-13.1, 0.4, side * 2.4))
    builder.add('print', box(9.5, 0.4, 1.2, 0.15), move(-0.5, -1.7, side * 4.1))
    addScrew(builder, new Vector3(5.6, 1.4, side * 3.12), new Vector3(0, 0, side))
    addScrew(builder, new Vector3(-6.8, 1.6, side * 3.12), new Vector3(0, 0, side))
    builder.add(
      'steel',
      rod(new Vector3(13.4, 0, side * 2.2), new Vector3(15.9, -0.3, side * 2.2), 0.24),
    )
  }

  for (const x of [2.4, -2.6]) {
    const y = x > 0 ? 7.2 : 7.4
    builder.add('steel', rod(new Vector3(x, y, -2), new Vector3(x, y, 2), 0.24))
  }

  for (const y of [-0.3, 0.9]) {
    builder.add('steel', rod(new Vector3(15.9, y, -3.6), new Vector3(15.9, y, 3.6), 0.3))
  }

  // Four small lamps on the roof.
  for (const z of [-1.35, -0.45, 0.45, 1.35]) {
    builder.add('plastic', disc(0.4, 0.5, 20), move(2.7, 7.75, z).multiply(ALONG_X))
    builder.add('glowWarm', disc(0.31, 0.56, 20), move(2.72, 7.75, z).multiply(ALONG_X))
  }

  // Rear wing.
  for (const z of [-2.2, 2.2]) {
    builder.add('print', rod(new Vector3(-10.6, 3.6, z), new Vector3(-12.6, 7.4, z), 0.26))
    builder.add('shell', box(4, 2, 0.24, 0.08), move(-12.9, 7.8, z * 2.12))
  }

  const slant = new Matrix4().makeRotationZ(0.16)
  builder.add('shell', box(3.4, 0.4, 9.2, 0.16), move(-12.8, 7.6, 0).multiply(slant))
}

/** Motor with cooling fins, battery, speed controller and an antenna with a flag. */
function addDrive(builder: PartBuilder): void {
  builder.add('steel', disc(1.5, 4.4), move(-8.6, 4.9, 0).multiply(ALONG_Z))

  for (let fin = 0; fin < 8; fin += 1) {
    const z = -1.75 + fin * 0.5
    builder.add('accent', disc(1.75, 0.18), move(-8.6, 4.9, z).multiply(ALONG_Z))
  }

  builder.add('connector', disc(0.7, 4.8), move(-8.6, 4.9, 0).multiply(ALONG_Z))
  builder.add('battery', box(4.6, 1.8, 4.4, 0.25), move(-4.6, 4.5, 0))
  builder.add('rubber', box(0.7, 1.95, 4.55, 0.1), move(-6.2, 4.5, 0))

  const colors = ['wireRed', 'wireBlack', 'wireBlue'] as const

  colors.forEach((color, index) => {
    const z = -0.5 + index * 0.5
    const route = [
      new Vector3(-4.6, 5.4, z + 1.2),
      new Vector3(-6, 6.7, z + 0.8),
      new Vector3(-7.6, 6.9, z),
      new Vector3(-8.4, 6.2, z),
    ]
    builder.add(color, wire(route, 0.17))
  })

  const antenna = [
    new Vector3(-6.8, 3.6, -2.4),
    new Vector3(-7.4, 9, -2.5),
    new Vector3(-9, 14.5, -2.6),
  ]
  builder.add('spot', wire(antenna, 0.09))
  const flag = polygon(new Shape(), [new Vector2(0, 0), new Vector2(-3, 0.9), new Vector2(0, 1.9)])
  builder.add('glowRed', plate(flag, 0.12, 0.02), move(-8.7, 12.6, -2.6))
  builder.add('glowGreen', box(0.2, 0.16, 0.2, 0.02), move(-3, 5.44, 1.6))
}

function buildElectronics(): PartBuilder {
  const builder = new PartBuilder()
  addBody(builder)
  addDrive(builder)

  return builder
}

/** A knobbly tire on a rim with five spokes. Its outside faces +z. */
function buildWheel(radius: number): PartBuilder {
  const builder = new PartBuilder()
  const half = 1.75
  const inner = radius * 0.6
  const tread = radius - 0.32
  const tire = new LatheGeometry(
    [
      new Vector2(inner, -half + 0.2),
      new Vector2(inner + 0.5, -half),
      new Vector2(tread - 0.5, -half),
      new Vector2(tread, -half + 0.5),
      new Vector2(tread, half - 0.5),
      new Vector2(tread - 0.5, half),
      new Vector2(inner + 0.5, half),
      new Vector2(inner, half - 0.2),
    ],
    44,
  )
  builder.add('rubber', tire, ALONG_Z)

  const knobs = 20

  for (let knob = 0; knob < knobs; knob += 1) {
    for (const row of [-1, 0, 1]) {
      const angle = ((knob + (row === 0 ? 0.5 : 0)) / knobs) * Math.PI * 2
      const at = new Matrix4().makeRotationZ(angle).multiply(move(tread + 0.08, 0, row * 1.15))
      builder.add('rubber', box(0.5, 0.75, 0.95, 0.08), at)
    }
  }

  builder.add('steel', disc(inner + 0.05, 2.6, 40), ALONG_Z)
  builder.add('print', disc(inner - 0.25, 2.7, 40), ALONG_Z)
  builder.add('steel', disc(0.75, 3.3, 6), ALONG_Z)

  for (let spoke = 0; spoke < 5; spoke += 1) {
    const turn = new Matrix4().makeRotationZ((spoke / 5) * Math.PI * 2)
    builder.add(
      'accent',
      box(inner - 0.3, 0.75, 0.4, 0.12),
      turn.clone().multiply(move(inner * 0.52, 0, 1.4)),
    )
    const bolt = new Vector3(1.05, 0, 1.6).applyMatrix4(turn)
    addScrew(builder, bolt, new Vector3(0, 0, 1))
  }

  return builder
}

function buildLimb({ footRadius }: RobotSpec): LimbPart[] {
  const hub = new PartBuilder()
  hub.add('print', box(1.5, 2.6, 1.6, 0.3))
  hub.add('steel', rod(new Vector3(0, -1.6, 0), new Vector3(0, 1.6, 0), 0.3))

  // Two rods that meet at the wheel, drawn from the chassis (x = 0) to the hub.
  const arm = new PartBuilder()
  const end = new Vector3(SUSPENSION.armLength, 0, 0)

  for (const side of [-1, 1]) {
    arm.add('accent', rod(new Vector3(0, 0, side * 1.7), end, 0.32))
    arm.add('steel', new SphereGeometry(0.46, 14, 10), move(0, 0, side * 1.7))
  }

  arm.add('steel', new SphereGeometry(0.55, 16, 12), move(end.x, 0, 0))

  // A coil spring around a damper.
  const spring = new PartBuilder()
  const { springLength } = SUSPENSION
  const coils = 6
  const points = Array.from({ length: coils * 10 + 1 }, (_, index) => {
    const angle = (index / 10) * Math.PI * 2
    const x = 0.9 + (index / (coils * 10)) * (springLength - 1.9)
    return new Vector3(x, Math.cos(angle) * 0.72, Math.sin(angle) * 0.72)
  })
  const coil = new TubeGeometry(new CatmullRomCurve3(points), coils * 22, 0.13, 6)
  spring.add('wireRed', coil)
  spring.add('steel', rod(new Vector3(0, 0, 0), new Vector3(springLength, 0, 0), 0.2))
  spring.add('print', rod(new Vector3(0.2, 0, 0), new Vector3(2.6, 0, 0), 0.42))
  spring.add('steel', disc(0.9, 0.24), move(0.85, 0, 0).multiply(ALONG_X))
  spring.add('steel', disc(0.9, 0.24), move(springLength - 0.95, 0, 0).multiply(ALONG_X))

  return [
    { builder: hub, loadAt: () => 0.34 },
    { builder: buildWheel(footRadius), loadAt: () => 0.1 },
    { builder: arm, loadAt: (x) => 0.5 - 0.03 * x },
    { builder: spring, loadAt: () => 0.62 },
  ]
}

/** A blue off-road buggy with four wheels that all steer. */
export const BUGGY_DESIGN: RobotDesign = {
  id: 'buggy',
  palette: {
    print: '#1d1e21',
    accent: '#d9dbdf',
    servo: '#1d1e21',
    battery: '#2b2e35',
    shell: '#2866c4',
  },
  faces: [BATTERY_LABEL],
  buildChassis,
  buildElectronics,
  buildLimb,
}
