import {
  BoxGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Matrix4,
  Path,
  Quaternion,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'
import type { BufferGeometry } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

import { move } from './part-builder'
import type { MaterialName } from './materials'
import type { PartBuilder } from './part-builder'

const UP = new Vector3(0, 1, 0)

/** Half the gap between the two ears of a bracket. A servo with its horn fits inside. */
export const EAR_GAP = 2.4
export const PLATE = 0.3
const EAR_RADIUS = 1.15

/** Turns a part built around the y axis so that it spins around z and points along +x. */
export const SIDEWAYS = new Matrix4().makeBasis(
  new Vector3(-1, 0, 0),
  new Vector3(0, 0, 1),
  new Vector3(0, 1, 0),
)

/** Below this size nobody can see more than one step in a rounded corner. */
const SMALL_PART = 1.2

export function box(width: number, height: number, depth: number, radius = 0.08) {
  const isSmall = Math.min(width, height, depth) < SMALL_PART
  const segments = radius > 0.18 ? 3 : isSmall ? 1 : 2
  return new RoundedBoxGeometry(width, height, depth, segments, radius)
}

/** A wire along a smooth curve through the given points. */
export function wire(points: Vector3[], radius: number): TubeGeometry {
  return new TubeGeometry(new CatmullRomCurve3(points), points.length * 5, radius, 6)
}

export function plate(shape: Shape, thickness: number, bevel = 0.04): ExtrudeGeometry {
  const geometry = new ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: 1,
    curveSegments: 10,
  })
  geometry.translate(0, 0, bevel)

  return geometry
}

export function circleHole(x: number, y: number, radius: number): Path {
  return new Path().absarc(x, y, radius, 0, Math.PI * 2, true)
}

/** Draws a closed loop through a list of points. */
export function polygon<T extends Path>(path: T, points: readonly Vector2[]): T {
  points.forEach((point, index) => {
    if (index === 0) {
      path.moveTo(point.x, point.y)
    } else {
      path.lineTo(point.x, point.y)
    }
  })
  path.closePath()

  return path
}

export function rod(from: Vector3, to: Vector3, radius: number): CylinderGeometry {
  const direction = to.clone().sub(from)
  const length = direction.length()
  const geometry = new CylinderGeometry(radius, radius, length, 12)
  const rotation = new Quaternion().setFromUnitVectors(UP, direction.normalize())
  const middle = from.clone().add(to).multiplyScalar(0.5)

  return geometry.applyQuaternion(rotation).translate(middle.x, middle.y, middle.z)
}

const SCREW_PROFILE = [
  new Vector2(0, 0.05),
  new Vector2(0.05, 0.13),
  new Vector2(0.13, 0.11),
  new Vector2(0.18, 0),
]

// A lathe needs its outline from the bottom up to face outward.
const SCREW_HEAD = new LatheGeometry([...SCREW_PROFILE].reverse(), 12)
const SCREW_SLOT = new BoxGeometry(0.17, 0.02, 0.032).translate(0, 0.119, 0)
const SCREW_CROSS = SCREW_SLOT.clone().rotateY(Math.PI / 2)

/** A small pan head screw with a cross slot. It sits at `at` and faces along `normal`. */
export function addScrew(
  builder: PartBuilder,
  at: Vector3,
  normal: Vector3,
  placement?: Matrix4,
): void {
  const rotation = new Quaternion().setFromUnitVectors(UP, normal)
  const pose = new Matrix4().makeRotationFromQuaternion(rotation).setPosition(at)

  if (placement) {
    pose.premultiply(placement)
  }

  builder.add('steel', SCREW_HEAD.clone(), pose)
  builder.add('plastic', SCREW_SLOT.clone(), pose)
  builder.add('plastic', SCREW_CROSS.clone(), pose)
}

/**
 * A hobby servo with its printed cage. The output shaft is the y axis and the body
 * reaches toward -x.
 */
export function addServo(builder: PartBuilder, placement: Matrix4): void {
  const add = (material: MaterialName, x: number, y: number, z: number) => {
    const offset = placement.clone().multiply(move(x, y, z))
    return (geometry: BufferGeometry) => builder.add(material, geometry, offset)
  }

  // Servo case: bottom cap, middle and gearbox, with a visible seam between them.
  add('servo', -1.02, -1.6, 0)(box(4.02, 0.7, 1.94, 0.1))
  add('servo', -1.02, -0.2, 0)(box(4.07, 2.1, 1.98, 0.06))
  add('servo', -1.02, 1.3, 0)(box(4.02, 0.9, 1.94, 0.1))
  add('servo', -1.02, 0.72, 0)(box(5.5, 0.26, 1.9, 0.05))
  add('servo', 0, 1.85, 0)(new CylinderGeometry(0.92, 0.95, 0.3, 24))
  add('servo', -1.15, 1.8, 0)(new CylinderGeometry(0.45, 0.45, 0.2, 16))
  add('servo', 0, 2.18, 0)(new CylinderGeometry(0.95, 0.95, 0.36, 24))
  add('servo', 0, -2.15, 0)(new CylinderGeometry(0.6, 0.6, 0.45, 20))
  add('label', -2.05, 1.76, 0)(box(1.35, 0.04, 1.5, 0.01))

  // Output horn: a hub and four arms, and the ring of the idler bearing at the other end.
  add('steel', 0, 2.3, 0)(new CylinderGeometry(0.34, 0.34, 0.16, 16))
  add('servo', 0, 2.33, 0)(box(1.7, 0.1, 0.42, 0.04))
  add('servo', 0, 2.33, 0)(box(0.42, 0.1, 1.7, 0.04))
  add('steel', 0, -2.36, 0)(new CylinderGeometry(0.46, 0.46, 0.08, 18))

  // The cable leaves through a rubber sleeve near the bottom.
  add('rubber', -3.25, -1.25, 0)(box(0.5, 0.42, 0.75, 0.08))

  // Printed cage: a plate with six holes on each side and a back wall.
  const side = polygon(new Shape(), [
    new Vector2(-3.45, -1.7),
    new Vector2(-3.15, -2),
    new Vector2(0.85, -2),
    new Vector2(1.15, -1.7),
    new Vector2(1.15, 1.35),
    new Vector2(0.85, 1.65),
    new Vector2(-3.15, 1.65),
    new Vector2(-3.45, 1.35),
  ])

  for (const x of [-2.5, -1.2, 0.1]) {
    side.holes.push(circleHole(x, -1, 0.44), circleHole(x, 0.35, 0.44))
  }

  add('print', 0, 0, 1)(plate(side, 0.24))
  add('print', 0, 0, -1.24)(plate(side, 0.24))
  add('print', -3.46, -0.17, 0)(box(0.3, 3.65, 2.46, 0.05))

  // Ribs along the edges of the cage keep the thin plates stiff.
  for (const side of [-1, 1]) {
    add('print', -1.15, -1.88, side * 1.3)(box(3.9, 0.2, 0.16, 0.04))
    add('print', -1.15, 1.53, side * 1.3)(box(3.9, 0.2, 0.16, 0.04))
  }

  const topScrews = [
    new Vector3(-3.35, 0.86, 0.62),
    new Vector3(-3.35, 0.86, -0.62),
    new Vector3(1.32, 0.86, 0.62),
    new Vector3(1.32, 0.86, -0.62),
  ]

  for (const at of topScrews) {
    addScrew(builder, at, UP, placement)
  }
}

