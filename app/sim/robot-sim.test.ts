import { describe, expect, it } from 'vitest'

import { COURSE_IDS, COURSES } from './courses'
import { GAIT_IDS, gaitOf, topSpeed } from './gaits'
import { RobotSim } from './robot-sim'
import type { DriveCommand } from './robot-sim'
import { bodyToLeg, footPosition, legToBody, solveLeg } from './kinematics'
import { ROBOT_IDS, ROBOTS } from './robots'
import type { RobotId } from './robots'
import { pulseWidth, readServos } from './servos'
import { Squad } from './squad'
import { Terrain } from './terrain'

const FRAME = 1 / 60
const IDLE: DriveCommand = { forward: 0, strafe: 0, turn: 0, boost: false }
const OPEN = new Terrain([])

function drive(sim: RobotSim, seconds: number, command: Partial<DriveCommand> = {}): void {
  const frames = Math.round(seconds / FRAME)

  for (let frame = 0; frame < frames; frame += 1) {
    sim.step(FRAME, { ...IDLE, ...command })
  }
}

function standingRobot(id: RobotId = 'mega', terrain: Terrain = OPEN): RobotSim {
  const sim = new RobotSim(ROBOTS[id], terrain)
  drive(sim, 3)
  return sim
}

/** How far a robot still moves after the driver lets go. */
function stoppingDistance(robot: RobotId): number {
  const sim = standingRobot(robot)
  drive(sim, 3, { forward: 1 })
  const start = sim.position.x
  drive(sim, 4)

  return sim.position.x - start
}

/** Seconds until a robot reaches 90% of its top speed. */
function secondsToSpeed(robot: RobotId): number {
  const sim = standingRobot(robot)
  const goal = topSpeed(gaitOf('tripod', ROBOTS[robot]), ROBOTS[robot]) * 0.9
  let frames = 0

  while (sim.speed < goal && frames < 600) {
    sim.step(FRAME, { ...IDLE, forward: 1, boost: true })
    frames += 1
  }

  return frames * FRAME
}

describe('kinematics', () => {
  it('puts the foot where it was asked to go', () => {
    const size = ROBOTS.mega.leg

    for (let x = 9; x <= 19; x += 2) {
      for (let y = -10; y <= -4; y += 2) {
        for (let z = -6; z <= 6; z += 3) {
          const angles = solveLeg(size, { x, y, z }, { coxa: 0, femur: 0, tibia: 0 })
          const foot = footPosition(size, angles, { x: 0, y: 0, z: 0 })

          expect(foot.x).toBeCloseTo(x, 6)
          expect(foot.y).toBeCloseTo(y, 6)
          expect(foot.z).toBeCloseTo(z, 6)
        }
      }
    }
  })

  it('returns finite angles for a point out of reach', () => {
    const target = { x: 90, y: -40, z: 0 }
    const angles = solveLeg(ROBOTS.mega.leg, target, { coxa: 0, femur: 0, tibia: 0 })

    expect(Object.values(angles).every(Number.isFinite)).toBe(true)
  })
})

describe('driving', () => {
  it('walks forward, back and right', () => {
    const forward = standingRobot()
    drive(forward, 2, { forward: 1 })
    expect(forward.position.x).toBeGreaterThan(20)
    expect(Math.abs(forward.position.z)).toBeLessThan(0.01)

    const back = standingRobot()
    drive(back, 2, { forward: -1 })
    expect(back.position.x).toBeLessThan(-20)

    const right = standingRobot()
    drive(right, 2, { strafe: 1 })
    expect(right.position.z).toBeGreaterThan(20)
  })

  it('turns left on a positive command and keeps its place', () => {
    const sim = standingRobot()
    drive(sim, 2, { turn: 1 })

    expect(sim.heading).toBeGreaterThan(1)
    expect(Math.hypot(sim.position.x, sim.position.z)).toBeLessThan(0.01)
  })

  it('stands up before it walks when it is sitting', () => {
    const sim = standingRobot()
    sim.sitting = true
    drive(sim, 3)
    expect(sim.position.y).toBeLessThan(3)

    drive(sim, 2, { forward: 1 })
    expect(sim.sitting).toBe(false)
    expect(sim.position.y).toBeGreaterThan(7)
    expect(sim.position.x).toBeGreaterThan(10)
  })
})

const WALKERS = ROBOT_IDS.filter((id) => !ROBOTS[id].wheels)
const COMBINATIONS = WALKERS.flatMap((robot) => GAIT_IDS.map((gait) => ({ robot, gait })))

