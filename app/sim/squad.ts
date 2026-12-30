import { COURSES } from './courses'
import type { CourseId } from './courses'
import { RobotSim } from './robot-sim'
import type { DriveCommand, StartPose } from './robot-sim'
import { ROBOT_IDS, ROBOTS } from './robots'
import type { RobotId } from './robots'
import { Terrain } from './terrain'

const STARTS: Readonly<Record<RobotId, StartPose>> = {
  mega: { x: 0, z: 0, heading: 0 },
  orbit: { x: -6, z: -58, heading: 0.25 },
  scout: { x: 26, z: -92, heading: 0.1 },
  rex: { x: -4, z: 46, heading: -0.35 },
  strider: { x: -14, z: -112, heading: 0.3 },
  buggy: { x: 6, z: 118, heading: 0.2 },
  titan: { x: -10, z: -162, heading: 0.15 },
  pinch: { x: -4, z: 162, heading: 0.1 },
  pico: { x: 2, z: 200, heading: 0.1 },
}

const REST: Readonly<DriveCommand> = { forward: 0, strafe: 0, turn: 0, boost: false }

function createTerrain(course: CourseId): Terrain {
  const { blocks, spills } = COURSES[course]
  return new Terrain(blocks, spills)
}

/** All robots in one world. The driver controls one, and the others stand where they were left. */
export class Squad {
  readonly robots: readonly RobotSim[]

  private course: CourseId
  private ground: Terrain
  private driven: RobotSim

  constructor(course: CourseId, robot: RobotId) {
    this.course = course
    this.ground = createTerrain(course)
    this.robots = ROBOT_IDS.map((id) => new RobotSim(ROBOTS[id], this.ground, STARTS[id]))
    this.driven = this.find(robot)
  }

  /** The robot that the driver controls. */
  get current(): RobotSim {
    return this.driven
  }

  get terrain(): Terrain {
    return this.ground
  }

  get active(): boolean {
    return this.robots.some((robot) => robot.active)
  }

  select(id: RobotId): void {
    this.driven = this.find(id)
  }

  /** Starts over, on another course if one is given. */
  reset(course: CourseId = this.course): void {
    if (course !== this.course) {
      this.course = course
      this.ground = createTerrain(course)
    }

    for (const robot of this.robots) {
      robot.reset(this.ground)
    }
  }

  step(dt: number, command: Readonly<DriveCommand>): void {
    for (const robot of this.robots) {
      if (robot === this.driven) {
        robot.step(dt, command, this.robots)
      } else if (robot.active) {
        robot.step(dt, REST, this.robots)
      }
    }
  }

  private find(id: RobotId): RobotSim {
    const robot = this.robots.find((candidate) => candidate.spec.id === id)

    if (!robot) {
      throw new RangeError(`There is no robot called ${id}`)
    }

    return robot
  }
}