/**
 * A U bracket. Its ears hold the servo shaft on the y axis, and its base plate stands
 * at x = `reach`.
 */
export function addBracket(builder: PartBuilder, placement: Matrix4, reach: number): void {
  const ear = new Shape()
  ear.moveTo(reach - 0.1, -EAR_RADIUS)
  ear.lineTo(0, -EAR_RADIUS)
  ear.absarc(0, 0, EAR_RADIUS, -Math.PI / 2, Math.PI / 2, true)
  ear.lineTo(reach - 0.1, EAR_RADIUS)
  ear.closePath()
  ear.holes.push(circleHole(0, 0, 0.3))

  // Long arms get a slot to save weight.
  if (reach > 3.5) {
    ear.holes.push(
      polygon(new Path(), [
        new Vector2(1.65, -0.35),
        new Vector2(1.95, -0.62),
        new Vector2(reach - 1, -0.62),
        new Vector2(reach - 0.7, -0.35),
        new Vector2(reach - 0.7, 0.35),
        new Vector2(reach - 1, 0.62),
        new Vector2(1.95, 0.62),
        new Vector2(1.65, 0.35),
      ]),
    )
  }

  // Lay the ears flat, then put one above and one below the servo.
  const lay = new Matrix4().makeRotationX(-Math.PI / 2)

  for (const y of [EAR_GAP, -EAR_GAP - PLATE]) {
    builder.add(
      'print',
      plate(ear, PLATE),
      placement
        .clone()
        .multiply(move(0, y, 0))
        .multiply(lay),
    )
  }

  const base = polygon(new Shape(), [
    new Vector2(-EAR_RADIUS, -EAR_GAP - PLATE),
    new Vector2(EAR_RADIUS, -EAR_GAP - PLATE),
    new Vector2(EAR_RADIUS, EAR_GAP + PLATE),
    new Vector2(-EAR_RADIUS, EAR_GAP + PLATE),
  ])

  for (const y of [-1.3, 1.3]) {
    base.holes.push(
      polygon(new Path(), [
        new Vector2(-0.7, y - 0.65),
        new Vector2(-0.7, y + 0.65),
        new Vector2(0.7, y + 0.65),
        new Vector2(0.7, y - 0.65),
      ]),
    )
  }

  const stand = placement
    .clone()
    .multiply(move(reach - PLATE, 0, 0))
    .multiply(new Matrix4().makeRotationY(Math.PI / 2))
  builder.add('print', plate(base, PLATE), stand)

  // Raised rings carry the screws, and long arms get a brace in each corner.
  const face = EAR_GAP + PLATE + 0.1

  for (const side of [-1, 1]) {
    const ring = placement.clone().multiply(move(0, side * (EAR_GAP + PLATE + 0.05), 0))
    builder.add('print', new CylinderGeometry(1, 1.05, 0.12, 28), ring)
  }

  if (reach > 3.5) {
    const inner = reach - PLATE

    for (const side of [-1, 1]) {
      const brace = polygon(new Shape(), [
        new Vector2(inner, side * EAR_GAP),
        new Vector2(inner - 1.1, side * EAR_GAP),
        new Vector2(inner, side * (EAR_GAP - 1.1)),
      ])

      for (const z of [-1, 0.8]) {
        builder.add('print', plate(brace, 0.2), placement.clone().multiply(move(0, 0, z)))
      }
    }
  }

  const down = new Vector3(0, -1, 0)

  for (let quarter = 0; quarter < 4; quarter += 1) {
    const angle = Math.PI / 4 + (quarter * Math.PI) / 2
    const x = Math.cos(angle) * 0.7
    const z = Math.sin(angle) * 0.7

    addScrew(builder, new Vector3(x, face, z), UP, placement)
    addScrew(builder, new Vector3(x, -face, z), down, placement)
  }

  addScrew(builder, new Vector3(0, EAR_GAP + 0.12, 0), UP, placement)
}
