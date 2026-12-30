import type {
  Collider,
  ColliderDesc,
  EventQueue,
  RigidBody,
  World,
} from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
import type { Object3D } from 'three'

import {
  BARREL,
  BEACH_BALL_RADIUS,
  BOTTLE,
  CAN,
  CARTON,
  CONE,
  CUBE_SIZE,
  CUP,
  DOMINO,
  DUCK,
  FRUIT_RADIUS,
  propCenter,
  TENNIS_BALL_RADIUS,
  TIRE,
} from './courses'
import type { Course, PropKind, PropSpec } from './courses'
import { legToBody } from './kinematics'
import type { RobotSim } from './robot-sim'
import type { Block } from './terrain'

type Rapier = typeof import('@dimforge/rapier3d-compat')

interface Surface {
  /** g/cm³ */
  readonly density: number
  readonly friction: number
  readonly bounce: number
  /** Slows down rolling, so balls come to rest. */
  readonly drag: number
}

const SURFACES: Readonly<Record<PropKind, Surface>> = {
  tennisBall: { density: 0.37, friction: 0.7, bounce: 0.72, drag: 0.7 },
  beachBall: { density: 0.02, friction: 0.5, bounce: 0.6, drag: 0.9 },
  cube: { density: 0.6, friction: 0.55, bounce: 0.15, drag: 0.3 },
  cone: { density: 0.35, friction: 0.7, bounce: 0.2, drag: 0.6 },
  can: { density: 0.3, friction: 0.45, bounce: 0.25, drag: 0.6 },
  domino: { density: 0.9, friction: 0.4, bounce: 0.1, drag: 0.2 },
  bottle: { density: 0.32, friction: 0.45, bounce: 0.22, drag: 0.6 },
  cup: { density: 0.05, friction: 0.6, bounce: 0.2, drag: 0.9 },
  carton: { density: 0.4, friction: 0.6, bounce: 0.08, drag: 0.5 },
  fruit: { density: 0.7, friction: 0.6, bounce: 0.2, drag: 0.8 },
  duck: { density: 0.16, friction: 0.6, bounce: 0.35, drag: 0.8 },
  barrel: { density: 0.4, friction: 0.5, bounce: 0.15, drag: 0.6 },
  tire: { density: 0.45, friction: 0.85, bounce: 0.4, drag: 0.7 },
}

/** Something that has fallen over is dented: it has flat sides, so it does not roll away. */
const LYING_DRAG = 3
const DENTED_CORNERS = 8

/** Corners around something round. */
const ROUND_CORNERS = 20

/** A prop's speed must change by this much in one step to make a sound, in cm/s. */
const QUIET_IMPACT = 24
const LOUD_IMPACT = 190

const MIN_STEP = 1 / 240
const UP = new Vector3(0, 1, 0)
const LYING = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)

/**
 * The corners of a round shape whose radius changes from its bottom to its top. With few corners
 * it gets flat sides that touch the round shape, and one of them faces along x.
 */
function roundCorners(
  bottom: number,
  top: number,
  low: number,
  high: number,
  count = ROUND_CORNERS,
): Float32Array {
  const corners = new Float32Array(count * 6)
  const reach = 1 / Math.cos(Math.PI / count)

  for (let index = 0; index < count; index += 1) {
    const angle = ((index + 0.5) / count) * Math.PI * 2
    const cos = Math.cos(angle) * reach
    const sin = Math.sin(angle) * reach
    corners.set([cos * bottom, low, sin * bottom, cos * top, high, sin * top], index * 6)
  }

  return corners
}

/** The corners of a beam whose top is an arc. */
function arcCorners({ width, depth, height }: Block): Float32Array {
  const corners = new Float32Array(ROUND_CORNERS * 6)

  for (let index = 0; index < ROUND_CORNERS; index += 1) {
    const angle = (index / (ROUND_CORNERS - 1)) * Math.PI
    const x = (Math.cos(angle) * width) / 2
    const y = Math.sin(angle) * height
    corners.set([x, y, -depth / 2, x, y, depth / 2], index * 6)
  }

  return corners
}

