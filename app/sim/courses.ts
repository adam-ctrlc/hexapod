import type { Road } from './roads'
import type { Spill } from './spills'
import type { Block } from './terrain'

export const COURSE_IDS = ['open', 'workshop', 'steps', 'track', 'kitchen', 'bowling'] as const

export type CourseId = (typeof COURSE_IDS)[number]

export type PropKind =
  | 'tennisBall'
  | 'beachBall'
  | 'cube'
  | 'cone'
  | 'can'
  | 'domino'
  | 'bottle'
  | 'cup'
  | 'carton'
  | 'fruit'
  | 'duck'
  | 'barrel'
  | 'tire'

/** Something loose that the robots can push over. */
export interface PropSpec {
  readonly kind: PropKind
  readonly x: number
  readonly z: number
  /** Height of its underside. */
  readonly y?: number
  readonly angle?: number
  /** Something that has already fallen over. */
  readonly lying?: boolean
}

/** Sizes in centimeters. */
export const TENNIS_BALL_RADIUS = 3.35
export const BEACH_BALL_RADIUS = 11
export const CUBE_SIZE = 5
export const CONE = { radius: 3.6, base: 9, height: 11 } as const
export const CAN = { radius: 3.3, height: 11.5 } as const
export const DOMINO = { thickness: 1.1, height: 6.4, width: 3.2 } as const
export const BOTTLE = { radius: 3.2, height: 20.5 } as const
export const CUP = { radius: 3.9, foot: 2.7, height: 9.2 } as const
export const CARTON = { width: 7, height: 19.5 } as const
export const FRUIT_RADIUS = 3.7
export const DUCK = { length: 7.6, width: 5.6, height: 6.8 } as const
export const BARREL = { radius: 6.2, height: 17 } as const
export const TIRE = { radius: 7.6, hole: 3.9, width: 5 } as const

/** From the underside of a prop to its center. */
export const PROP_HALF_HEIGHTS: Readonly<Record<PropKind, number>> = {
  tennisBall: TENNIS_BALL_RADIUS,
  beachBall: BEACH_BALL_RADIUS,
  cube: CUBE_SIZE / 2,
  cone: CONE.height / 2,
  can: CAN.height / 2,
  domino: DOMINO.height / 2,
  bottle: BOTTLE.height / 2,
  cup: CUP.height / 2,
  carton: CARTON.height / 2,
  fruit: FRUIT_RADIUS,
  duck: DUCK.height / 2,
  barrel: BARREL.height / 2,
  tire: TIRE.width / 2,
}

/** The same for a prop that lies on its side. */
const LYING_HALF_HEIGHTS: Readonly<Partial<Record<PropKind, number>>> = {
  bottle: BOTTLE.radius,
  cup: CUP.radius,
  carton: CARTON.width / 2,
  barrel: BARREL.radius,
  can: CAN.radius,
}

/** Height of the middle of a prop before anything moves it. */
export function propCenter({ kind, y = 0, lying }: PropSpec): number {
  return y + ((lying ? LYING_HALF_HEIGHTS[kind] : undefined) ?? PROP_HALF_HEIGHTS[kind])
}

/** A banner over the road, high enough for every robot to pass. */
export interface Gate {
  readonly x: number
  readonly z: number
  readonly angle: number
  /** Distance between its two posts. */
  readonly span: number
  readonly height: number
  readonly text: string
}

export interface Course {
  readonly name: string
  readonly summary: string
  readonly blocks: readonly Block[]
  readonly props: readonly PropSpec[]
  readonly spills: readonly Spill[]
  readonly roads: readonly Road[]
  readonly gates: readonly Gate[]
}

/** The same numbers in every session, so a course always looks the same. */
function createRandom(seed: number): () => number {
  let state = seed

  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0
    return state / 4_294_967_296
  }
}

/** Loose bricks in rows, each at its own height and angle. */
function brickField(
  originX: number,
  originZ: number,
  columns: number,
  rows: number,
  maxHeight: number,
): Block[] {
  const random = createRandom(columns * 131 + rows * 17)
  const bricks: Block[] = []

  for (let column = 0; column < columns; column += 1) {
    for (let row = 0; row < rows; row += 1) {
      bricks.push({
        kind: 'brick',
        x: originX + column * 11.5 + (random() - 0.5) * 2,
        z: originZ + row * 11.5 + (random() - 0.5) * 2,
        width: 10,
        depth: 8.5,
        height: 0.8 + random() * (maxHeight - 0.8),
        angle: (random() - 0.5) * 0.7,
      })
    }
  }

  return bricks
}