describe.each(COMBINATIONS)('$robot in the $gait gait', ({ robot, gait }) => {
  it('never slides a foot that is on the floor and keeps enough feet down', () => {
    const sim = standingRobot(robot)
    sim.settings.gait = gait
    const maxFeetUp = Math.ceil((1 - gaitOf(gait, ROBOTS[robot]).duty) * sim.legs.length)
    let slides = 0
    let mostFeetUp = 0

    for (let frame = 0; frame < 600; frame += 1) {
      const before = sim.legs.map((leg) => ({ swing: leg.swing, foot: leg.foot.clone() }))
      sim.step(FRAME, { forward: 1, strafe: 0.4, turn: 0.5, boost: true })

      sim.legs.forEach((leg, index) => {
        const previous = before[index]

        if (previous && previous.swing < 0 && leg.swing < 0 && !leg.foot.equals(previous.foot)) {
          slides += 1
        }
      })

      mostFeetUp = Math.max(mostFeetUp, sim.legs.filter((leg) => leg.swing >= 0).length)
    }

    expect(slides).toBe(0)
    expect(mostFeetUp).toBeLessThanOrEqual(maxFeetUp)
  })

  it('keeps every foot within reach at top speed', () => {
    const sim = standingRobot(robot)
    sim.settings.gait = gait
    let widestSwing = 0
    let straightestKnee = -Math.PI

    for (let frame = 0; frame < 600; frame += 1) {
      sim.step(FRAME, { forward: 1, strafe: 0, turn: 1, boost: true })

      for (const { angles } of sim.legs) {
        widestSwing = Math.max(widestSwing, Math.abs(angles.coxa))
        straightestKnee = Math.max(straightestKnee, angles.tibia)
      }
    }

    expect(widestSwing).toBeLessThan(0.95)
    expect(straightestKnee).toBeLessThan(-0.35)
  })

  it('reaches its top speed, then stops with its feet back in place', () => {
    const sim = standingRobot(robot)
    sim.settings.gait = gait
    drive(sim, 3, { forward: 1, boost: true })
    expect(sim.speed).toBeCloseTo(topSpeed(gaitOf(gait, ROBOTS[robot]), ROBOTS[robot]), 1)

    drive(sim, 6)
    expect(sim.active).toBe(false)
    expect(sim.legs.every((leg) => leg.swing < 0)).toBe(true)
  })
})

describe.each(ROBOT_IDS)('%s on obstacles', (robot) => {
  it('climbs the workshop ramp and stands on the platform', () => {
    const sim = standingRobot(robot, new Terrain(COURSES.workshop.blocks))
    const flatHeight = sim.position.y

    // Heavy robots roll on for a while, so let go in time to stop in the middle.
    const stopAt = 127 - stoppingDistance(robot)

    while (sim.position.x < stopAt) {
      sim.step(FRAME, { ...IDLE, forward: 1 })
      expect(sim.blocked).toBe(false)
    }

    drive(sim, 4)
    expect(sim.active).toBe(false)
    expect(sim.position.y - flatHeight).toBeCloseTo(7, 1)

    for (const { foot } of sim.legs) {
      expect(foot.y).toBeCloseTo(7 + ROBOTS[robot].footRadius, 5)
    }
  })

  it('climbs the stairs without a foot going under a step', () => {
    const terrain = new Terrain(COURSES.steps.blocks)
    const sim = standingRobot(robot, terrain)
    const { footRadius } = ROBOTS[robot]
    let deepest = 0

    for (let frame = 0; frame < 60 * 60 && sim.position.x < 172; frame += 1) {
      sim.step(FRAME, { ...IDLE, forward: 1 })

      for (const { foot } of sim.legs) {
        deepest = Math.max(deepest, terrain.heightAt(foot.x, foot.z) + footRadius - foot.y)
      }
    }

    expect(sim.position.x).toBeGreaterThanOrEqual(172)
    expect(deepest).toBeLessThan(0.01)
  })

  it('stops in front of a crate', () => {
    const crate = { kind: 'crate', x: 70, z: 0, width: 30, depth: 60, height: 25 } as const
    const sim = standingRobot(robot, new Terrain([crate]))
    drive(sim, 8, { forward: 1, boost: true })

    expect(sim.blocked).toBe(true)
    expect(sim.position.x).toBeCloseTo(55 - ROBOTS[robot].bodyRadius, 1)
    expect(sim.speed).toBeLessThan(6)
  })
})

