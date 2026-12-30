import type { LegId, RobotSpec } from './robots'

export const GAIT_IDS = ['tripod', 'ripple', 'wave'] as const

export type GaitId = (typeof GAIT_IDS)[number]

export interface Gait {
  readonly name: string
  readonly summary: string
  /** Share of the cycle that each foot spends on the floor. */
  readonly duty: number
  /** Shortest time for one full cycle of a robot with a tempo of 1, in seconds. */
  readonly minPeriod: number
  /** Where each leg is in the cycle, from 0 to 1. A leg lifts when it passes `duty`. */
  readonly offsets: Readonly<Record<LegId, number>>
}

type GaitSet = Readonly<Record<GaitId, Gait>>

/** Legs that a robot does not have. */
const NO_LEGS: Readonly<Record<LegId, number>> = { L1: 0, L2: 0, L3: 0, R1: 0, R2: 0, R3: 0 }

const SIX_LEGS: GaitSet = {
  tripod: {
    name: 'Tripod',
    summary: 'Three feet up at a time. The fastest gait.',
    duty: 1 / 2,
    minPeriod: 0.56,
    offsets: { L1: 0, L2: 1 / 2, L3: 0, R1: 1 / 2, R2: 0, R3: 1 / 2 },
  },
  ripple: {
    name: 'Ripple',
    summary: 'Two feet up at a time. Smooth at medium speed.',
    duty: 2 / 3,
    minPeriod: 0.9,
    offsets: { L1: 0, L2: 1 / 3, L3: 2 / 3, R1: 1 / 2, R2: 5 / 6, R3: 1 / 6 },
  },
  wave: {
    name: 'Wave',
    summary: 'One foot up at a time. Slow, with the most grip.',
    duty: 5 / 6,
    minPeriod: 1.5,
    offsets: { L1: 3 / 6, L2: 4 / 6, L3: 5 / 6, R1: 0, R2: 1 / 6, R3: 2 / 6 },
  },
}

const FOUR_LEGS: GaitSet = {
  tripod: {
    name: 'Trot',
    summary: 'Opposite corners step together. The fastest gait.',
    duty: 0.54,
    minPeriod: 0.56,
    offsets: { ...NO_LEGS, L1: 0, R2: 0, R1: 1 / 2, L2: 1 / 2 },
  },
  ripple: {
    name: 'Amble',
    summary: 'Feet follow each other closely. Smooth at medium speed.',
    duty: 0.66,
    minPeriod: 0.85,
    offsets: { ...NO_LEGS, L2: 0, L1: 1 / 4, R2: 1 / 2, R1: 3 / 4 },
  },
  wave: {
    name: 'Walk',
    summary: 'One foot up at a time. Slow and steady.',
    duty: 0.78,
    minPeriod: 1.3,
    offsets: { ...NO_LEGS, L2: 0, L1: 1 / 4, R2: 1 / 2, R1: 3 / 4 },
  },
}

const TWO_LEGS: GaitSet = {
  tripod: {
    name: 'Run',
    summary: 'Both feet hardly touch the floor. The fastest gait.',
    duty: 0.53,
    minPeriod: 0.6,
    offsets: { ...NO_LEGS, L1: 0, R1: 1 / 2 },
  },
  ripple: {
    name: 'Walk',
    summary: 'One foot swings while the other stands.',
    duty: 0.62,
    minPeriod: 0.85,
    offsets: { ...NO_LEGS, L1: 0, R1: 1 / 2 },
  },
  wave: {
    name: 'Stroll',
    summary: 'Both feet stay on the floor for a while between steps.',
    duty: 0.72,
    minPeriod: 1.25,
    offsets: { ...NO_LEGS, L1: 0, R1: 1 / 2 },
  },
}

/** The gaits depend on the number of legs, so every robot has its own version of each. */
export function gaitOf(id: GaitId, robot: RobotSpec): Gait {
  const count = robot.mounts.length
  const gaits = count === 2 ? TWO_LEGS : count === 4 ? FOUR_LEGS : SIX_LEGS

  return gaits[id]
}

/** Top speed in cm/s. For legs, that is one full stride for every stance phase. */
export function topSpeed(gait: Gait, robot: RobotSpec): number {
  if (robot.wheels) {
    return robot.wheels.topSpeed
  }

  return robot.stride / (gait.duty * gait.minPeriod * robot.tempo)
}
