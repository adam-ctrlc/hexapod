import { Euler, Group, Matrix4, Object3D, Vector3 } from 'three'

import type { Leg } from '~/sim/robot-sim'
import type { LegMount, RobotSpec } from '~/sim/robots'

import type { PartBuilder } from './part-builder'

/** One rigid piece of a leg or wheel, drawn around its own joint. */
export interface LimbPart {
  readonly builder: PartBuilder
  /** The load for a distance along the part. */
  readonly loadAt: (x: number) => number
}

/** The joints of one leg or wheel. `joints` has one entry for every `LimbPart`. */
export interface Limb {
  readonly root: Object3D
  readonly joints: readonly Object3D[]
  pose(leg: Leg): void
}

/** The axes of a hanging leg in the body frame: x down, y back, z to the left. */
const HANGING_AXES = new Matrix4().makeBasis(
  new Vector3(0, -1, 0),
  new Vector3(-1, 0, 0),
  new Vector3(0, 0, -1),
)

/**
 * Three joints in a row: coxa, femur and tibia. A fourth part is a foot, which stays level
 * with the body.
 */
function createLeg(spec: RobotSpec, mount: LegMount, hasFoot: boolean): Limb {
  const root = new Group()
  const coxa = new Group()
  const femur = new Group()
  const tibia = new Group()
  const foot = new Group()

  root.position.set(mount.x, 0, mount.z)

  if (spec.legStyle === 'hanging') {
    root.quaternion.setFromRotationMatrix(HANGING_AXES)
  } else {
    root.rotation.y = mount.angle
  }

  femur.position.x = spec.leg.coxa
  tibia.position.x = spec.leg.femur
  foot.position.x = spec.leg.tibia

  tibia.add(foot)
  femur.add(tibia)
  coxa.add(femur)
  root.add(coxa)

  return {
    root,
    joints: hasFoot ? [coxa, femur, tibia, foot] : [coxa, femur, tibia],
    pose({ angles, swing }) {
      coxa.rotation.y = angles.coxa
      femur.rotation.z = angles.femur
      tibia.rotation.z = angles.tibia
      // The toes hang down a little while the foot is in the air.
      const droop = swing >= 0 ? Math.sin(Math.PI * Math.min(1, swing)) * 0.5 : 0
      foot.rotation.z = -angles.femur - angles.tibia + droop
    },
  }
}

/** Where the suspension of a wheel is fixed, and how long its parts are at rest. */
export const SUSPENSION = {
  armHeight: -1,
  armLength: 4.6,
  springHeight: 3.4,
  springInset: 0.6,
  springLength: 5,
  /** From the middle of the wheel in to the joint of the arm. */
  hubInset: 1.7,
} as const

/** A steering hub, a turning wheel, and an arm and a spring that stretch to follow them. */
function createWheel(mount: LegMount): Limb {
  const root = new Group()
  const hub = new Group()
  const wheel = new Group()
  const arm = new Group()
  const spring = new Group()
  const side = Math.sign(mount.z)

  const joint = new Vector3()
  const armStart = new Vector3(mount.x, SUSPENSION.armHeight, mount.z)
  const springStart = new Vector3(
    mount.x,
    SUSPENSION.springHeight,
    mount.z - side * SUSPENSION.springInset,
  )
  const xAxis = new Vector3(1, 0, 0)
  const direction = new Vector3()
  // The outside of the wheel faces +z, so the wheels on the left are turned around.
  const spin = new Euler(0, side < 0 ? Math.PI : 0, 0)

  /** Lays a part along the line between two points and stretches it to fit. */
  const span = (part: Group, from: Vector3, to: Vector3, length: number): void => {
    direction.subVectors(to, from)
    part.position.copy(from)
    part.scale.x = direction.length() / length
    part.quaternion.setFromUnitVectors(xAxis, direction.normalize())
  }

  hub.add(wheel)
  root.add(hub, arm, spring)

  return {
    root,
    joints: [hub, wheel, arm, spring],
    pose({ footInBody, steer, roll }) {
      hub.position.copy(footInBody)
      hub.rotation.y = steer
      spin.z = -roll * (side < 0 ? -1 : 1)
      wheel.rotation.copy(spin)

      joint.copy(footInBody)
      joint.z -= side * SUSPENSION.hubInset
      span(arm, armStart, joint, SUSPENSION.armLength)
      joint.lerp(armStart, 0.25)
      span(spring, springStart, joint, SUSPENSION.springLength)
    },
  }
}

export function createLimb(spec: RobotSpec, mount: LegMount, partCount: number): Limb {
  return spec.wheels ? createWheel(mount) : createLeg(spec, mount, partCount > 3)
}
