/**
 * The robots and their dimensions, in centimeters.
 *
 * Body frame: +x is forward, +y is up, +z is right.
 *
 * Leg frame of a `spread` leg, like that of a spider: +x points away from the body, +y is up.
 * Leg frame of a `hanging` leg, like that of a dog: +x points down, +y points back.
 */

export type LegId = 'L1' | 'L2' | 'L3' | 'R1' | 'R2' | 'R3'

export interface LegMount {
  readonly id: LegId
  readonly name: string
  readonly x: number
  readonly z: number
  /** Rotation about +y that turns the body's forward direction into the leg's outward one. */
  readonly angle: number
}

export interface LegSize {
  /** Coxa axis to femur axis. */
  readonly coxa: number
  /** Femur axis to tibia axis. */
  readonly femur: number
  /** Tibia axis to the center of the rounded foot. */
  readonly tibia: number
}

export interface Range {
  readonly min: number
  readonly max: number
}

export const ROBOT_IDS = [
  'mega',
  'orbit',
  'scout',
  'rex',
  'strider',
  'buggy',
  'titan',
  'pinch',
  'pico',
] as const

export type RobotId = (typeof ROBOT_IDS)[number]

export type LegStyle = 'spread' | 'hanging'

export interface RobotSpec {
  readonly id: RobotId
  readonly name: string
  readonly summary: string
  /** In kg. Heavy robots start and stop slowly, sink deeper and push light ones aside. */
  readonly mass: number
  readonly legStyle: LegStyle
  readonly leg: LegSize
  readonly mounts: readonly LegMount[]
  /** The foot center rests this far above the floor. */
  readonly footRadius: number
  /** Distance from the coxa axis to a foot in the neutral stance. */
  readonly stanceReach: number
  /** Body height when the robot sits. */
  readonly sitHeight: number
  /** How far the nose points up when the robot sits, in radians. */
  readonly sitPitch: number
  /** From the hips down to the lowest point of the body. */
  readonly bellyDepth: number
  /** Longest step at the normal top speed. */
  readonly stride: number
  /** Multiplies the time of every step. Small robots step faster. */
  readonly tempo: number
  /** The tallest edge that it can step onto. */
  readonly climb: number
  /** Radius of the circle that must stay clear of walls and other robots. */
  readonly bodyRadius: number
  readonly bodyHeight: Range
  readonly stepHeight: Range
  /** Size of its servos and brackets next to a standard 40 x 20 x 40 mm servo. */
  readonly partScale: number
  /** Size of the body, for robots whose legs do not show it. */
  readonly body?: { readonly length: number; readonly width: number; readonly height: number }
  /** How far the body leans over the standing foot, in radians. */
  readonly sway?: number
  /** Wheels take the place of feet. Their radius is `footRadius`. */
  readonly wheels?: { readonly topSpeed: number }
  /** Width of floor that the camera shows around the robot. */
  readonly viewWidth: number
}

const DEGREE = Math.PI / 180

/** Places the left legs as given and mirrors them to the right. */
function mirrorLegs(left: readonly { x: number; z: number; degrees: number }[]): LegMount[] {
  const names = ['front', 'middle', 'rear']
  const leftIds: readonly LegId[] = ['L1', 'L2', 'L3']
  const rightIds: readonly LegId[] = ['R1', 'R2', 'R3']

  const build = (ids: readonly LegId[], side: 'Left' | 'Right', sign: 1 | -1): LegMount[] =>
    left.map(({ x, z, degrees }, index) => ({
      id: ids[index] ?? 'L1',
      name: `${side} ${names[index] ?? ''}`,
      x,
      z: z * sign,
      angle: degrees * sign * DEGREE,
    }))

  return [...build(leftIds, 'Left', 1), ...build(rightIds, 'Right', -1)]
}

function ringLegs(radius: number): LegMount[] {
  return mirrorLegs(
    [30, 90, 150].map((degrees) => ({
      x: radius * Math.cos(degrees * DEGREE),
      z: -radius * Math.sin(degrees * DEGREE),
      degrees,
    })),
  )
}

/** Legs whose feet stand to the side of the hip, and neither in front of it nor behind it. */
function sideLegs(legs: readonly { id: LegId; name: string; x: number; z: number }[]): LegMount[] {
  return legs.map((leg) => ({ ...leg, angle: (-Math.sign(leg.z) * Math.PI) / 2 }))
}