function dominoRow(fromX: number, z: number, count: number): PropSpec[] {
  return Array.from({ length: count }, (_, index) => ({
    kind: 'domino',
    x: fromX + index * 3.8,
    z: z + Math.sin(index * 0.32) * 5,
    angle: Math.cos(index * 0.32) * -0.4,
  }))
}

/** A wall of cubes, one row on top of the other. */
function cubeStack(x: number, z: number, base: number): PropSpec[] {
  const cubes: PropSpec[] = []

  for (let level = 0; level < base; level += 1) {
    for (let index = 0; index < base - level; index += 1) {
      cubes.push({
        kind: 'cube',
        x,
        z: z + (index - (base - level - 1) / 2) * 5.2,
        y: level * 5,
        angle: (index - level) * 0.04,
      })
    }
  }

  return cubes
}

/** Cups in a pyramid, upside down like at a fair. */
function cupStack(x: number, z: number, base: number): PropSpec[] {
  const cups: PropSpec[] = []

  for (let level = 0; level < base; level += 1) {
    for (let index = 0; index < base - level; index += 1) {
      cups.push({
        kind: 'cup',
        x,
        z: z + (index - (base - level - 1) / 2) * (CUP.radius * 2 + 0.3),
        y: level * CUP.height,
      })
    }
  }

  return cups
}

/** Bottles in a triangle that points at the robot, like bowling pins. */
function bottlePins(x: number, z: number): PropSpec[] {
  const pins: PropSpec[] = []

  for (let row = 0; row < 4; row += 1) {
    for (let index = 0; index <= row; index += 1) {
      pins.push({ kind: 'bottle', x: x + row * 12, z: z + (index - row / 2) * 13.5 })
    }
  }

  return pins
}

/** Round beams across the path, one after the other. */
function logRow(kind: 'log' | 'pipe', x: number, z: number, heights: Float32Array): Block[] {
  return Array.from(heights, (height, index) => ({
    kind,
    x: x + index * 27,
    z: z + (index % 2 === 0 ? 1.5 : -1.5),
    width: height * 3,
    depth: 60,
    height,
    angle: (index % 2 === 0 ? 1 : -1) * 0.05,
    form: 'barrel',
  }))
}

/** Low steps up to a deck. The first one starts at `x`. */
function stairs(x: number, count: number, rise: number): Block[] {
  return Array.from({ length: count }, (_, index) => ({
    kind: 'platform',
    x: x + 10 + index * 20,
    z: 0,
    width: 20,
    depth: 64,
    height: (index + 1) * rise,
  }))
}

/** A ramp up, a deck and a ramp down. The first ramp starts at `x`. */
function hill(x: number, ramp: number, deck: number, depth: number, height: number): Block[] {
  return [
    { kind: 'ramp', x: x + ramp / 2, z: 0, width: ramp, depth, height, startHeight: 0 },
    { kind: 'platform', x: x + ramp + deck / 2, z: 0, width: deck, depth, height },
    {
      kind: 'ramp',
      x: x + ramp * 1.5 + deck,
      z: 0,
      width: ramp,
      depth,
      height,
      startHeight: 0,
      angle: Math.PI,
    },
  ]
}

const TIRE_STACK = { kind: 'tires', width: 17, depth: 17, form: 'disc' } as const

/** Two posts for a gate, which robots have to walk between. */
function gatePosts({ x, z, angle, span, height }: Gate): Block[] {
  return [-1, 1].map((side) => ({
    kind: 'post',
    x: x + (side * Math.sin(angle) * span) / 2,
    z: z + (side * Math.cos(angle) * span) / 2,
    width: 5,
    depth: 5,
    height,
    angle,
  }))
}