function boxCorners({ width, depth, height, startHeight = height }: Block): Float32Array {
  const x = width / 2
  const z = depth / 2

  return Float32Array.of(
    ...[-x, 0, -z, -x, 0, z, x, 0, -z, x, 0, z],
    ...[-x, startHeight, -z, -x, startHeight, z, x, height, -z, x, height, z],
  )
}

function blockCorners(block: Block): Float32Array {
  switch (block.form) {
    case 'disc':
      return roundCorners(block.width / 2, block.width / 2, 0, block.height)
    case 'barrel':
      return arcCorners(block)
    default:
      return boxCorners(block)
  }
}

/** An upper and a lower part. A wheel has no upper one. */
interface LimbBodies {
  readonly femur: RigidBody | null
  readonly tibia: RigidBody
}

/** The moving shapes of one robot. */
interface RobotBodies {
  readonly sim: RobotSim
  readonly body: RigidBody
  readonly legs: readonly LimbBodies[]
}

/** The pose of a prop before anything has touched it. */
export function placeProp(prop: PropSpec, position: Vector3, rotation: Quaternion): void {
  position.set(prop.x, propCenter(prop), prop.z)
  rotation.setFromAxisAngle(UP, prop.angle ?? 0)

  if (prop.lying) {
    rotation.multiply(LYING)
  }
}

export type ImpactListener = (kind: PropKind, strength: number) => void

/** Moves the loose things in a course. The robots push them but never get pushed back. */
export class PropPhysics {
  private readonly world: World
  private readonly events: EventQueue
  private readonly props: RigidBody[] = []
  private readonly kinds: readonly PropKind[]
  private readonly propByCollider = new Map<number, number>()
  private readonly robots: readonly RobotBodies[]
  /** x, y and z speed of every prop before the step. */
  private readonly speeds: Float32Array

  private readonly hip = new Vector3()
  private readonly knee = new Vector3()
  private readonly middle = new Vector3()
  private readonly direction = new Vector3()
  private readonly rotation = new Quaternion()

  constructor(
    private readonly rapier: Rapier,
    course: Course,
    robots: readonly RobotSim[],
    private readonly onImpact: ImpactListener,
  ) {
    this.world = new rapier.World({ x: 0, y: -981, z: 0 })
    this.world.lengthUnit = 100
    this.events = new rapier.EventQueue(true)
    this.kinds = course.props.map(({ kind }) => kind)
    this.speeds = new Float32Array(course.props.length * 3)

    const floor = rapier.ColliderDesc.cuboid(4000, 10, 4000).setTranslation(0, -10, 0)
    this.world.createCollider(floor.setFriction(0.8))
    course.blocks.forEach((block) => this.addBlock(block))
    course.props.forEach((prop, index) => this.addProp(prop, index))
    this.robots = robots.map((sim) => this.addRobot(sim))
  }

  /** True while any prop is still moving. */
  get moving(): boolean {
    return this.props.some((prop) => !prop.isSleeping())
  }

  step(dt: number): void {
    this.robots.forEach((robot) => this.moveRobot(robot))
    this.props.forEach((prop, index) => {
      const { x, y, z } = prop.linvel()
      this.speeds[index * 3] = x
      this.speeds[index * 3 + 1] = y
      this.speeds[index * 3 + 2] = z
    })

    this.world.timestep = Math.max(MIN_STEP, dt)
    this.world.step(this.events)
    this.events.drainCollisionEvents((first, second, started) => {
      if (started) {
        this.reportImpact(first)
        this.reportImpact(second)
      }
    })
  }

  /** Copies the pose of a prop to its model. */
  place(index: number, model: Object3D): void {
    const prop = this.props[index]

    if (prop) {
      model.position.copy(prop.translation())
      model.quaternion.copy(prop.rotation())
    }
  }

  dispose(): void {
    this.events.free()
    this.world.free()
  }

