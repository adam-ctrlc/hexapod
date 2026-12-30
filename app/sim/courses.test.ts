import { Object3D } from 'three'
import { describe, expect, it } from 'vitest'

import { COURSE_IDS, COURSES } from './courses'
import type { CourseId } from './courses'
import { loadPhysics, placeProp, PropPhysics } from './physics'
import { RobotSim } from './robot-sim'
import type { DriveCommand } from './robot-sim'
import { ROBOT_IDS, ROBOTS } from './robots'
import type { RobotId } from './robots'
import { roadLine } from './roads'
import { isInSpill } from './spills'
import { Squad } from './squad'
import { Terrain } from './terrain'

const FRAME = 1 / 60
const IDLE: DriveCommand = { forward: 0, strafe: 0, turn: 0, boost: false }

function terrainOf(course: CourseId): Terrain {
  const { blocks, spills } = COURSES[course]
  return new Terrain(blocks, spills)
}

describe.each(COURSE_IDS)('the %s course', (id) => {
  const course = COURSES[id]

  it('has loose things that stand still until something hits them', async () => {
    const { robots } = new Squad(id, 'mega')
    const physics = new PropPhysics(await loadPhysics(), course, robots, () => {})
    const before = new Object3D()
    const after = new Object3D()

    for (let frame = 0; frame < 240; frame += 1) {
      robots.forEach((robot) => robot.step(FRAME, IDLE, robots))
      physics.step(FRAME)
    }

    course.props.forEach((prop, index) => {
      placeProp(prop, before.position, before.quaternion)
      physics.place(index, after)
      const moved = `${prop.kind} at ${prop.x}, ${prop.z} moved`
      expect(after.position.distanceTo(before.position), moved).toBeLessThan(0.8)
    })
    physics.dispose()
  })

  it('has puddles that no block stands in the middle of', () => {
    const terrain = terrainOf(id)

    for (const { x, z } of course.spills) {
      expect(terrain.heightAt(x, z)).toBe(0)
      expect(terrain.spillAt(x, z)).not.toBeNull()
    }
  })

  it('has roads with curves that are wider than the road itself', () => {
    for (const road of course.roads) {
      const line = roadLine(road)
      const last = line.length / 2 - 1

      for (let index = 1; index < last; index += 1) {
        const at = index * 2
        const inX = (line[at] ?? 0) - (line[at - 2] ?? 0)
        const inZ = (line[at + 1] ?? 0) - (line[at - 1] ?? 0)
        const outX = (line[at + 2] ?? 0) - (line[at] ?? 0)
        const outZ = (line[at + 3] ?? 0) - (line[at + 1] ?? 0)
        const length = Math.hypot(inX, inZ)
        const bend = Math.abs(
          Math.asin((inX * outZ - inZ * outX) / (length * Math.hypot(outX, outZ))),
        )
        expect(length / Math.max(bend, 1e-6)).toBeGreaterThan(road.width / 2)
      }
    }
  })
})

describe.each(ROBOT_IDS)('%s on a long course', (robot) => {
  it.each([
    ['workshop', 620],
    ['steps', 1000],
  ] as const)('drives straight through %s', (id, end) => {
    const terrain = terrainOf(id)
    const sim = new RobotSim(ROBOTS[robot], terrain)
    let blocked = 0

    for (let frame = 0; frame < 60 * 90 && sim.position.x < end; frame += 1) {
      // Steer back to the middle, as a driver would.
      const turn = Math.max(-1, Math.min(1, sim.position.z * 0.05 - sim.heading * 2))
      sim.step(FRAME, { ...IDLE, forward: 1, turn, boost: true })
      blocked += Number(sim.blocked)
    }

    expect(sim.position.x).toBeGreaterThanOrEqual(end)
    expect(blocked).toBe(0)
  })
})

describe('puddles', () => {
  const pool = { kind: 'water', x: 0, z: 0, radius: 400 } as const
  const wet = new Terrain([], [pool])
  const dry = new Terrain([])

  function coast(robot: RobotId, terrain: Terrain): { sim: RobotSim; distance: number } {
    const sim = new RobotSim(ROBOTS[robot], terrain)

    for (let frame = 0; frame < 300; frame += 1) {
      sim.step(FRAME, { ...IDLE, forward: frame < 60 ? 0 : 1, boost: true })
    }

    const start = sim.position.x

    for (let frame = 0; frame < 400; frame += 1) {
      sim.step(FRAME, IDLE)
    }

    return { sim, distance: sim.position.x - start }
  }

  it.each(ROBOT_IDS)('make %s slide further', (robot) => {
    const onWater = coast(robot, wet)
    expect(onWater.sim.grip).toBeLessThan(0.6)
    expect(onWater.sim.active).toBe(false)
    expect(onWater.distance).toBeGreaterThan(coast(robot, dry).distance * 1.4)
  })

  it('have the same edge for the feet as on the screen', () => {
    expect(isInSpill(pool, 0, 0)).toBe(true)
    expect(isInSpill(pool, 540, 0)).toBe(false)
  })
})
