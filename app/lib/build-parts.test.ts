import { describe, expect, it } from 'vitest'

import { ROBOT_IDS, ROBOTS } from '../sim/robots'
import type { RobotSpec } from '../sim/robots'
import { BUILD_PARTS } from './build-parts'
import type { BuildPart } from './build-parts'

/** The most servos that the Arduino Servo library runs on an Uno. */
const UNO_LIMIT = 12
const DRIVER_OUTPUTS = 16
const GROUP_ORDER = ['Electronics', 'Motion', 'Sensors and lights', 'Power', 'Frame'] as const

function count(parts: readonly BuildPart[], name: RegExp): number {
  return parts.reduce((sum, part) => (name.test(part.name) ? sum + part.count : sum), 0)
}

/** What the hardest working servo holds while the fewest legs carry the robot, in kg·cm. */
function neededTorque({ mass, mounts, leg, legStyle, stanceReach }: RobotSpec): number {
  const reach = legStyle === 'spread' ? stanceReach - leg.coxa : leg.femur
  return (mass / (mounts.length / 2)) * reach
}

describe.each(ROBOT_IDS)('parts for %s', (id) => {
  const spec = ROBOTS[id]
  const parts = BUILD_PARTS[id].flatMap((group) => group.parts)
  const servos = count(parts, /servo$/)

  it('has whole numbers and no part twice', () => {
    expect(new Set(parts.map(({ name }) => name)).size).toBe(parts.length)
    expect(parts.every((part) => Number.isInteger(part.count) && part.count > 0)).toBe(true)
  })

  it('has a servo for every joint that is strong enough', () => {
    const legServo = parts.find(({ torque }) => torque !== undefined)

    if (spec.wheels) {
      expect(servos).toBe(spec.mounts.length)
      return
    }

    expect(legServo?.count).toBe(spec.mounts.length * 3)
    expect(legServo?.torque).toBeGreaterThan(neededTorque(spec) * 1.2)
  })

  it('lists its groups once, in the order of the page', () => {
    const titles = BUILD_PARTS[id].map(({ title }) => title)
    expect(titles).toEqual(GROUP_ORDER.filter((title) => titles.includes(title)))
  })

  it('has enough outputs for all servos', () => {
    const drivers = count(parts, /^PCA9685/)

    if (drivers > 0) {
      expect(drivers * DRIVER_OUTPUTS).toBeGreaterThanOrEqual(servos)
    } else if (count(parts, /Uno R3/) > 0) {
      expect(servos).toBeLessThanOrEqual(UNO_LIMIT)
    } else {
      expect(count(parts, /Mega 2560/)).toBe(1)
    }
  })
})
