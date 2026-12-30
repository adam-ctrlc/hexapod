import {
  ConeGeometry,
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
import { addCan, addScrewTerminal, bar } from '../electronics'
import { buildServoLeg } from '../leg-parts'
import type { LimbPart } from '../limbs'
import type { MaterialName } from '../materials'
import { move, PartBuilder } from '../part-builder'
import { addScrew, box, circleHole, plate, polygon, rod, wire } from '../shapes'
import { addCableTies, addHips, addPlugs, DECK_THICKNESS, DECK_TOP, deckOutline } from './design'
import type { Cables, MovingPart, RobotDesign } from './design'

const UP = new Vector3(0, 1, 0)
const ALONG_X = new Matrix4().makeRotationZ(-Math.PI / 2)
const ALONG_Z = new Matrix4().makeRotationX(Math.PI / 2)

/** The hull stands on a narrow base, so the servo cables pass under its sides. */
const HULL_BOTTOM = 4.7
const HULL_TOP = 7.3

const disc = (radius: number, length: number, sides = 28) =>
  new CylinderGeometry(radius, radius, length, sides)

/** The power board behind the cabin, open on top so it can be repaired. */
const POWER_BOARD = new CircuitBoard(
  {
    width: 5,
    depth: 4.6,
    color: 'green',
    chips: [
      {
        x: -0.4,
        z: -0.5,
        width: 1.1,
        depth: 1.1,
        legs: 14,
        sides: 4,
        print: ['TITAN', 'PWR 24V', 'REV C'],
      },
      { x: 1.6, z: 1.4, width: 0.7, depth: 0.42, legs: 7, sides: 2, print: ['CAN BUS'] },
    ],
    headers: [{ kind: 'pins', x: 0.4, z: -1.85, columns: 9, rows: 2, label: 'SERVO BUS' }],
    texts: [{ text: '24 V  60 A', x: 1.3, z: 0.75, size: 0.24 }],
    taken: [
      { x: -1.75, z: 1.3, width: 1.2, depth: 1.2 },
      { x: -0.55, z: 1.4, width: 0.9, depth: 0.9 },
      { x: 2, z: -0.5, width: 0.8, depth: 1.8 },
      { x: -2, z: -0.7, width: 0.8, depth: 1.4 },
    ],
    smallParts: 34,
  },
  move(-3.6, HULL_TOP + 0.3, 0),
)

/** The outline of a wedge seen from the side, laid out along x with y up. */
function profile(points: readonly (readonly [number, number])[]): Shape {
  return polygon(
    new Shape(),
    points.map(([x, y]) => new Vector2(x, y)),
  )
}

function buildChassis(spec: RobotSpec): PartBuilder {
  const builder = new PartBuilder()
  const lay = new Matrix4().makeRotationX(-Math.PI / 2)
  const shape = deckOutline(spec, 0.92, true)
  shape.holes.push(circleHole(0, 0, 1), circleHole(8, 0, 0.6), circleHole(-8, 0, 0.6))

  for (const y of [DECK_TOP - DECK_THICKNESS, -DECK_TOP]) {
    builder.add('print', plate(shape, DECK_THICKNESS), move(0, y, 0).multiply(lay))
  }

  addHips(builder, spec)

  // Two steel beams and a belly plate carry the weight.
  for (const z of [-3.4, 3.4]) {
    builder.add('accent', box(15.5, 1, 0.7, 0.08), move(0, 1.4, z))
    builder.add('accent', box(15.5, 1, 0.7, 0.08), move(0, -1.4, z))

    for (const x of [-7, -3.5, 3.5, 7]) {
      builder.add('steel', rod(new Vector3(x, -1.9, z), new Vector3(x, 1.9, z), 0.28))
      addScrew(builder, new Vector3(x, -DECK_TOP, z), UP.clone().negate())
    }
  }

  builder.add('shell', box(13, 0.5, 6, 0.15), move(0, -DECK_TOP - 0.35, 0))

  return builder
}

/** Black and yellow blocks in a row along z. */
function addHazardStripe(builder: PartBuilder, at: Vector3, width: number, height: number): void {
  const count = 8
  const step = width / count

  for (let index = 0; index < count; index += 1) {
    const color: MaterialName = index % 2 === 0 ? 'connector' : 'plastic'
    const z = at.z + (index - (count - 1) / 2) * step
    builder.add(color, bar(0.12, height, step), move(at.x, at.y, z))
  }
}

function addHull(builder: PartBuilder): void {
  // A dark base between the cables, and the wide armor above them.
  builder.add('print', box(14.4, HULL_BOTTOM - DECK_TOP, 4, 0.12), move(-0.6, 3.5, 0))
  builder.add('shell', box(15.5, HULL_TOP - HULL_BOTTOM, 9.6, 0.32), move(-1.4, 6, 0))

  // Sloped armor in front of the cabin and behind the engine.
  const nose = profile([
    [0, 0],
    [3.4, 0],
    [3.4, 0.7],
    [0, 2.55],
  ])
  builder.add('shell', plate(nose, 9.4, 0.12), move(6.2, HULL_BOTTOM + 0.02, -4.7))
  addHazardStripe(builder, new Vector3(9.66, HULL_BOTTOM + 0.36, 0), 9, 0.62)

  // Bolted plates on both sides, each with a rim.
  for (const side of [-1, 1]) {
    const out = new Vector3(0, 0, side)

    for (const x of [-6.4, -1.8, 2.8]) {
      builder.add('accent', box(4.1, 1.9, 0.22, 0.08), move(x, 6, side * 4.86))
      builder.add('shell', box(3.7, 1.5, 0.24, 0.08), move(x, 6, side * 4.92))

      for (const cornerX of [-1.6, 1.6]) {
        for (const cornerY of [-0.5, 0.5]) {
          addScrew(builder, new Vector3(x + cornerX, 6 + cornerY, side * 5.04), out)
        }
      }
    }

    // Cooling slots, painted number plates and a hand rail.
    for (let slot = 0; slot < 6; slot += 1) {
      builder.add('spot', bar(0.24, 0.95, 0.06), move(-7.3 + slot * 0.42, 6, side * 5.04))
    }

    builder.add('wireWhite', bar(1.7, 0.16, 0.04), move(2.8, 6.25, side * 5.04))
    builder.add('wireWhite', bar(1.1, 0.16, 0.04), move(2.5, 5.85, side * 5.04))
    const railStart = new Vector3(-8.4, HULL_TOP + 0.8, side * 4.3)
    const railEnd = new Vector3(0, HULL_TOP + 0.8, side * 4.3)
    builder.add('steel', rod(railStart, railEnd, 0.11))

    for (const x of [-8.4, -5.6, -2.8, 0]) {
      const foot = new Vector3(x, HULL_TOP - 0.1, side * 4.3)
      builder.add('steel', rod(foot, foot.clone().setY(HULL_TOP + 0.8), 0.09))
    }
  }
}

/** The driver's cabin with sloped windows, lamps and mirrors. */
function addCabin(builder: PartBuilder): void {
  const wall = profile([
    [-2.6, 0],
    [3.2, 0],
    [3.4, 0.9],
    [2, 3.6],
    [-2.6, 3.6],
  ])
  builder.add('shell', plate(wall, 6.4, 0.16), move(2.9, HULL_TOP - 0.05, -3.2))

  // Front windows lie on the slope between two points of that outline.
  const slope = Math.atan2(1.4, 2.7)
  const glass = move(5.68, HULL_TOP + 2.24, 0).multiply(new Matrix4().makeRotationZ(slope))

  for (const z of [-1.45, 1.45]) {
    builder.add('lens', box(0.12, 2, 2.5, 0.05), glass.clone().multiply(move(0, 0, z)))
    builder.add('plastic', bar(0.05, 1.5, 0.07), glass.clone().multiply(move(0.09, -0.2, z + 0.4)))
  }

  for (const side of [-1, 1]) {
    const z = side * 3.22
    builder.add('lens', box(2.1, 1.7, 0.12, 0.05), move(3.6, HULL_TOP + 2.2, z))
    builder.add('lens', box(1.3, 1.7, 0.12, 0.05), move(1.45, HULL_TOP + 2.2, z))
    builder.add('steel', box(0.7, 0.14, 0.2, 0.05), move(1.6, HULL_TOP + 0.95, side * 3.32))

    // Mirror on a bent arm.
    const arm = [
      new Vector3(5.2, HULL_TOP + 2.9, side * 3.1),
      new Vector3(5.9, HULL_TOP + 3, side * 3.9),
      new Vector3(5.9, HULL_TOP + 2.4, side * 4.1),
    ]
    builder.add('plastic', wire(arm, 0.08))
    builder.add('plastic', box(0.3, 1.2, 0.8, 0.1), move(5.9, HULL_TOP + 1.9, side * 4.15))
    builder.add('capacitor', bar(0.02, 1, 0.62), move(5.74, HULL_TOP + 1.9, side * 4.15))

    // Big lamps on the armor, small ones on the roof.
    const lamp = new Vector3(8.3, HULL_BOTTOM + 1.65, side * 3.1)
    builder.add('plastic', disc(0.82, 0.9), move(lamp.x, lamp.y, lamp.z).multiply(ALONG_X))
    builder.add('steel', disc(0.72, 0.96), move(lamp.x, lamp.y, lamp.z).multiply(ALONG_X))
    builder.add('glowWarm', disc(0.58, 1), move(lamp.x, lamp.y, lamp.z).multiply(ALONG_X))

    for (const offset of [0.9, 2]) {
      const at = move(4.7, HULL_TOP + 3.95, side * offset)
      builder.add('plastic', box(0.6, 0.6, 0.8, 0.1), at)
      builder.add('glowWarm', bar(0.04, 0.4, 0.6), at.clone().multiply(move(0.3, 0, 0)))
    }
  }

  builder.add('accent', box(0.4, 0.24, 5.4, 0.08), move(4.5, HULL_TOP + 3.62, 0))
}

/** Exhaust pipes, fuel tanks, an antenna and the open power board. */
function addEngine(builder: PartBuilder): void {
  POWER_BOARD.addTo(builder)
  const top = HULL_TOP + 0.3
  addCan(builder, move(-5.35, top, 1.3), 0.5, 1)
  addCan(builder, move(-4.15, top, 1.4), 0.36, 0.8)
  addScrewTerminal(
    builder,
    move(-5.6, top, -0.7).multiply(new Matrix4().makeRotationY(-Math.PI / 2)),
    2,
  )

  // Relays with a clear label side.
  for (const z of [-0.95, -0.05]) {
    builder.add('wireBlue', box(0.7, 0.7, 0.78, 0.05), move(-1.6, top + 0.35, z))
    builder.addFine('wireWhite', bar(0.5, 0.006, 0.12), move(-1.6, top + 0.703, z - 0.12))
    builder.addFine('wireWhite', bar(0.34, 0.006, 0.08), move(-1.68, top + 0.703, z + 0.12))
  }

  for (const side of [-1, 1]) {
    const pipe = new Vector3(-7.9, HULL_TOP, side * 2.7)
    builder.add('plastic', disc(0.85, 2.4), move(pipe.x, pipe.y + 1.2, pipe.z))
    builder.add('steel', disc(0.5, 4.4), move(pipe.x, pipe.y + 2.2, pipe.z))
    builder.add('spot', disc(0.4, 0.04), move(pipe.x, pipe.y + 4.4, pipe.z))
    builder.add(
      'steel',
      new TorusGeometry(0.5, 0.08, 8, 24).rotateX(Math.PI / 2),
      move(pipe.x, pipe.y + 4.4, pipe.z),
    )

    for (let ring = 0; ring < 4; ring += 1) {
      builder.add(
        'accent',
        new TorusGeometry(0.87, 0.07, 6, 28).rotateX(Math.PI / 2),
        move(pipe.x, pipe.y + 0.4 + ring * 0.52, pipe.z),
      )
    }
  }

  // Two tanks across the back, held by straps.
  for (const y of [HULL_BOTTOM + 0.55, HULL_BOTTOM + 1.95]) {
    builder.add('steel', disc(0.68, 7.4), move(-9.85, y, 0).multiply(ALONG_Z))

    for (const z of [-2.4, 0, 2.4]) {
      builder.add('rubber', disc(0.71, 0.4), move(-9.85, y, z).multiply(ALONG_Z))
    }

    for (const z of [-3.7, 3.7]) {
      builder.add('steel', new SphereGeometry(0.67, 20, 12).scale(1, 1, 0.4), move(-9.85, y, z))
    }
  }

  const mast = new Vector3(-0.6, HULL_TOP + 3.4, -2.6)
  builder.add('plastic', disc(0.22, 0.5, 14), move(mast.x, mast.y + 0.2, mast.z))
  builder.add('steel', rod(mast, new Vector3(-1.8, HULL_TOP + 9, -2.8), 0.05))
  builder.add('glowRed', new SphereGeometry(0.16, 12, 8), move(-1.8, HULL_TOP + 9, -2.8))
}

/** A winch with a hook under the nose. */
function addWinch(builder: PartBuilder): void {
  const at = new Vector3(8.6, 3.5, 0)
  builder.add('accent', disc(0.75, 3), move(at.x, at.y, 0).multiply(ALONG_Z))

  for (let turn = 0; turn < 11; turn += 1) {
    const loop = new TorusGeometry(0.8, 0.09, 6, 26)
    builder.add('steel', loop, move(at.x, at.y, -1 + turn * 0.2))
  }

  for (const z of [-1.55, 1.55]) {
    builder.add('print', box(2, 1.9, 0.3, 0.1), move(at.x - 0.3, at.y, z))
    addScrew(builder, new Vector3(at.x, at.y, z * 1.1), new Vector3(0, 0, Math.sign(z)))
  }

  const rope = [
    new Vector3(at.x + 0.75, at.y + 0.2, 0.2),
    new Vector3(at.x + 1.05, at.y - 0.6, 0.1),
    new Vector3(at.x + 1.05, at.y - 1.8, 0),
  ]
  builder.add('steel', wire(rope, 0.09))
  builder.add('connector', box(0.4, 0.6, 0.4, 0.08), move(at.x + 1.05, at.y - 2, 0))
  const hook = new TorusGeometry(0.42, 0.13, 8, 20, Math.PI * 1.4).rotateZ(Math.PI * 0.85)
  builder.add('connector', hook, move(at.x + 1.05, at.y - 2.7, 0))
}

/** A radar that turns slowly on the roof. */
function buildRadar(spec: RobotSpec): MovingPart {
  const builder = new PartBuilder()
  builder.add('plastic', disc(0.55, 0.4), move(0, 0.2, 0))
  builder.add('steel', disc(0.18, 0.9, 14), move(0, 0.75, 0))
  builder.add('wireWhite', box(0.55, 0.62, 4.4, 0.16), move(0, 1.35, 0))
  builder.add('connector', bar(0.04, 0.16, 3.8), move(0.28, 1.35, 0))

  return {
    builder,
    motion: 'spin',
    position: new Vector3(1.6, HULL_TOP + 3.5, 0).multiplyScalar(spec.partScale),
    speed: 2.4,
  }
}

const CABLES: Cables = {
  strands: ['#e2b714', '#b3261a', '#1f1f22'],
  startCable(mount, slotIndex, scale) {
    const outward = new Vector3(Math.cos(mount.angle), 0, -Math.sin(mount.angle))
    const across = new Vector3(-outward.z, 0, outward.x).multiplyScalar(slotIndex * 0.84)
    const hip = new Vector3(mount.x / scale, 0, mount.z / scale)

    return [
      hip
        .clone()
        .addScaledVector(outward, -5.2)
        .add(across)
        .setY(DECK_TOP + 0.3),
      hip
        .clone()
        .addScaledVector(outward, -4.4)
        .add(across)
        .setY(DECK_TOP + 0.42),
    ]
  },
}

function buildElectronics(spec: RobotSpec): PartBuilder {
  const builder = new PartBuilder()
  addHull(builder)
  addCabin(builder)
  addEngine(builder)
  addWinch(builder)
  builder.add('battery', box(12, 2.6, 5.4, 0.3), move(0, -0.2, 0))
  addCableTies(builder, spec)
  addPlugs(builder, spec, CABLES)

  return builder
}

/** A hydraulic cylinder with a bright rod, lying along x. */
function addPiston(builder: PartBuilder, from: Vector3, to: Vector3): void {
  const middle = from.clone().lerp(to, 0.55)
  builder.add('accent', rod(from, middle, 0.36))
  builder.add('steel', rod(middle, to, 0.2))
  builder.add('plastic', rod(middle, middle.clone().lerp(to, 0.08), 0.42))

  for (const end of [from, to]) {
    builder.add('print', disc(0.42, 0.7, 20), move(end.x, end.y, end.z).multiply(ALONG_Z))
  }
}

/** Servo legs with armor, pistons and wide feet that stay flat on the ground. */
function buildLimb(spec: RobotSpec): LimbPart[] {
  const parts = buildServoLeg(spec, 'taper')
  const [, femur, tibia] = parts
  const reach = spec.leg.femur / spec.partScale
  const shin = spec.leg.tibia / spec.partScale

  if (femur && tibia) {
    for (const side of [-1, 1]) {
      const z = side * 3.02
      const out = new Vector3(0, 0, side)
      femur.builder.add('shell', box(4.3, 2.7, 0.34, 0.14), move(reach / 2, 0.1, z))
      femur.builder.add(
        'connector',
        bar(0.5, 2.3, 0.05),
        move(reach / 2 + 1.4, 0.1, z + side * 0.17),
      )
      addPiston(
        femur.builder,
        new Vector3(1.1, -2.15, side * 1.35),
        new Vector3(reach - 1.7, -2.15, side * 1.35),
      )

      for (const x of [-1.7, 1.7]) {
        for (const y of [-0.8, 0.95]) {
          addScrew(femur.builder, new Vector3(reach / 2 + x, y, z + side * 0.17), out)
        }
      }
    }

    // A shield in front of the shin.
    const shield = polygon(new Shape(), [
      new Vector2(2.6, -1.9),
      new Vector2(shin - 2.6, -1.1),
      new Vector2(shin - 2.2, 0),
      new Vector2(shin - 2.6, 1.1),
      new Vector2(2.6, 1.9),
      new Vector2(1.9, 0),
    ])
    shield.holes.push(circleHole(4.4, 0, 0.55), circleHole(6.2, 0, 0.42))
    const front = move(0, 3.05, 0).multiply(new Matrix4().makeRotationX(-Math.PI / 2))
    tibia.builder.add('shell', plate(shield, 0.36, 0.08), front)
    addPiston(tibia.builder, new Vector3(4.4, -2.1, 0), new Vector3(shin - 1.3, -0.9, 0))
  }

  const foot = new PartBuilder()
  const sole = spec.footRadius / spec.partScale
  foot.add('rubber', disc(1.95, 0.34, 32), move(0, 0.17 - sole, 0))
  foot.add('shell', new CylinderGeometry(1.35, 1.85, 0.5, 32), move(0, 0.59 - sole, 0))
  foot.add('steel', new SphereGeometry(0.75, 22, 14), move(0, 0.75 - sole, 0))

  for (let toe = 0; toe < 4; toe += 1) {
    const angle = Math.PI / 4 + (toe * Math.PI) / 2
    const spike = new ConeGeometry(0.3, 0.9, 12).rotateZ(-Math.PI / 2)
    const turn = new Matrix4().makeRotationY(-angle)
    foot.add('print', spike, turn.multiply(move(1.95, 0.32 - sole, 0)))
  }

  return [...parts, { builder: foot, loadAt: () => 0.04 }]
}

/** A heavy walking machine: olive armor, a cabin, exhaust pipes and a winch. */
export const TITAN_DESIGN: RobotDesign = {
  id: 'titan',
  palette: {
    print: '#2b2e2b',
    accent: '#474b47',
    servo: '#1c1e20',
    label: { color: '#c9ccd0', name: 'DS5160' },
    battery: '#33363c',
    shell: '#6b7440',
  },
  faces: [POWER_BOARD],
  buildChassis,
  buildElectronics,
  buildMovingParts: (spec) => [buildRadar(spec)],
  buildLimb,

  cables: CABLES,
}