  private reportImpact(collider: number): void {
    const index = this.propByCollider.get(collider)
    const prop = index === undefined ? undefined : this.props[index]
    const kind = index === undefined ? undefined : this.kinds[index]

    if (index === undefined || !prop || !kind) {
      return
    }

    const { x, y, z } = prop.linvel()
    const change = Math.hypot(
      x - (this.speeds[index * 3] ?? 0),
      y - (this.speeds[index * 3 + 1] ?? 0),
      z - (this.speeds[index * 3 + 2] ?? 0),
    )

    if (change > QUIET_IMPACT) {
      this.onImpact(kind, Math.min(1, change / LOUD_IMPACT))
    }
  }

  private addBlock(block: Block): void {
    const { x, z, angle } = block
    const shape = this.rapier.ColliderDesc.convexHull(blockCorners(block))

    if (shape) {
      const rotation = new Quaternion().setFromAxisAngle(UP, angle ?? 0)
      this.world.createCollider(
        shape.setTranslation(x, 0, z).setRotation(rotation).setFriction(0.8),
      )
    }
  }

  private propShape({ kind, lying }: PropSpec): ColliderDesc | null {
    const { ColliderDesc } = this.rapier

    if (lying && (kind === 'bottle' || kind === 'barrel')) {
      const { radius, height } = kind === 'bottle' ? BOTTLE : BARREL
      const half = height / 2
      return ColliderDesc.convexHull(roundCorners(radius, radius, -half, half, DENTED_CORNERS))
    }

    switch (kind) {
      case 'tennisBall':
        return ColliderDesc.ball(TENNIS_BALL_RADIUS)
      case 'beachBall':
        return ColliderDesc.ball(BEACH_BALL_RADIUS)
      case 'cube':
        return ColliderDesc.cuboid(CUBE_SIZE / 2, CUBE_SIZE / 2, CUBE_SIZE / 2)
      case 'cone':
        return ColliderDesc.cone(CONE.height / 2, CONE.radius)
      case 'can':
        return ColliderDesc.cylinder(CAN.height / 2, CAN.radius)
      case 'domino':
        return ColliderDesc.cuboid(DOMINO.thickness / 2, DOMINO.height / 2, DOMINO.width / 2)
      case 'bottle':
        return ColliderDesc.cylinder(BOTTLE.height / 2, BOTTLE.radius)
      case 'cup':
        return ColliderDesc.convexHull(
          roundCorners(CUP.radius, CUP.foot, -CUP.height / 2, CUP.height / 2),
        )
      case 'carton':
        return ColliderDesc.cuboid(CARTON.width / 2, CARTON.height / 2, CARTON.width / 2)
      case 'fruit':
        return ColliderDesc.ball(FRUIT_RADIUS)
      case 'duck':
        return ColliderDesc.cuboid(DUCK.length * 0.4, DUCK.height / 2, DUCK.width * 0.42)
      case 'barrel':
        return ColliderDesc.cylinder(BARREL.height / 2, BARREL.radius)
      case 'tire':
        return ColliderDesc.cylinder(TIRE.width / 2, TIRE.radius)
    }
  }

  private addProp(prop: PropSpec, index: number): void {
    const { kind } = prop
    const { RigidBodyDesc, ColliderDesc, ActiveEvents } = this.rapier
    const { density, friction, bounce, drag } = SURFACES[kind]
    const rotation = new Quaternion()
    placeProp(prop, this.middle, rotation)
    const body = this.world.createRigidBody(
      RigidBodyDesc.dynamic()
        .setTranslation(this.middle.x, this.middle.y, this.middle.z)
        .setRotation(rotation)
        .setLinearDamping(drag * 0.4)
        .setAngularDamping(prop.lying ? LYING_DRAG : drag),
    )
    const main = this.propShape(prop)
    const shapes = main ? [main] : []

    if (kind === 'cone') {
      // The square foot keeps it upright.
      const foot = ColliderDesc.cuboid(CONE.base / 2, 0.4, CONE.base / 2)
      shapes.push(foot.setTranslation(0, 0.4 - CONE.height / 2, 0))
    }

    for (const shape of shapes) {
      shape.setDensity(density).setFriction(friction).setRestitution(bounce)
      const collider: Collider = this.world.createCollider(
        shape.setActiveEvents(ActiveEvents.COLLISION_EVENTS),
        body,
      )
      this.propByCollider.set(collider.handle, index)
    }

    this.props.push(body)
  }