const WORKSHOP: Course = {
  name: 'Workshop',
  summary: 'Ramps, planks, bricks and a puddle, then a steep hill with bottles behind it.',
  blocks: [
    // Straight ahead: up a ramp, over a platform and down again.
    ...hill(48, 52, 54, 56, 7),

    // Left: planks across the path.
    { kind: 'plank', x: 78, z: -76, width: 12, depth: 58, height: 1.8, angle: 0.06 },
    { kind: 'plank', x: 100, z: -76, width: 12, depth: 58, height: 2.4, angle: -0.08 },
    { kind: 'plank', x: 122, z: -78, width: 12, depth: 58, height: 1.8, angle: 0.1 },
    { kind: 'plank', x: 145, z: -76, width: 12, depth: 58, height: 2.6, angle: -0.04 },

    // Right: a field of bricks.
    ...brickField(68, 56, 7, 5, 2.6),

    // Too tall to climb, so the robot has to walk around them.
    { kind: 'crate', x: 200, z: -72, width: 34, depth: 34, height: 26, angle: 0.3 },
    { kind: 'crate', x: 234, z: -50, width: 28, depth: 28, height: 22, angle: -0.2 },
    { kind: 'box', x: 206, z: 66, width: 38, depth: 28, height: 20, angle: -0.35 },
    { kind: 'book', x: 14, z: 78, width: 24, depth: 17, height: 9, angle: 0.4 },
    { kind: 'tin', x: -46, z: -34, width: 16, depth: 16, height: 18, form: 'disc' },
    { kind: 'tin', x: -60, z: -18, width: 16, depth: 16, height: 18, form: 'disc' },

    // Further out: a steep hill in the middle, logs on the left and pipes on the right.
    ...hill(340, 96, 56, 62, 20),
    ...logRow('log', 300, -96, Float32Array.of(1.8, 2.2, 2.6, 2.2, 3, 2.4)),
    ...logRow('pipe', 300, 98, Float32Array.of(1.6, 2.4, 2, 2.6, 2.2)),
    { kind: 'crate', x: 482, z: -84, width: 34, depth: 34, height: 26, angle: -0.15 },
    { kind: 'box', x: 470, z: 92, width: 36, depth: 28, height: 18, angle: 0.25 },
    { kind: 'box', x: 500, z: 74, width: 26, depth: 24, height: 14, angle: -0.3 },
    { ...TIRE_STACK, x: 322, z: -44, height: 15 },
    { ...TIRE_STACK, x: 322, z: 44, height: 15 },
  ],
  props: [
    { kind: 'tennisBall', x: 38, z: 22 },
    { kind: 'tennisBall', x: 127, z: 12, y: 7.2 },
    { kind: 'beachBall', x: 44, z: -44 },
    { kind: 'cone', x: 40, z: 40 },
    { kind: 'cone', x: 52, z: -26 },
    { kind: 'cone', x: 212, z: 0 },
    { kind: 'can', x: 30, z: -30 },
    { kind: 'can', x: 24, z: 44 },
    { kind: 'can', x: 127, z: -16, y: 7.2 },
    ...cubeStack(236, 22, 5),
    ...dominoRow(-66, 76, 16),
    { kind: 'bottle', x: 58, z: -40 },
    { kind: 'bottle', x: 262, z: 34, lying: true, angle: 0.7 },
    { kind: 'duck', x: 292, z: -10, angle: 0.8 },
    { kind: 'barrel', x: 276, z: -52 },
    { kind: 'barrel', x: 290, z: -60 },
    { kind: 'barrel', x: 294, z: -38, lying: true, angle: 0.5 },
    { kind: 'tire', x: 262, z: 66 },
    { kind: 'tire', x: 263, z: 67, y: 5 },
    // The ball rolls down the hill into the bottles.
    { kind: 'beachBall', x: 464, z: 0, y: 20.2 },
    ...bottlePins(628, 0),
  ],
  spills: [
    { kind: 'water', x: 284, z: 4, radius: 26 },
    { kind: 'oil', x: 262, z: -58, radius: 11 },
  ],
  roads: [],
  gates: [],
}

