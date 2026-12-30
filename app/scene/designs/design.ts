import { Matrix4, Shape, TorusGeometry, Vector2, Vector3 } from 'three'

import type { LegMount, RobotId, RobotSpec } from '~/sim/robots'

import type { Face } from '../circuit-board'
import { addPlug, bar } from '../electronics'
import type { LimbPart } from '../limbs'
import type { Palette } from '../materials'
import { move } from '../part-builder'
import type { PartBuilder } from '../part-builder'
import { addScrew, addServo, box, polygon } from '../shapes'

/** Height of the upper deck, for parts drawn around a standard servo. */
export const DECK_TOP = 2.3
export const DECK_THICKNESS = 0.3

/** A part that moves by itself, such as a lidar or a tail. */
export interface MovingPart {
  readonly builder: PartBuilder
  readonly position: Vector3
  /** `spin` keeps turning, and `wag` swings from side to side. */
  readonly motion: 'spin' | 'wag'
  /** Radians per second. */
  readonly speed: number
  /** How far it swings to each side, in radians. A negative angle starts to the other side. */
  readonly angle?: number
}

export interface Cables {
  /** Colors of the three wires in a servo cable. */
  readonly strands: readonly [string, string, string]
  /** Where a leg's cable starts. `slot` is -1, 0 or 1 for the three cables of a leg. */
  startCable(mount: LegMount, slot: number, scale: number): Vector3[]
}

/** The look of one robot. Shapes are drawn for a standard servo and scaled to the robot. */
export interface RobotDesign {
  readonly id: RobotId
  readonly palette: Palette
  /** Printed pictures: the tops of circuit boards, and stickers. */
  readonly faces?: readonly Face[]
  readonly cables?: Cables
  buildChassis(spec: RobotSpec): PartBuilder
  /** Everything that is not structure. The load finish hides it. */
  buildElectronics(spec: RobotSpec): PartBuilder
  buildMovingParts?(spec: RobotSpec): readonly MovingPart[]
  /** The parts of one leg or wheel, in the order of its joints. See `limbs.ts`. */
  buildLimb(spec: RobotSpec): readonly LimbPart[]
}

const PAD_INSET = 2.5
const PAD_HALF_WIDTH = 1.6
const UP = new Vector3(0, 1, 0)

/**
 * A deck with one flat pad per leg and a notch between neighboring legs. The gaps at the
 * front and the back stay straight when `openEnds` is set.
 */
export function deckOutline(spec: RobotSpec, notch: number, openEnds: boolean): Shape {
  const scale = spec.partScale
  const mounts = [...spec.mounts].sort((a, b) => a.angle - b.angle)
  const points: Vector2[] = []

  mounts.forEach((mount, index) => {
    // The deck is drawn flat with y pointing left, so the angles run the same way as on the robot.
    const direction = new Vector2(Math.cos(mount.angle), Math.sin(mount.angle))
    const across = new Vector2(-direction.y, direction.x)
    const center = new Vector2(mount.x / scale, -mount.z / scale).addScaledVector(
      direction,
      -PAD_INSET,
    )
    points.push(
      center.clone().addScaledVector(across, -PAD_HALF_WIDTH),
      center.clone().addScaledVector(across, PAD_HALF_WIDTH),
    )

    const next = mounts[(index + 1) % mounts.length]
    const crossesEnd = next !== undefined && Math.sign(next.z) !== Math.sign(mount.z)

    if (next && !(openEnds && crossesEnd)) {
      const middle = new Vector2(mount.x + next.x, -(mount.z + next.z)).divideScalar(scale * 2)
      points.push(middle.multiplyScalar(notch))
    }
  })

  return polygon(new Shape(), points)
}

/** The six servos that are fixed to the body, with the deck screws and cable ties around them. */
export function addHips(builder: PartBuilder, spec: RobotSpec): void {
  for (const { x, z, angle } of spec.mounts) {
    const placement = move(x / spec.partScale, 0, z / spec.partScale).multiply(
      new Matrix4().makeRotationY(angle),
    )
    addServo(builder, placement)

    for (const side of [-1, 1]) {
      for (const inset of [-2.85, -3.7]) {
        addScrew(builder, new Vector3(inset, DECK_TOP, side * 1.2), UP, placement)
      }
    }
  }
}

/** Puts a plug on the start of every servo cable. */
export function addPlugs(builder: PartBuilder, spec: RobotSpec, cables: Cables): void {
  for (const mount of spec.mounts) {
    for (const slot of [-1, 0, 1]) {
      const [start, next] = cables.startCable(mount, slot, spec.partScale)

      if (start && next) {
        addPlug(builder, start, next)
      }
    }
  }
}

/** A black strap over the cables of each leg, and a sleeve where one goes into the hip servo. */
export function addCableTies(builder: PartBuilder, spec: RobotSpec): void {
  for (const { x, z, angle } of spec.mounts) {
    const hip = move(x / spec.partScale, 0, z / spec.partScale).multiply(
      new Matrix4().makeRotationY(angle),
    )
    const place = (offsetX: number, y: number, offsetZ: number): Matrix4 =>
      hip.clone().multiply(move(offsetX, DECK_TOP + y, offsetZ))

    const strap = new TorusGeometry(0.95, 0.06, 8, 32).rotateY(Math.PI / 2).scale(1.8, 0.48, 1.3)
    builder.add('rubber', strap, place(-3.55, 0.46, 0))
    builder.add('rubber', box(0.3, 0.26, 0.34, 0.04), place(-3.55, 0.5, 1.24))
    builder.add('rubber', bar(0.16, 0.5, 0.05), place(-3.55, 0.86, 1.28))
    builder.add('rubber', box(0.4, 0.5, 0.78, 0.1), place(-1.95, -0.4, 0.1))
  }
}
