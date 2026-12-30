import type { LegMount, LegSize, LegStyle } from './robots'

/** Joint angles in radians. */
export interface JointAngles {
  /** Swing around the vertical axis. Positive turns counterclockwise from above. */
  coxa: number
  /** Lift from horizontal. Positive raises the knee. */
  femur: number
  /** Bend relative to the femur. Zero is a straight leg, negative folds it down. */
  tibia: number
}

export interface Point {
  x: number
  y: number
  z: number
}

/** Keeps the knee a little away from fully straight and fully folded. */
const REACH_MARGIN = 0.05

/**
 * Finds the joint angles that put the foot at a point in the leg frame.
 * A point out of reach is pulled back to the nearest reachable distance.
 */
export function solveLeg(size: LegSize, target: Readonly<Point>, out: JointAngles): JointAngles {
  const { coxa, femur, tibia } = size
  const nearest = Math.abs(tibia - femur) + REACH_MARGIN
  const furthest = tibia + femur - REACH_MARGIN

  const outward = Math.hypot(target.x, target.z) - coxa
  const distance = Math.min(furthest, Math.max(nearest, Math.hypot(outward, target.y)))

  const femurSquared = femur * femur
  const tibiaSquared = tibia * tibia
  const distanceSquared = distance * distance

  const slope = Math.atan2(target.y, outward)
  const hip = Math.acos((femurSquared + distanceSquared - tibiaSquared) / (2 * femur * distance))
  const knee = Math.acos((femurSquared + tibiaSquared - distanceSquared) / (2 * femur * tibia))

  out.coxa = Math.atan2(-target.z, target.x)
  out.femur = slope + hip
  out.tibia = knee - Math.PI

  return out
}

/** The reverse of `solveLeg`: where the foot is for a set of joint angles. */
export function footPosition(size: LegSize, angles: Readonly<JointAngles>, out: Point): Point {
  const shin = angles.femur + angles.tibia
  const outward = size.coxa + size.femur * Math.cos(angles.femur) + size.tibia * Math.cos(shin)

  out.x = outward * Math.cos(angles.coxa)
  out.y = size.femur * Math.sin(angles.femur) + size.tibia * Math.sin(shin)
  out.z = -outward * Math.sin(angles.coxa)

  return out
}

/** Turns a point in the body frame into the frame of a leg. `out` may be the same point. */
export function bodyToLeg(
  style: LegStyle,
  mount: LegMount,
  point: Readonly<Point>,
  out: Point,
): Point {
  const x = point.x - mount.x
  const z = point.z - mount.z
  const { y } = point

  if (style === 'hanging') {
    out.x = -y
    out.y = -x
    out.z = -z
    return out
  }

  const cos = Math.cos(mount.angle)
  const sin = Math.sin(mount.angle)
  out.x = x * cos - z * sin
  out.y = y
  out.z = x * sin + z * cos

  return out
}

/** The reverse of `bodyToLeg`. */
export function legToBody(
  style: LegStyle,
  mount: LegMount,
  point: Readonly<Point>,
  out: Point,
): Point {
  const { x, y, z } = point

  if (style === 'hanging') {
    out.x = mount.x - y
    out.y = -x
    out.z = mount.z - z
    return out
  }

  const cos = Math.cos(mount.angle)
  const sin = Math.sin(mount.angle)
  out.x = mount.x + x * cos + z * sin
  out.y = y
  out.z = mount.z + z * cos - x * sin

  return out
}