const STEPS: Course = {
  name: 'Steps',
  summary: 'Stairs, a rough field, a big puddle and hurdles, then a much taller staircase.',
  blocks: [
    ...stairs(42, 5, 2.4),
    { kind: 'platform', x: 172, z: 0, width: 60, depth: 64, height: 12 },
    {
      kind: 'ramp',
      x: 242,
      z: 0,
      width: 80,
      depth: 64,
      height: 12,
      startHeight: 0,
      angle: Math.PI,
    },
    ...brickField(300, -34, 8, 7, 3.6),
    { kind: 'crate', x: 172, z: 62, width: 30, depth: 30, height: 24, angle: 0.15 },
    { kind: 'crate', x: 60, z: -62, width: 30, depth: 30, height: 24, angle: -0.25 },

    // Hurdles behind the puddle, then up again.
    ...logRow('log', 500, 0, Float32Array.of(1.6, 2, 2.4, 2, 2.4)),
    ...stairs(650, 9, 2.4),
    { kind: 'platform', x: 860, z: 0, width: 60, depth: 64, height: 21.6 },
    {
      kind: 'ramp',
      x: 950,
      z: 0,
      width: 120,
      depth: 64,
      height: 21.6,
      startHeight: 0,
      angle: Math.PI,
    },
    { kind: 'crate', x: 700, z: 66, width: 34, depth: 34, height: 26, angle: 0.2 },
    { kind: 'crate', x: 742, z: -62, width: 30, depth: 30, height: 24, angle: -0.1 },
  ],
  props: [
    { kind: 'beachBall', x: 172, z: -12, y: 12.2 },
    { kind: 'cone', x: 150, z: 22, y: 12.2 },
    { kind: 'cone', x: 194, z: 22, y: 12.2 },
    { kind: 'tennisBall', x: 40, z: 44 },
    { kind: 'can', x: 30, z: -44 },
    ...cubeStack(292, -58, 4),
    { kind: 'duck', x: 440, z: 14, angle: -0.6 },
    { kind: 'duck', x: 454, z: -12, angle: 1.9 },
    { kind: 'bottle', x: 408, z: 40, lying: true, angle: -0.5 },
    { kind: 'cone', x: 402, z: -48 },
    { kind: 'cone', x: 480, z: 44 },
    { kind: 'barrel', x: 640, z: 46 },
    { kind: 'tire', x: 640, z: -48 },
    { kind: 'beachBall', x: 868, z: 0, y: 21.8 },
    ...cupStack(1040, 0, 5),
  ],
  spills: [{ kind: 'water', x: 442, z: 2, radius: 34 }],
  roads: [],
  gates: [],
}

const START_GATE: Gate = { x: 44, z: 0, angle: 0, span: 98, height: 62, text: 'START' }

