import type { LegId } from './robots'
import type { RobotSim } from './robot-sim'

export type JointName = 'Coxa' | 'Femur' | 'Tibia' | 'Hip' | 'Thigh' | 'Knee' | 'Steering'

const SPREAD_JOINTS = ['Coxa', 'Femur', 'Tibia'] as const
const HANGING_JOINTS = ['Hip', 'Thigh', 'Knee'] as const

export interface ServoReading {
  readonly leg: LegId
  readonly legName: string
  readonly joint: JointName
  /** Degrees from the servo's middle position. */
  readonly angle: number
  /** Control pulse in microseconds for a 180 degree servo with a 500 to 2500 range. */
  readonly pulse: number
}

const DEGREES_PER_RADIAN = 180 / Math.PI
const PULSE_CENTER = 1500
const PULSE_PER_DEGREE = 2000 / 180
const PULSE_MIN = 500
const PULSE_MAX = 2500

/** The tibia servo is mounted so that its middle position is a right angle at the knee. */
const TIBIA_CENTER = -90

export function pulseWidth(angle: number): number {
  const pulse = Math.round(PULSE_CENTER + angle * PULSE_PER_DEGREE)
  return Math.min(PULSE_MAX, Math.max(PULSE_MIN, pulse))
}

/** Reads all servos, leg by leg from the body out. A wheel only has one, for its steering. */
export function readServos({ legs, spec }: RobotSim): ServoReading[] {
  const [first, second, third] = spec.legStyle === 'hanging' ? HANGING_JOINTS : SPREAD_JOINTS

  return legs.flatMap(({ mount, angles, steer }) => {
    const read = (joint: JointName, radians: number, center: number): ServoReading => {
      const angle = Math.round((radians * DEGREES_PER_RADIAN - center) * 10) / 10

      return { leg: mount.id, legName: mount.name, joint, angle, pulse: pulseWidth(angle) }
    }

    if (spec.wheels) {
      return [read('Steering', steer, 0)]
    }

    return [
      read(first, angles.coxa, 0),
      read(second, angles.femur, 0),
      read(third, angles.tibia, TIBIA_CENTER),
    ]
  })
}
