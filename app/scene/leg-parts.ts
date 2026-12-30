import { Path, Shape, SphereGeometry, Vector2, Vector3 } from 'three'

import type { RobotSpec } from '~/sim/robots'

import { move, PartBuilder } from './part-builder'
import type { LimbPart } from './limbs'
import {
  addBracket,
  addScrew,
  addServo,
  box,
  circleHole,
  plate,
  polygon,
  rod,
  SIDEWAYS,
} from './shapes'

/** The look of the lower leg: an open truss, a tapered plate or a curved claw. */
type ShinStyle = 'truss' | 'taper' | 'claw'

const COXA_BRACKET_REACH = 2.2
const FEMUR_BRACKET_REACH = 4.2

/** Half the width of the lower leg, measured to the outside of its side plates. */
const SHIN_HALF_WIDTH = 2.3
const SHIN_PLATE = 0.3

const RIGHT = new Vector3(0, 0, 1)
const LEFT = new Vector3(0, 0, -1)

/** Two brackets back to back: one turns on the vertical shaft, the other holds the femur. */
function buildCoxa(length: number): LimbPart {
  const builder = new PartBuilder()
  const femurAxis = move(length, 0, 0).multiply(SIDEWAYS)

  addBracket(builder, move(0, 0, 0), COXA_BRACKET_REACH)
  addBracket(builder, femurAxis, length - COXA_BRACKET_REACH)

  return { builder, loadAt: (x) => 0.5 - 0.018 * x }
}

/** A servo at the hip end and a long bracket that reaches up to the knee. */
function buildFemur(length: number): LimbPart {
  const builder = new PartBuilder()
  const kneeAxis = move(length, 0, 0).multiply(SIDEWAYS)

  addServo(builder, SIDEWAYS)
  addBracket(builder, kneeAxis, length - (7.8 - FEMUR_BRACKET_REACH))

  return { builder, loadAt: (x) => 0.42 - 0.012 * x }
}

interface ShinDesign {
  readonly shape: Shape
  /** Rods between the two side plates. */
  readonly ties: readonly Vector2[]
}

/** Three cut-outs leave a zigzag of struts between the two edges. */
function trussShin(length: number, foot: number): ShinDesign {
  const wall = 0.4
  const outerEdge = (x: number) => 1.9 - (0.95 / (length - 4.4)) * (x - 3.2)
  const innerEdge = (x: number) => -1.4 + (0.55 / (length - 4.9)) * (x - 3.6)
  const outer = (x: number) => new Vector2(x, outerEdge(x) - wall)
  const inner = (x: number) => new Vector2(x, innerEdge(x) + wall)

  const shape = new Shape()
  shape.moveTo(1.3, -1.2)
  shape.lineTo(3.6, innerEdge(3.6))
  shape.lineTo(length - 1.3, innerEdge(length - 1.3))
  shape.lineTo(length, -foot)
  shape.absarc(length, 0, foot, -Math.PI / 2, Math.PI / 2, false)
  shape.lineTo(length - 1.2, outerEdge(length - 1.2))
  shape.lineTo(3.2, outerEdge(3.2))
  shape.lineTo(1.3, 1.25)
  shape.closePath()
  shape.holes.push(
    polygon(new Path(), [inner(4.2), outer(4.2), inner(6.7)]),
    polygon(new Path(), [outer(4.9), outer(9), inner(7.3)]),
    polygon(new Path(), [inner(7.9), outer(9.6), outer(length - 1.7), inner(length - 1.7)]),
    circleHole(length - 0.5, 0, 0.16),
  )

  return {
    shape,
    ties: [
      new Vector2(3.9, 1.5),
      new Vector2(4, -1.05),
      new Vector2(9.3, 0.95),
      new Vector2(7.6, -0.8),
    ],
  }
}

/** Broad at the knee with an angular cap around the servo, then narrow down to the foot. */
function taperShin(length: number, foot: number): ShinDesign {
  const shape = polygon(new Shape(), [
    new Vector2(-1.45, -0.7),
    new Vector2(-0.7, -1.5),
    new Vector2(3.8, -1.7),
    new Vector2(length - 2, -0.75),
    new Vector2(length, -foot),
    new Vector2(length + foot * 0.6, 0),
    new Vector2(length, foot),
    new Vector2(length - 1.6, 0.95),
    new Vector2(5.4, 2.3),
    new Vector2(2.6, 2.75),
    new Vector2(-0.4, 1.9),
    new Vector2(-1.45, 0.9),
  ])
  shape.holes.push(
    circleHole(0, 0, 1.22),
    polygon(new Path(), [
      new Vector2(4.4, -1.15),
      new Vector2(4.1, 1.8),
      new Vector2(5.4, 1.75),
      new Vector2(7.9, 1.2),
      new Vector2(7.5, -0.85),
    ]),
    polygon(new Path(), [
      new Vector2(8.1, -0.75),
      new Vector2(8.5, 1.05),
      new Vector2(length - 2.2, 0.6),
      new Vector2(length - 2.4, -0.35),
    ]),
    polygon(new Path(), [new Vector2(1.7, 1.75), new Vector2(2.8, 2.25), new Vector2(3.4, 1.8)]),
  )

  return {
    shape,
    ties: [new Vector2(3.75, 2.15), new Vector2(3.9, -1.35), new Vector2(8.05, 0.2)],
  }
}