describe('squad', () => {
  const distance = (a: RobotSim, b: RobotSim): number =>
    Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z)

  /** Two robots in a row. The first one drives into the second. */
  function ram(driver: RobotId, target: RobotId): { driver: RobotSim; target: RobotSim } {
    const room = ROBOTS[driver].bodyRadius + ROBOTS[target].bodyRadius
    const first = new RobotSim(ROBOTS[driver], OPEN)
    const second = new RobotSim(ROBOTS[target], OPEN, { x: room + 12, z: 0, heading: 0.4 })
    const both = [first, second]

    for (let frame = 0; frame < 300; frame += 1) {
      first.step(FRAME, { ...IDLE, forward: 1, boost: true }, both)
      second.step(FRAME, IDLE, both)
      expect(distance(first, second)).toBeGreaterThanOrEqual(room - 1)
    }

    return { driver: first, target: second }
  }

  it('lets a heavy robot push a light one away', () => {
    const { driver, target } = ram('titan', 'pico')
    expect(driver.pushing || driver.speed > 15).toBe(true)
    expect(target.position.x).toBeGreaterThan(80)
  })

  it('stops a light robot at a heavy one', () => {
    const { driver, target } = ram('pico', 'titan')
    expect(driver.blocked).toBe(true)
    expect(target.position.x).toBeCloseTo(50.5, 6)
  })

  it.each(COURSE_IDS)('starts every robot in a free place on the %s course', (course) => {
    const { robots, terrain } = new Squad(course, 'mega')

    for (const robot of robots) {
      const place = { x: robot.position.x, z: robot.position.z }
      expect(terrain.pushOut(place, robot.spec.bodyRadius, 0, robot.spec.climb)).toBe(false)
      expect(terrain.heightAt(place.x, place.z)).toBe(0)

      for (const other of robots) {
        const room = robot.spec.bodyRadius + other.spec.bodyRadius
        expect(other === robot || distance(robot, other) >= room).toBe(true)
      }
    }
  })
})

describe('weight', () => {
  it('makes heavy robots start and stop more slowly', () => {
    expect(secondsToSpeed('pico')).toBeLessThan(0.35)
    expect(secondsToSpeed('mega')).toBeGreaterThan(secondsToSpeed('pico') * 1.7)
    expect(secondsToSpeed('titan')).toBeGreaterThan(secondsToSpeed('mega') * 1.4)
    expect(stoppingDistance('titan')).toBeGreaterThan(stoppingDistance('pico') * 2)
  })

  it('climbs slower than it walks on the floor', () => {
    const flat = standingRobot('titan')
    const slope = standingRobot('titan', new Terrain(COURSES.workshop.blocks))
    drive(flat, 5, { forward: 1 })
    drive(slope, 5, { forward: 1 })
    expect(slope.position.x).toBeLessThan(flat.position.x * 0.95)
  })

  it('shakes the body with every step and reports where a foot lands', () => {
    const sim = standingRobot('titan')
    const heights: number[] = []
    let hits = 0
    sim.onHit = () => {
      hits += 1
    }

    for (let frame = 0; frame < 240; frame += 1) {
      sim.step(FRAME, { ...IDLE, forward: 1 })
      heights.push(sim.position.y)
    }

    expect(hits).toBeGreaterThan(9)
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.8)
  })
})

describe('servos', () => {
  it.each(ROBOT_IDS)('reads all servos of %s inside the pulse range', (robot) => {
    const readings = readServos(standingRobot(robot))
    const perLeg = ROBOTS[robot].wheels ? 1 : 3

    expect(readings).toHaveLength(ROBOTS[robot].mounts.length * perLeg)
    expect(readings.every(({ pulse }) => pulse > 500 && pulse < 2500)).toBe(true)
  })

  it('maps angles to pulses', () => {
    expect(pulseWidth(0)).toBe(1500)
    expect(pulseWidth(90)).toBe(2500)
    expect(pulseWidth(-200)).toBe(500)
  })
})

describe('other bodies', () => {
  it('converts between the body and a leg and back', () => {
    const point = { x: 3, y: -4, z: 5 }

    for (const id of ROBOT_IDS) {
      const { legStyle, mounts } = ROBOTS[id]

      for (const mount of mounts) {
        const local = bodyToLeg(legStyle, mount, point, { x: 0, y: 0, z: 0 })
        const back = legToBody(legStyle, mount, local, local)
        expect(back.x).toBeCloseTo(point.x, 9)
        expect(back.y).toBeCloseTo(point.y, 9)
        expect(back.z).toBeCloseTo(point.z, 9)
      }
    }
  })

  it('sits the dog down with its nose up and its feet in place', () => {
    const sim = standingRobot('rex')
    const feet = sim.legs.map((leg) => leg.foot.clone())
    sim.sitting = true
    drive(sim, 3)

    const forward = sim.position.clone().set(1, 0, 0).applyQuaternion(sim.quaternion)
    expect(forward.y).toBeCloseTo(Math.sin(ROBOTS.rex.sitPitch), 2)
    expect(sim.active).toBe(false)
    sim.legs.forEach((leg, index) => expect(leg.foot).toEqual(feet[index]))
  })

  it('rolls the wheels as far as the buggy drives', () => {
    const sim = standingRobot('buggy')
    drive(sim, 2, { forward: 1 })

    for (const { roll, steer } of sim.legs) {
      expect(roll * ROBOTS.buggy.footRadius).toBeCloseTo(sim.distance, 3)
      expect(steer).toBeCloseTo(0, 6)
    }
  })
})