export const ROBOTS: Readonly<Record<RobotId, RobotSpec>> = {
  mega: {
    id: 'mega',
    name: 'Mega',
    summary: 'Black printed parts, 18 standard servos and an Arduino Mega. A steady all-rounder.',
    mass: 2.1,
    legStyle: 'spread',
    leg: { coxa: 4.7, femur: 7.8, tibia: 12.8 },
    mounts: mirrorLegs([
      { x: 11.5, z: -6.5, degrees: 45 },
      { x: 0, z: -8.5, degrees: 90 },
      { x: -11.5, z: -6.5, degrees: 135 },
    ]),
    footRadius: 0.45,
    stanceReach: 14,
    sitHeight: 2.95,
    sitPitch: 0,
    bellyDepth: 2.95,
    viewWidth: 62,
    stride: 9,
    tempo: 1,
    climb: 4.2,
    bodyRadius: 21,
    bodyHeight: { min: 4.5, max: 10 },
    stepHeight: { min: 1.5, max: 5 },
    partScale: 1,
  },
  orbit: {
    id: 'orbit',
    name: 'Orbit',
    summary: 'A round body with a spinning lidar and a Raspberry Pi. Long legs for tall steps.',
    mass: 2.6,
    legStyle: 'spread',
    leg: { coxa: 5.4, femur: 8.8, tibia: 14.6 },
    mounts: ringLegs(10.4),
    footRadius: 0.5,
    stanceReach: 15.5,
    sitHeight: 3.25,
    sitPitch: 0,
    bellyDepth: 3.25,
    viewWidth: 68,
    stride: 10,
    tempo: 1.1,
    climb: 5.2,
    bodyRadius: 22,
    bodyHeight: { min: 5, max: 11.5 },
    stepHeight: { min: 1.7, max: 5.8 },
    partScale: 1.08,
  },
  scout: {
    id: 'scout',
    name: 'Scout',
    summary: 'A small ladybug with micro servos and sonar eyes. Quick, but it needs low steps.',
    mass: 0.55,
    legStyle: 'spread',
    leg: { coxa: 3, femur: 4.9, tibia: 8 },
    mounts: mirrorLegs([
      { x: 6.4, z: -4, degrees: 42 },
      { x: 0, z: -5.1, degrees: 90 },
      { x: -6.4, z: -4, degrees: 138 },
    ]),
    footRadius: 0.36,
    stanceReach: 8.8,
    sitHeight: 1.95,
    sitPitch: 0,
    bellyDepth: 1.95,
    viewWidth: 39,
    stride: 6,
    tempo: 0.7,
    climb: 2.7,
    bodyRadius: 13,
    bodyHeight: { min: 2.9, max: 6.2 },
    stepHeight: { min: 1, max: 3.3 },
    partScale: 0.62,
  },
  rex: {
    id: 'rex',
    name: 'Rex',
    summary: 'A robot dog that trots, sits down like a real one and wags its tail.',
    mass: 3.4,
    legStyle: 'hanging',
    leg: { coxa: 1.2, femur: 9, tibia: 9.5 },
    mounts: sideLegs([
      { id: 'L1', name: 'Left front', x: 10.5, z: -6 },
      { id: 'L2', name: 'Left rear', x: -10.5, z: -6 },
      { id: 'R1', name: 'Right front', x: 10.5, z: 6 },
      { id: 'R2', name: 'Right rear', x: -10.5, z: 6 },
    ]),
    footRadius: 0.9,
    stanceReach: 0.8,
    sitHeight: 11,
    sitPitch: 0.5,
    bellyDepth: 4.2,
    viewWidth: 58,
    stride: 11.5,
    tempo: 0.8,
    climb: 3.6,
    bodyRadius: 17,
    bodyHeight: { min: 11, max: 17 },
    stepHeight: { min: 1.8, max: 5.5 },
    partScale: 1,
    body: { length: 25, width: 8, height: 8 },
  },
  strider: {
    id: 'strider',
    name: 'Strider',
    summary: 'A bird on two long legs. Takes big steps and sways as it walks.',
    mass: 1.4,
    legStyle: 'hanging',
    leg: { coxa: 1.5, femur: 9.5, tibia: 12 },
    mounts: sideLegs([
      { id: 'L1', name: 'Left', x: 0, z: -5.4 },
      { id: 'R1', name: 'Right', x: 0, z: 5.4 },
    ]),
    footRadius: 0.7,
    stanceReach: -1.6,
    sitHeight: 7.5,
    sitPitch: 0.06,
    bellyDepth: 4,
    viewWidth: 58,
    stride: 13,
    tempo: 1.05,
    climb: 4.4,
    bodyRadius: 12,
    bodyHeight: { min: 14, max: 20 },
    stepHeight: { min: 2, max: 6.5 },
    partScale: 1,
    sway: 0.055,
    body: { length: 18, width: 11, height: 10 },
  },
  buggy: {
    id: 'buggy',
    name: 'Buggy',
    summary: 'Four big wheels that all steer, so it can also slide sideways. The fastest one.',
    mass: 1.9,
    legStyle: 'spread',
    leg: { coxa: 0, femur: 0, tibia: 0 },
    mounts: sideLegs([
      { id: 'L1', name: 'Left front', x: 10, z: -4 },
      { id: 'L2', name: 'Left rear', x: -10, z: -4 },
      { id: 'R1', name: 'Right front', x: 10, z: 4 },
      { id: 'R2', name: 'Right rear', x: -10, z: 4 },
    ]),
    footRadius: 4.4,
    stanceReach: 6,
    sitHeight: 4.4,
    sitPitch: 0,
    bellyDepth: 2.6,
    viewWidth: 58,
    stride: 9,
    tempo: 1,
    climb: 2.9,
    bodyRadius: 17,
    bodyHeight: { min: 5.6, max: 9 },
    stepHeight: { min: 0, max: 0 },
    partScale: 1,
    wheels: { topSpeed: 78 },
    body: { length: 27, width: 9, height: 7 },
  },
  titan: {
    id: 'titan',
    name: 'Titan',
    summary: 'A heavy work machine with armor and a cabin. Slow to start, and hard to stop.',
    mass: 9.5,
    legStyle: 'spread',
    leg: { coxa: 6.3, femur: 10.5, tibia: 17.3 },
    mounts: mirrorLegs([
      { x: 13.6, z: -8, degrees: 50 },
      { x: 0, z: -10.5, degrees: 90 },
      { x: -13.6, z: -8, degrees: 130 },
    ]),
    footRadius: 0.75,
    stanceReach: 16.5,
    sitHeight: 4.1,
    sitPitch: 0,
    bellyDepth: 4.1,
    viewWidth: 78,
    stride: 11.5,
    tempo: 1.5,
    climb: 5.6,
    bodyRadius: 28,
    bodyHeight: { min: 6.4, max: 13.4 },
    stepHeight: { min: 2.2, max: 6.4 },
    partScale: 1.35,
  },
  pinch: {
    id: 'pinch',
    name: 'Pinch',
    summary: 'A crab with a wide shell, eyes on stalks and two claws that open and close.',
    mass: 1.7,
    legStyle: 'spread',
    leg: { coxa: 4.2, femur: 7.2, tibia: 11.4 },
    mounts: mirrorLegs([
      { x: 9.2, z: -5.6, degrees: 60 },
      { x: 0, z: -7.4, degrees: 90 },
      { x: -9.2, z: -5.6, degrees: 120 },
    ]),
    footRadius: 0.42,
    stanceReach: 12.8,
    sitHeight: 2.75,
    sitPitch: 0,
    bellyDepth: 2.75,
    viewWidth: 58,
    stride: 8.4,
    tempo: 0.85,
    climb: 3.9,
    bodyRadius: 19.5,
    bodyHeight: { min: 4.1, max: 9 },
    stepHeight: { min: 1.4, max: 4.6 },
    partScale: 0.9,
  },
  pico: {
    id: 'pico',
    name: 'Pico',
    summary: 'As light as an apple: the circuit board is its body. It stops and turns at once.',
    mass: 0.19,
    legStyle: 'spread',
    leg: { coxa: 2.35, femur: 3.8, tibia: 6.3 },
    mounts: mirrorLegs([
      { x: 4.9, z: -3.1, degrees: 45 },
      { x: 0, z: -3.9, degrees: 90 },
      { x: -4.9, z: -3.1, degrees: 135 },
    ]),
    footRadius: 0.3,
    stanceReach: 6.9,
    sitHeight: 1.5,
    sitPitch: 0,
    bellyDepth: 1.5,
    viewWidth: 31,
    stride: 4.8,
    tempo: 0.55,
    climb: 2.5,
    bodyRadius: 10.5,
    bodyHeight: { min: 2.4, max: 4.9 },
    stepHeight: { min: 0.9, max: 2.9 },
    partScale: 0.48,
  },
}

/** How slowly a robot reacts next to one of 2 kg. A robot of eight times the mass is twice as slow. */
export function heaviness({ mass }: RobotSpec): number {
  return Math.cbrt(mass / 2)
}

/** Where the foot of a leg stands when the robot is at rest, in the body frame. */
export function neutralFoot(spec: RobotSpec, mount: LegMount): { x: number; z: number } {
  return {
    x: mount.x + spec.stanceReach * Math.cos(mount.angle),
    z: mount.z - spec.stanceReach * Math.sin(mount.angle),
  }
}

/** Turns a share from 0 to 1 into a value inside a range. */
export function inRange({ min, max }: Range, share: number): number {
  return min + (max - min) * share
}