/** A curved leg like that of an insect, with a row of shrinking holes. */
function clawShin(length: number, foot: number): ShinDesign {
  const shape = new Shape()
  shape.moveTo(1.3, -1.3)
  shape.lineTo(3.4, -1.5)
  shape.quadraticCurveTo(length * 0.66, -0.35, length - 0.2, -foot)
  shape.lineTo(length - 0.2, foot)
  shape.quadraticCurveTo(length * 0.7, 2.75, 3.1, 2.15)
  shape.lineTo(1.3, 1.45)
  shape.closePath()
  shape.holes.push(
    circleHole(4.9, 0.42, 0.78),
    circleHole(7, 0.62, 0.62),
    circleHole(8.85, 0.68, 0.46),
    circleHole(10.3, 0.58, 0.32),
  )

  return { shape, ties: [new Vector2(3.6, 1.55), new Vector2(3.7, -1.05)] }
}

const SHINS: Readonly<Record<ShinStyle, (length: number, foot: number) => ShinDesign>> = {
  truss: trussShin,
  taper: taperShin,
  claw: clawShin,
}

/** The knee servo between two side plates, tied together by rods and a wide foot. */
function buildTibia(length: number, foot: number, style: ShinStyle): LimbPart {
  const builder = new PartBuilder()
  const { shape, ties } = SHINS[style](length, foot)

  addServo(builder, SIDEWAYS)
  builder.add('print', plate(shape, SHIN_PLATE), move(0, 0, SHIN_HALF_WIDTH - SHIN_PLATE))
  builder.add('print', plate(shape, SHIN_PLATE), move(0, 0, -SHIN_HALF_WIDTH))

  for (const { x, y } of ties) {
    const left = new Vector3(x, y, -SHIN_HALF_WIDTH)
    const right = new Vector3(x, y, SHIN_HALF_WIDTH)

    builder.add('print', rod(left, right, 0.17))
    builder.add('steel', rod(left.clone().setZ(-0.9), right.clone().setZ(0.9), 0.21))
    addScrew(builder, right, RIGHT)
    addScrew(builder, left, LEFT)
  }

  for (const side of [-1, 1]) {
    const at = new Vector3(2.2, side * 0.85, SHIN_HALF_WIDTH)
    addScrew(builder, at, RIGHT)
    addScrew(builder, at.clone().setZ(-SHIN_HALF_WIDTH), LEFT)
  }

  const width = SHIN_HALF_WIDTH * 2

  if (style === 'claw') {
    // Two round rubber toes on a thin bar.
    for (const side of [-1, 1]) {
      const toe = move(length, 0, side * (SHIN_HALF_WIDTH - 0.2))
      builder.add('rubber', new SphereGeometry(foot, 18, 12), toe)
    }

    builder.add('accent', box(0.5, 0.5, width - 0.7, 0.2), move(length - 0.3, 0, 0))
  } else {
    builder.add('rubber', box(foot * 2, foot * 2, width - 0.1, foot * 0.9), move(length, 0, 0))
    builder.add('print', box(0.3, 1.1, width - 0.2, 0.06), move(length - 1.45, 0.05, 0))
  }

  if (style === 'taper') {
    // Colored caps on both sides of the knee.
    for (const side of [-1, 1]) {
      const cap = move(2.6, 0.2, side * (SHIN_HALF_WIDTH + 0.02))
      builder.add('accent', box(1.7, 1.5, 0.22, 0.08), cap)
    }
  }

  return { builder, loadAt: (x) => (x < 3.7 ? 0.3 : 0.13 - 0.009 * x) }
}

/** A leg made of three standard servos and printed brackets. */
export function buildServoLeg(spec: RobotSpec, style: ShinStyle): LimbPart[] {
  const { leg, footRadius, partScale: scale } = spec

  return [
    buildCoxa(leg.coxa / scale),
    buildFemur(leg.femur / scale),
    buildTibia(leg.tibia / scale, footRadius / scale, style),
  ]
}