const TRACK: Course = {
  name: 'Track',
  summary: 'A race track with a hill, speed bumps, tire walls, water and an oil spill.',
  blocks: [
    ...gatePosts(START_GATE),
    ...hill(150, 46, 34, 74, 7),
    { kind: 'bump', x: 96, z: 0, width: 9, depth: 70, height: 1.7, form: 'barrel' },
    { kind: 'bump', x: 118, z: 0, width: 9, depth: 70, height: 1.7, form: 'barrel' },
    { kind: 'bump', x: -98, z: -110, width: 9, depth: 70, height: 1.7, form: 'barrel', angle: 1.6 },
    { kind: 'bump', x: -97, z: -134, width: 9, depth: 70, height: 1.7, form: 'barrel', angle: 1.6 },

    // Tires around the outside of the big curve.
    { ...TIRE_STACK, x: 432, z: -4, height: 15 },
    { ...TIRE_STACK, x: 450, z: -18, height: 20 },
    { ...TIRE_STACK, x: 464, z: -36, height: 15 },
    { ...TIRE_STACK, x: 474, z: -57, height: 20 },
    { ...TIRE_STACK, x: 479, z: -80, height: 15 },
    { ...TIRE_STACK, x: 478, z: -104, height: 20 },
    { ...TIRE_STACK, x: 472, z: -127, height: 15 },

    // Tires on the road make a chicane.
    { ...TIRE_STACK, x: 268, z: -128, height: 15 },
    { ...TIRE_STACK, x: 214, z: -158, height: 15 },
    { ...TIRE_STACK, x: -26, z: -282, height: 15 },
    { kind: 'crate', x: 330, z: -84, width: 32, depth: 32, height: 24, angle: 0.4 },
    { kind: 'box', x: 296, z: -66, width: 30, depth: 24, height: 16, angle: -0.2 },
  ],
  props: [
    { kind: 'cone', x: 330, z: -38 },
    { kind: 'cone', x: 352, z: -48 },
    { kind: 'cone', x: 370, z: -64 },
    { kind: 'cone', x: 376, z: -88 },
    { kind: 'cone', x: 118, z: -168 },
    { kind: 'cone', x: 96, z: -198 },
    { kind: 'cone', x: 60, z: -222 },
    { kind: 'barrel', x: 136.6, z: 51 },
    { kind: 'barrel', x: 149.4, z: 51 },
    { kind: 'barrel', x: 143, z: 51, y: 17 },
    { kind: 'barrel', x: 176, z: -262, lying: true, angle: 0.4 },
    { kind: 'tire', x: 300, z: 46 },
    { kind: 'tire', x: 300, z: 46.4, y: 5 },
    { kind: 'tire', x: 299.6, z: 46, y: 10 },
    { kind: 'tire', x: 318, z: 52 },
    { kind: 'tire', x: -46, z: -238 },
    { kind: 'bottle', x: 62, z: 54 },
    { kind: 'bottle', x: 70, z: 56 },
    { kind: 'bottle', x: 446, z: -132, lying: true, angle: 1.2 },
    { kind: 'can', x: 80, z: 54 },
    { kind: 'beachBall', x: 30, z: -254 },
    { kind: 'duck', x: 404, z: -128, angle: 2.4 },
    { kind: 'tennisBall', x: 340, z: 20 },
  ],
  spills: [
    { kind: 'water', x: 410, z: -118, radius: 26 },
    { kind: 'oil', x: 134, z: -238, radius: 17 },
    { kind: 'water', x: 314, z: -6, radius: 15 },
  ],
  roads: [
    {
      surface: 'asphalt',
      width: 78,
      closed: true,
      points: Float32Array.of(
        ...[-14, 0, 120, 0, 250, 0, 345, -8, 420, -65, 414, -148, 332, -184, 240, -148],
        ...[162, -166, 116, -238, 40, -268, -45, -258, -96, -198, -100, -110, -80, -38],
      ),
    },
  ],
  gates: [START_GATE],
}