  private addRobot(sim: RobotSim): RobotBodies {
    const { leg, mounts, partScale, body: size, footRadius, wheels } = sim.spec
    const { ColliderDesc, RigidBodyDesc } = this.rapier
    const halfLength = size ? size.length / 2 : Math.max(...mounts.map(({ x }) => Math.abs(x)))
    const halfWidth = size ? size.width / 2 : Math.max(...mounts.map(({ z }) => Math.abs(z)))
    const halfHeight = size ? size.height / 2 : 2.6 * partScale

    const add = (shape: ColliderDesc): RigidBody => {
      const { x, y, z } = sim.position
      const body = this.world.createRigidBody(
        RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z),
      )
      this.world.createCollider(shape.setFriction(0.5), body)
      return body
    }

    const robot: RobotBodies = {
      sim,
      body: add(ColliderDesc.cuboid(halfLength, halfHeight, halfWidth)),
      legs: mounts.map(() =>
        wheels
          ? { femur: null, tibia: add(ColliderDesc.ball(footRadius)) }
          : {
              femur: add(ColliderDesc.capsule(leg.femur / 2, 1.6 * partScale)),
              tibia: add(ColliderDesc.capsule(leg.tibia / 2 - 0.4 * partScale, 1.1 * partScale)),
            },
      ),
    }

    // Place everything at once, so the first step does not sweep the legs across the floor.
    this.moveRobot(robot, true)

    return robot
  }

  private moveRobot({ sim, body, legs }: RobotBodies, immediately = false): void {
    this.setPose(body, sim.position, sim.quaternion, immediately)

    sim.legs.forEach(({ mount, angles, foot }, index) => {
      const bodies = legs[index]

      if (!bodies) {
        return
      }

      if (!bodies.femur) {
        this.setPose(bodies.tibia, foot, sim.quaternion, immediately)
        return
      }

      const { leg, legStyle } = sim.spec
      const reach = leg.coxa + leg.femur * Math.cos(angles.femur)
      const cos = Math.cos(angles.coxa)
      const sin = Math.sin(angles.coxa)

      this.hip.set(leg.coxa * cos, 0, -leg.coxa * sin)
      this.knee.set(reach * cos, leg.femur * Math.sin(angles.femur), -reach * sin)
      legToBody(legStyle, mount, this.hip, this.hip)
      legToBody(legStyle, mount, this.knee, this.knee)
      this.hip.applyQuaternion(sim.quaternion).add(sim.position)
      this.knee.applyQuaternion(sim.quaternion).add(sim.position)

      this.span(bodies.femur, this.hip, this.knee, immediately)
      this.span(bodies.tibia, this.knee, foot, immediately)
    })
  }

  /** Lays a capsule along the line between two joints. */
  private span(body: RigidBody, from: Vector3, to: Vector3, immediately: boolean): void {
    this.middle.addVectors(from, to).multiplyScalar(0.5)
    this.rotation.setFromUnitVectors(UP, this.direction.subVectors(to, from).normalize())
    this.setPose(body, this.middle, this.rotation, immediately)
  }

  private setPose(body: RigidBody, at: Vector3, rotation: Quaternion, immediately: boolean): void {
    if (immediately) {
      body.setTranslation(at, false)
      body.setRotation(rotation, false)
    } else {
      body.setNextKinematicTranslation(at)
      body.setNextKinematicRotation(rotation)
    }
  }
}

/** Loads the physics engine, which is large, only when a course has something to push. */
export async function loadPhysics(): Promise<Rapier> {
  const rapier = await import('@dimforge/rapier3d-compat')
  await rapier.init()

  return rapier
}