const KITCHEN: Course = {
  name: 'Kitchen',
  summary: 'Someone spilled water, milk and juice between the plates, sponges and bottles.',
  blocks: [
    // Two cutting boards lean on a pile of cookbooks.
    { kind: 'board', x: 142, z: 0, width: 56, depth: 44, height: 6.6, startHeight: 0 },
    { kind: 'book', x: 193, z: 0, width: 46, depth: 40, height: 6.6 },
    {
      kind: 'board',
      x: 244,
      z: 0,
      width: 56,
      depth: 44,
      height: 6.6,
      startHeight: 0,
      angle: Math.PI,
    },

    // Low things to climb over.
    { kind: 'sponge', x: 76, z: -52, width: 17, depth: 11, height: 2.4, angle: 0.5 },
    { kind: 'sponge', x: 104, z: 50, width: 17, depth: 11, height: 2.4, angle: -0.3 },
    { kind: 'sponge', x: 300, z: 36, width: 17, depth: 11, height: 2.4, angle: 1.1 },
    { kind: 'plate', x: 122, z: -66, width: 30, depth: 30, height: 2, form: 'disc' },
    { kind: 'plate', x: 166, z: 70, width: 26, depth: 26, height: 2, form: 'disc' },
    { kind: 'plate', x: 352, z: -20, width: 30, depth: 30, height: 2, form: 'disc' },
    { kind: 'chopstick', x: 62, z: 70, width: 1.1, depth: 26, height: 0.9, angle: 0.3 },
    { kind: 'chopstick', x: 68, z: 72, width: 1.1, depth: 26, height: 0.9, angle: 0.12 },
    { kind: 'chopstick', x: 330, z: 60, width: 1.1, depth: 26, height: 0.9, angle: -0.9 },
    { kind: 'chopstick', x: 338, z: 56, width: 1.1, depth: 26, height: 0.9, angle: -1.1 },
    {
      kind: 'rollingPin',
      x: 392,
      z: 20,
      width: 5.4,
      depth: 46,
      height: 5,
      angle: 0.25,
      form: 'barrel',
    },

    // Tall things to walk around.
    { kind: 'cereal', x: 88, z: -96, width: 30, depth: 9, height: 40, angle: 0.35 },
    { kind: 'cereal', x: 236, z: 82, width: 30, depth: 9, height: 40, angle: -0.5 },
    { kind: 'pot', x: 206, z: -78, width: 36, depth: 36, height: 19, form: 'disc' },
    { kind: 'pot', x: 404, z: -58, width: 30, depth: 30, height: 16, form: 'disc' },
    { kind: 'tin', x: 300, z: 86, width: 16, depth: 16, height: 18, form: 'disc' },
  ],
  props: [
    { kind: 'bottle', x: 46, z: 24, lying: true, angle: -0.35 },
    { kind: 'bottle', x: 110, z: 24 },
    { kind: 'bottle', x: 118, z: 31 },
    { kind: 'bottle', x: 270, z: 58 },
    { kind: 'bottle', x: 426, z: 60 },
    { kind: 'carton', x: 262, z: -62, lying: true, angle: 0.5 },
    { kind: 'carton', x: 150, z: -92 },
    { kind: 'carton', x: 158, z: -98, angle: 0.4 },
    { kind: 'cup', x: 344, z: 34, lying: true, angle: 2.2 },
    { kind: 'cup', x: 56, z: -34 },
    { kind: 'cup', x: 252, z: 40, angle: 0.3 },
    { kind: 'fruit', x: 38, z: -30 },
    { kind: 'fruit', x: 96, z: 30 },
    { kind: 'fruit', x: 128, z: -40 },
    { kind: 'fruit', x: 193, z: 9, y: 6.8 },
    { kind: 'fruit', x: 193, z: -9, y: 6.8 },
    { kind: 'fruit', x: 308, z: -44 },
    { kind: 'fruit', x: 372, z: 52 },
    { kind: 'can', x: 58, z: 40 },
    { kind: 'can', x: 176.6, z: -49 },
    { kind: 'can', x: 183.4, z: -49 },
    { kind: 'can', x: 180, z: -49, y: CAN.height },
    { kind: 'duck', x: 80, z: -6, angle: 0.5 },
    ...cupStack(446, 0, 6),
  ],
  spills: [
    { kind: 'water', x: 76, z: 4, radius: 25 },
    { kind: 'milk', x: 290, z: -74, radius: 20 },
    { kind: 'juice', x: 366, z: 24, radius: 17 },
    { kind: 'water', x: 24, z: 68, radius: 9 },
  ],
  roads: [],
  gates: [],
}

/** Middle of each bowling lane. */
const LANES = Float32Array.of(-112, 0, 112)
const LANE = { start: 60, end: 372, width: 78 } as const

const BOWLING: Course = {
  name: 'Bowling',
  summary: 'Three lanes with ten bottles each. Push a ball, or just run into them.',
  blocks: Array.from(LANES).flatMap((z): Block[] => [
    ...[-1, 1].map((side): Block => {
      return {
        kind: 'rail',
        x: (LANE.start + LANE.end) / 2,
        z: z + side * (LANE.width / 2 + 2),
        width: LANE.end - LANE.start,
        depth: 4,
        height: 7,
      }
    }),
    { kind: 'rail', x: LANE.end + 2, z, width: 4, depth: LANE.width + 8, height: 14 },
  ]),
  props: Array.from(LANES).flatMap((z) => [
    { kind: 'beachBall', x: 96, z },
    { kind: 'tennisBall', x: 84, z: z + 22 },
    { kind: 'fruit', x: 84, z: z - 22 },
    ...bottlePins(296, z),
  ]),
  spills: [],
  roads: Array.from(LANES, (z) => ({
    surface: 'lane',
    width: LANE.width,
    closed: false,
    points: Float32Array.of(LANE.start, z, (LANE.start + LANE.end) / 2, z, LANE.end, z),
  })),
  gates: [],
}

export const COURSES: Readonly<Record<CourseId, Course>> = {
  open: {
    name: 'Open',
    summary: 'Only the floor. Good for trying out the gaits.',
    blocks: [],
    props: [],
    spills: [],
    roads: [],
    gates: [],
  },
  workshop: WORKSHOP,
  steps: STEPS,
  track: TRACK,
  kitchen: KITCHEN,
  bowling: BOWLING,
}
