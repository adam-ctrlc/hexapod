import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three'

import { gaitOf, topSpeed } from './gaits'
import type { GaitId } from './gaits'
import { bodyToLeg, solveLeg } from './kinematics'
import type { JointAngles } from './kinematics'
import { heaviness, inRange, neutralFoot } from './robots'
import type { LegMount, RobotSpec } from './robots'
import { SPILL_GRIP } from './spills'
import type { SpillKind } from './spills'
import { Spring } from './spring'
import type { Terrain } from './terrain'

/** What the driver asks for. Each axis runs from -1 to 1. */
export interface DriveCommand {
  /** Positive walks forward. */
  forward: number
  /** Positive steps to the right. */
  strafe: number
  /** Positive turns left. */
  turn: number
  /** Ignores the speed limit and uses the gait's top speed. */
  boost: boolean
}

export interface DriveSettings {
  gait: GaitId
  /** Share of the gait's top speed, from 0 to 1. */
  speed: number
  /** Body height as a share of the robot's range, from 0 to 1. */
  stance: number
  /** How high the feet rise in a step, as a share of the robot's range. */
  lift: number
}

/** Where a robot stands when the world is reset. */
export interface StartPose {
  readonly x: number
  readonly z: number
  readonly heading: number
}

export interface Leg {
  readonly mount: LegMount
  readonly angles: JointAngles
  /** Foot center in the world. It stays fixed while the foot is on the floor. */
  readonly foot: Vector3
  /** Where the current step left the floor. */
  readonly liftOff: Vector3
  /** Neutral foot position in the body frame. */
  readonly neutralX: number
  readonly neutralZ: number
  /** Progress of the current step from 0 to 1, or -1 when the foot is on the floor. */
  swing: number
  /** Height of the ground under the foot, or where it is about to land. */
  support: number
  /** How far the current step rises above the line from its start to its end. */
  arc: number
  phase: number
  /** For a wheel: its steering angle and how far it has rolled, in radians. */
  steer: number
  roll: number
  /** The foot in the body frame. */
  readonly footInBody: Vector3
  /** Share of the robot's weight on this leg, from 0 to 1. */
  load: number
  /** What the foot stands in, if anything. */
  spill: SpillKind | null
}

/** Combined moves may stretch the step this far past the robot's stride. */
const STRIDE_STRETCH = 1.35

/** Slow walking uses a longer cycle, up to this many times the shortest one. */
const MAX_PERIOD_SCALE = 2

/** The body must rise this far above its sitting height before the legs may step. */
const MIN_WALK_RISE = 0.9

/** A foot that would land on something too tall moves back toward the hip in steps this big. */
const RETREAT_STEP = 0.14
const RETREAT_TRIES = 5

/** The body follows this share of the slope under its feet. */
const SLOPE_SHARE = 0.9

/** Spring frequencies of a robot of 2 kg, in radians per second. Heavier ones are slower. */
const DRIVE_FREQUENCY = 8
const BODY_FREQUENCY = 13
const HEIGHT_FREQUENCY = 8.5

/** Speed settles without a swing, and the body rocks a few times before it is still. */
const DRIVE_DAMPING = 0.98
const BODY_DAMPING = 0.4
const HEIGHT_DAMPING = 0.78

/** Lean in radians for every cm/s² of acceleration. */
const LEAN_SHARE = 0.0007
const MAX_LEAN = 0.09

/** The body dips toward the side that has fewer feet on the floor, in radians per cm. */
const TILT_SHARE = 0.004

/** How far the body sinks when its legs carry more, and how hard a landing foot shakes it. */
const SAG_DEPTH = 0.4
const LANDING_KICK = 9

/** A robot that sits down lets go and drops, as if it aimed for this far below the floor. */
const SIT_DROP = 0.55

/** Share of the speed that is left after the belly hits the floor. */
const BELLY_BOUNCE = 0.22
/** Slower hits than this do not count, in cm/s. */
const SOFT_HIT = 7

/** Uphill costs this share of the top speed for every radian. */
const SLOPE_DRAG = 2.2

/** A robot with less than this share of the common mass can't move the other one. */
const MIN_PUSH_SHARE = 0.2

/** A foot in a puddle slides along with this share of the body's speed, times the lost grip. */
const FOOT_SLIDE = 0.32

/** How far the body tips when it runs into a wall, in radians per second for each cm/s. */
const WALL_KICK = 0.03

const POSTURE_RESPONSE = 5
const GROUND_RESPONSE = 6
const LANDING_RESPONSE = 22
const STEER_RESPONSE = 10

/** Points checked in front of a wheel's center, and as many behind it. */
const WHEEL_SAMPLES = 4
const LOAD_RESPONSE = 14
const REST_SPEED = 0.15
const REST_DISTANCE = 0.35

/** Something heavy touched the ground or a wall. `strength` goes from 0 to 1. */
export type HitListener = (x: number, y: number, z: number, strength: number) => void

function positiveFraction(value: number): number {
  return value - Math.floor(value)
}

function createLeg(spec: RobotSpec, mount: LegMount): Leg {
  const { x, z } = neutralFoot(spec, mount)

  return {
    mount,
    angles: { coxa: 0, femur: 0, tibia: 0 },
    foot: new Vector3(),
    liftOff: new Vector3(),
    neutralX: x,
    neutralZ: z,
    swing: -1,
    support: 0,
    arc: 0,
    steer: 0,
    roll: 0,
    footInBody: new Vector3(),
    phase: 0,
    load: 0,
    spill: null,
  }
}

/**
 * Moves a robot on two, four or six legs, or on wheels. Feet on the floor never move in the world: the body moves over
 * them, and inverse kinematics finds the joint angles that make up the difference.
 */
export class RobotSim {
  readonly legs: readonly Leg[]
  readonly settings: DriveSettings = { gait: 'tripod', speed: 0.6, stance: 0.55, lift: 0.43 }

  readonly position = new Vector3()
  readonly quaternion = new Quaternion()

  /** Radians, counterclockwise from above. It keeps counting past a full turn. */
  heading = 0
  sitting = false
  /** True while something in the way stops the robot. */
  blocked = false
  /** True while it moves another robot out of the way. */
  pushing = false
  /** How well the feet hold on to the floor. 1 is dry, and puddles bring it down. */
  grip = 1
  onHit: HitListener | null = null
  /** Distance walked since the last reset, in cm. */
  distance = 0
  /** True while anything is still moving. */
  active = true

  /** The value of these three is a speed, so their own speed is an acceleration. */
  private readonly forward: Spring
  private readonly strafe: Spring
  private readonly turn: Spring
  private readonly leanPitch: Spring
  private readonly leanRoll: Spring
  private readonly height: Spring
  /** How far the legs give way under the body, in cm. */
  private readonly sag: Spring
  private readonly heaviness: number
  /** Momentum of one landing foot. */
  private readonly landingKick: number
  /** Middle of the feet that carry the robot, in the body frame. */
  private supportX = 0
  private supportZ = 0
  private sitLean = 0
  private slopePitch = 0
  private slopeRoll = 0
  private ground = 0
  private phase = 0
  private settled = false

  /** Average distance from the body center to a neutral foot. Turns foot speed into turn rate. */
  private readonly turnRadius: number
  /** Sums of the squared neutral positions, used to fit a slope through the feet. */
  private readonly spreadX: number
  private readonly spreadZ: number

  private readonly euler = new Euler(0, 0, 0, 'YZX')
  private readonly worldToBody = new Matrix4()
  private readonly unitScale = new Vector3(1, 1, 1)
  private readonly point = new Vector3()
  private readonly landing = new Vector3()

  constructor(
    readonly spec: RobotSpec,
    private terrain: Terrain,
    private readonly start: StartPose = { x: 0, z: 0, heading: 0 },
  ) {
    this.legs = spec.mounts.map((mount) => createLeg(spec, mount))
    this.heaviness = heaviness(spec)
    this.landingKick = (LANDING_KICK * spec.partScale * this.heaviness) / this.legs.length

    const drive = DRIVE_FREQUENCY / this.heaviness
    const rock = BODY_FREQUENCY / Math.sqrt(this.heaviness)
    this.forward = new Spring(drive, DRIVE_DAMPING)
    this.strafe = new Spring(drive, DRIVE_DAMPING)
    this.turn = new Spring(drive, DRIVE_DAMPING)
    this.leanPitch = new Spring(rock, BODY_DAMPING)
    this.leanRoll = new Spring(rock, BODY_DAMPING)
    this.sag = new Spring(rock, BODY_DAMPING)
    this.height = new Spring(HEIGHT_FREQUENCY / Math.sqrt(this.heaviness), HEIGHT_DAMPING)

    let radius = 0
    let spreadX = 0
    let spreadZ = 0

    for (const { neutralX, neutralZ } of this.legs) {
      radius += Math.hypot(neutralX, neutralZ)
      spreadX += neutralX * neutralX
      spreadZ += neutralZ * neutralZ
    }

    this.turnRadius = radius / this.legs.length
    this.spreadX = spreadX
    this.spreadZ = spreadZ
    this.reset()
  }

  /** Speed over the floor in cm/s. */
  get speed(): number {
    return Math.hypot(this.forward.value, this.strafe.value)
  }

  /** Turn rate in radians per second. Positive turns left. */
  get turnRate(): number {
    return this.turn.value
  }

  /** Height of the ground that the robot stands on. */
  get groundHeight(): number {
    return this.ground
  }

  get forwardSpeed(): number {
    return this.forward.value
  }

  get strafeSpeed(): number {
    return this.strafe.value
  }

  /** Puts the robot back at its start. It rises from the floor as if it was just switched on. */
  reset(terrain: Terrain = this.terrain): void {
    this.terrain = terrain
    this.heading = this.start.heading
    this.ground = terrain.heightAt(this.start.x, this.start.z)
    this.height.reset(this.spec.sitHeight)
    this.position.set(this.start.x, this.ground + this.height.value, this.start.z)
    this.sitting = false
    this.blocked = false
    this.pushing = false
    this.grip = 1
    this.distance = 0
    this.stopSwinging()
    this.supportX = 0
    this.supportZ = 0
    this.sitLean = 0
    this.slopePitch = 0
    this.slopeRoll = 0
    this.phase = 0
    this.active = true

    const cos = Math.cos(this.heading)
    const sin = Math.sin(this.heading)

    for (const leg of this.legs) {
      const x = this.start.x + leg.neutralX * cos + leg.neutralZ * sin
      const z = this.start.z + leg.neutralZ * cos - leg.neutralX * sin
      leg.support = terrain.heightAt(x, z)
      leg.foot.set(x, leg.support + this.spec.footRadius, z)
      leg.swing = -1
      leg.phase = 0
      leg.steer = 0
      leg.load = 1 / this.legs.length
      leg.spill = null
    }

    this.updatePose(0)
  }

  /** `others` are the robots that this one must not walk through. */
  step(dt: number, command: Readonly<DriveCommand>, others: readonly RobotSim[] = []): void {
    const driving = command.forward !== 0 || command.strafe !== 0 || command.turn !== 0

    if (driving) {
      this.sitting = false
    }

    const targetHeight = this.sitting
      ? this.spec.sitHeight
      : inRange(this.spec.bodyHeight, this.settings.stance)
    this.moveUpOrDown(dt, targetHeight)

    const targetLean = this.sitting ? this.spec.sitPitch : 0
    this.sitLean = MathUtils.damp(this.sitLean, targetLean, POSTURE_RESPONSE, dt)

    this.updateVelocity(dt, command)
    this.moveBody(dt, others)

    const stepping = this.spec.wheels ? this.rollWheels(dt) : this.updateFeet(dt)
    this.feelFloor(dt)
    this.updateLoads(dt)
    this.followGround(dt)
    this.updatePose(dt)

    this.active =
      driving ||
      stepping ||
      !this.settled ||
      !this.height.isAt(targetHeight, 0.005) ||
      !this.sag.isAt(0, 0.004) ||
      !this.leanPitch.isAt(0, 0.0005) ||
      !this.leanRoll.isAt(0, 0.0005) ||
      Math.abs(this.sitLean - targetLean) > 0.0005

    if (!this.active) {
      this.stopSwinging()
    }
  }

  /** Takes on speed from a push, given in the world. */
  private addVelocity(x: number, z: number): void {
    const cos = Math.cos(this.heading)
    const sin = Math.sin(this.heading)
    this.forward.value += x * cos - z * sin
    this.strafe.value += x * sin + z * cos
    this.active = true
  }

  private stopSwinging(): void {
    this.forward.reset()
    this.strafe.reset()
    this.turn.reset()
    this.leanPitch.reset()
    this.leanRoll.reset()
    this.sag.reset()
  }

  /** Stands up or sits down. A robot that drops onto its belly bounces a little. */
  private moveUpOrDown(dt: number, target: number): void {
    const { height } = this
    const { bodyHeight, sitHeight, mass } = this.spec
    const drop = this.sitting ? (bodyHeight.max - sitHeight) * SIT_DROP : 0
    height.step(target - drop, dt)

    if (height.value > sitHeight) {
      return
    }

    const hit = Math.max(0, -height.speed)
    height.value = sitHeight
    height.speed = 0

    if (hit > SOFT_HIT) {
      height.speed = hit * BELLY_BOUNCE
      const { x, z } = this.position
      this.onHit?.(x, this.ground, z, Math.min(1, (hit / 40) * Math.sqrt(mass / 3)))
    }
  }

  /** The share of its top speed that the robot keeps on the slope it moves along. */
  private slopeFactor(forward: number, strafe: number): number {
    const length = Math.hypot(forward, strafe)

    if (length === 0) {
      return 1
    }

    const climb = (this.slopePitch * forward - this.slopeRoll * strafe) / length
    const fastest = this.spec.wheels ? 1.25 : 1.04

    return MathUtils.clamp(1 - climb * SLOPE_DRAG * this.heaviness, 0.5, fastest)
  }

  private updateVelocity(dt: number, command: Readonly<DriveCommand>): void {
    const { gait, speed } = this.settings
    const limit = topSpeed(gaitOf(gait, this.spec), this.spec) * (command.boost ? 1 : speed)
    const canWalk = this.height.value >= this.spec.sitHeight + MIN_WALK_RISE

    // Diagonal input must not be faster than straight input.
    const inputLength = Math.max(1, Math.hypot(command.forward, command.strafe))
    const slope = this.slopeFactor(command.forward, command.strafe)
    const scale = canWalk ? (limit * slope) / inputLength : 0

    let forward = command.forward * scale
    let strafe = command.strafe * scale
    let turn = canWalk ? (command.turn * limit) / this.turnRadius : 0

    // Walking and turning together moves the outer feet faster, so slow both down to keep up.
    const footSpeed = Math.hypot(forward, strafe) + Math.abs(turn) * this.turnRadius
    const footLimit = limit * STRIDE_STRETCH

    if (footSpeed > footLimit) {
      const reduction = footLimit / footSpeed
      forward *= reduction
      strafe *= reduction
      turn *= reduction
    }

    this.skid(dt)
    this.forward.step(forward, dt, this.grip)
    this.strafe.step(strafe, dt, this.grip)
    this.turn.step(turn, dt, this.grip)
    this.leanWithWeight(dt)
  }

  /** Without grip the robot keeps moving the old way while its body turns. */
  private skid(dt: number): void {
    const { forward, strafe } = this
    const angle = this.turn.value * dt * (1 - this.grip)

    if (angle === 0) {
      return
    }

    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const ahead = forward.value
    forward.value = ahead * cos - strafe.value * sin
    strafe.value = strafe.value * cos + ahead * sin
  }

  /** Finds the feet that stand in a puddle. They hold on less and slide a little. */
  private feelFloor(dt: number): void {
    const cos = Math.cos(this.heading)
    const sin = Math.sin(this.heading)
    const speedX = this.forward.value * cos + this.strafe.value * sin
    const speedZ = this.strafe.value * cos - this.forward.value * sin
    let grounded = 0
    let grip = 0

    for (const leg of this.legs) {
      if (leg.swing >= 0) {
        leg.spill = null
        continue
      }

      const { foot } = leg
      leg.spill = leg.support < 0.1 ? this.terrain.spillAt(foot.x, foot.z) : null
      const hold = leg.spill ? SPILL_GRIP[leg.spill] : 1
      grounded += 1
      grip += hold

      if (hold === 1 || this.spec.wheels) {
        continue
      }

      const slide = FOOT_SLIDE * (1 - hold) * dt
      const x = foot.x + speedX * slide
      const z = foot.z + speedZ * slide

      if (this.terrain.heightAt(x, z) === 0) {
        foot.x = x
        foot.z = z
      }
    }

    this.grip = grounded > 0 ? grip / grounded : 1
  }

  /** The weight of the body lags behind: it leans back, dips when it brakes and rocks after it. */
  private leanWithWeight(dt: number): void {
    const { forward, strafe, turn, supportX, supportZ } = this
    const share = LEAN_SHARE * this.heaviness * this.heaviness
    // In a turn the body leans to the outside.
    const sideways = strafe.speed - forward.value * turn.value
    const tilt = TILT_SHARE * this.heaviness
    const pitch = MathUtils.clamp(forward.speed * share, -MAX_LEAN, MAX_LEAN)
    const roll = MathUtils.clamp(-sideways * share, -MAX_LEAN, MAX_LEAN)

    this.leanPitch.step(pitch + supportX * tilt, dt)
    this.leanRoll.step(roll - supportZ * tilt, dt)
  }

  private moveBody(dt: number, others: readonly RobotSim[]): void {
    const { position } = this
    const middleHeading = this.heading + (this.turn.value * dt) / 2
    const cos = Math.cos(middleHeading)
    const sin = Math.sin(middleHeading)
    const startX = position.x
    const startZ = position.z

    position.x += (this.forward.value * cos + this.strafe.value * sin) * dt
    position.z += (this.strafe.value * cos - this.forward.value * sin) * dt
    this.heading += this.turn.value * dt

    const wantedX = position.x
    const wantedZ = position.z
    const { bodyRadius, climb } = this.spec
    const touchedWall = this.terrain.pushOut(position, bodyRadius, this.ground, climb)

    if (touchedWall) {
      this.hitWall(position.x - wantedX, position.z - wantedZ, cos, sin)
    }

    this.pushing = false
    const heldByRobot = this.pushRobots(others)
    this.blocked = touchedWall || heldByRobot

    this.distance += Math.hypot(position.x - startX, position.z - startZ)
  }

  /**
   * Two robots that touch share their speed by mass, so a heavy one pushes a light one aside.
   * Returns true when another robot stops this one.
   */
  private pushRobots(others: readonly RobotSim[]): boolean {
    let held = false

    for (const other of others) {
      if (other === this) {
        continue
      }

      const awayX = this.position.x - other.position.x
      const awayZ = this.position.z - other.position.z
      const distance = Math.hypot(awayX, awayZ)
      const overlap = this.spec.bodyRadius + other.spec.bodyRadius - distance

      if (overlap <= 0 || distance === 0) {
        continue
      }

      const normalX = awayX / distance
      const normalZ = awayZ / distance
      const massShare = this.spec.mass / (this.spec.mass + other.spec.mass)
      // The feet of the other robot hold on to the floor against a weak push.
      const pushShare = massShare < MIN_PUSH_SHARE ? 0 : massShare

      this.position.x += normalX * overlap * (1 - pushShare)
      this.position.z += normalZ * overlap * (1 - pushShare)
      other.position.x -= normalX * overlap * pushShare
      other.position.z -= normalZ * overlap * pushShare

      const closing = other.speedAlong(normalX, normalZ) - this.speedAlong(normalX, normalZ)

      if (closing > 0) {
        const kept = closing * (1 - pushShare)
        const given = closing * pushShare
        this.addVelocity(normalX * kept, normalZ * kept)
        other.addVelocity(-normalX * given, -normalZ * given)
      }

      if (pushShare > 0) {
        this.pushing = true
        other.active = true
      } else {
        held = true
      }
    }

    return held
  }

  /** Speed along a direction in the world. */
  private speedAlong(x: number, z: number): number {
    const cos = Math.cos(this.heading)
    const sin = Math.sin(this.heading)

    return this.forward.value * (x * cos - z * sin) + this.strafe.value * (x * sin + z * cos)
  }

  /** Drops the speed that points into a wall, so the robot slides along it. The nose dips. */
  private hitWall(pushX: number, pushZ: number, cos: number, sin: number): void {
    const { forward, strafe } = this
    const length = Math.hypot(pushX, pushZ)

    if (length === 0) {
      return
    }

    const normalForward = (pushX * cos - pushZ * sin) / length
    const normalStrafe = (pushX * sin + pushZ * cos) / length
    const into = forward.value * normalForward + strafe.value * normalStrafe
    const pull = forward.speed * normalForward + strafe.speed * normalStrafe

    if (into < 0) {
      forward.value -= into * normalForward
      strafe.value -= into * normalStrafe
      this.leanPitch.speed += into * normalForward * WALL_KICK * -1
      this.leanRoll.speed += into * normalStrafe * WALL_KICK
    }

    if (pull < 0) {
      forward.speed -= pull * normalForward
      strafe.speed -= pull * normalStrafe
    }

    if (-into > SOFT_HIT) {
      const { bodyRadius, mass } = this.spec
      const x = this.position.x - (pushX / length) * bodyRadius
      const z = this.position.z - (pushZ / length) * bodyRadius
      this.onHit?.(x, this.ground, z, Math.min(1, (-into / 50) * Math.sqrt(mass / 3)))
    }
  }

  /** Keeps every wheel on the ground, steers it and turns it. Returns false at rest. */
  private rollWheels(dt: number): boolean {
    const { footRadius } = this.spec
    const cos = Math.cos(this.heading)
    const sin = Math.sin(this.heading)

    for (const leg of this.legs) {
      // How fast this wheel moves over the floor, in the body frame.
      const forward = this.forward.value + this.turn.value * leg.neutralZ
      const sideways = this.strafe.value - this.turn.value * leg.neutralX
      const speed = Math.hypot(forward, sideways)
      let direction = 1

      if (speed > REST_SPEED) {
        let steer = Math.atan2(-sideways, forward)

        // Rolling backward saves the wheel from turning more than a quarter.
        if (Math.abs(steer) > Math.PI / 2 + 0.05) {
          steer -= Math.sign(steer) * Math.PI
          direction = -1
        }

        leg.steer = MathUtils.damp(leg.steer, steer, STEER_RESPONSE, dt)
      }

      leg.roll += (direction * speed * dt) / footRadius
      const x = this.position.x + leg.neutralX * cos + leg.neutralZ * sin
      const z = this.position.z + leg.neutralZ * cos - leg.neutralX * sin
      leg.support = this.groundUnderWheel(x, z, this.heading + leg.steer)
      leg.foot.set(x, leg.support + footRadius, z)
    }

    return this.speed + Math.abs(this.turn.value) * this.turnRadius > REST_SPEED
  }

  /** A wheel touches an edge before its center is above it, so it climbs in an arc. */
  private groundUnderWheel(x: number, z: number, heading: number): number {
    const { footRadius } = this.spec
    const cos = Math.cos(heading)
    const sin = Math.sin(heading)
    let highest = this.terrain.heightAt(x, z)

    for (let sample = -WHEEL_SAMPLES; sample <= WHEEL_SAMPLES; sample += 1) {
      const along = (sample / (WHEEL_SAMPLES + 1)) * footRadius
      const rise = Math.sqrt(footRadius * footRadius - along * along) - footRadius
      const height = this.terrain.heightAt(x + cos * along, z - sin * along)

      if (height - this.ground <= this.spec.climb * 1.3) {
        highest = Math.max(highest, height + rise)
      }
    }

    return highest
  }

  /** Moves every foot that is in the air and lifts the next ones. Returns false at rest. */
  private updateFeet(dt: number): boolean {
    const gait = gaitOf(this.settings.gait, this.spec)
    const minPeriod = gait.minPeriod * this.spec.tempo
    const footSpeed = this.speed + Math.abs(this.turn.value) * this.turnRadius
    const resting = footSpeed < REST_SPEED

    if (resting && this.legs.every((leg) => leg.swing < 0 && this.isNeutral(leg))) {
      this.phase = 0

      for (const leg of this.legs) {
        leg.phase = gait.offsets[leg.mount.id]
      }

      return false
    }

    const period = resting
      ? minPeriod
      : MathUtils.clamp(
          this.spec.stride / (gait.duty * footSpeed),
          minPeriod,
          minPeriod * MAX_PERIOD_SCALE,
        )
    const swingShare = 1 - gait.duty
    const swingTime = period * swingShare
    const stanceTime = period * gait.duty
    const phaseStep = dt / period
    this.phase = positiveFraction(this.phase + phaseStep)

    for (const leg of this.legs) {
      const previous = leg.phase
      leg.phase = positiveFraction(this.phase + gait.offsets[leg.mount.id])

      if (leg.swing >= 0) {
        leg.swing += phaseStep / swingShare
        this.planLanding(leg, swingTime, stanceTime)
      } else {
        const entersSwing = leg.phase >= gait.duty && previous <= gait.duty

        if (entersSwing && !(resting && this.isNeutral(leg))) {
          leg.swing = (leg.phase - gait.duty) / swingShare
          this.planLanding(leg, swingTime, stanceTime)
          this.liftFoot(leg)
        }
      }

      if (leg.swing >= 0) {
        this.swingFoot(leg, dt)
      }
    }

    return true
  }

  /** Finds the spot where a foot will be neutral halfway through its next stance. */
  private planLanding(leg: Leg, swingTime: number, stanceTime: number): void {
    const lookAhead = Math.max(0, 1 - leg.swing) * swingTime + stanceTime / 2

    const landingHeading = this.heading + this.turn.value * lookAhead
    const travelHeading = this.heading + (this.turn.value * lookAhead) / 2
    const landingCos = Math.cos(landingHeading)
    const landingSin = Math.sin(landingHeading)
    const travelCos = Math.cos(travelHeading)
    const travelSin = Math.sin(travelHeading)

    const bodyX =
      this.position.x + (this.forward.value * travelCos + this.strafe.value * travelSin) * lookAhead
    const bodyZ =
      this.position.z + (this.strafe.value * travelCos - this.forward.value * travelSin) * lookAhead

    // A foot may reach a little higher than the body can climb, since the body moves up less.
    const tallest = this.ground + this.spec.climb * 1.3

    for (let attempt = 0; attempt <= RETREAT_TRIES; attempt += 1) {
      const share = 1 - attempt * RETREAT_STEP
      const offsetX = leg.mount.x + (leg.neutralX - leg.mount.x) * share
      const offsetZ = leg.mount.z + (leg.neutralZ - leg.mount.z) * share
      const x = bodyX + offsetX * landingCos + offsetZ * landingSin
      const z = bodyZ + offsetZ * landingCos - offsetX * landingSin
      const height = this.terrain.heightAt(x, z)

      this.landing.set(x, Math.min(height, tallest), z)

      if (height <= tallest) {
        return
      }
    }
  }

  private liftFoot(leg: Leg): void {
    const { foot, liftOff } = leg
    liftOff.copy(foot)

    const start = foot.y - this.spec.footRadius
    const highest = this.terrain.highestBetween(foot.x, foot.z, this.landing.x, this.landing.z)
    const obstacle = Math.max(0, highest - Math.max(start, this.landing.y))
    leg.arc = inRange(this.spec.stepHeight, this.settings.lift) + obstacle
    leg.support = this.landing.y
  }

  /** Carries a foot through the air to its landing spot. */
  private swingFoot(leg: Leg, dt: number): void {
    const { footRadius, climb } = this.spec
    const { foot, liftOff } = leg
    const progress = Math.min(1, leg.swing)
    const blend = MathUtils.smoothstep(progress, 0, 1)

    foot.x = MathUtils.lerp(liftOff.x, this.landing.x, blend)
    foot.z = MathUtils.lerp(liftOff.z, this.landing.z, blend)

    const under = this.terrain.heightAt(foot.x, foot.z)

    if (progress >= 1) {
      leg.swing = -1
      leg.support = Math.min(under, this.ground + climb * 1.3)
      foot.y = leg.support + footRadius
      this.landFoot(foot)
      return
    }

    leg.support = MathUtils.damp(leg.support, this.landing.y, LANDING_RESPONSE, dt)
    const line = MathUtils.lerp(liftOff.y - footRadius, leg.support, blend)
    // A heavy leg rises slowly and drops fast.
    const height = line + leg.arc * Math.sin(Math.PI * progress ** (1 + 0.32 * this.heaviness))
    // Never pass through an edge that the arc did not quite clear.
    const edge = under - this.ground <= climb * 1.3 ? under : 0
    foot.y = Math.max(height, edge) + footRadius
  }

  /** The body sinks into its legs with every step. */
  private landFoot({ x, y, z }: Vector3): void {
    const { footRadius, mass } = this.spec
    this.sag.speed -= this.landingKick
    this.onHit?.(x, y - footRadius, z, Math.min(1, mass / 12))
  }

  private isNeutral(leg: Leg): boolean {
    const cos = Math.cos(this.heading)
    const sin = Math.sin(this.heading)
    const x = this.position.x + leg.neutralX * cos + leg.neutralZ * sin
    const z = this.position.z + leg.neutralZ * cos - leg.neutralX * sin

    return Math.hypot(leg.foot.x - x, leg.foot.z - z) < REST_DISTANCE
  }

  private updateLoads(dt: number): void {
    let grounded = 0

    for (const leg of this.legs) {
      if (leg.swing < 0) {
        grounded += 1
      }
    }

    let supportX = 0
    let supportZ = 0

    for (const leg of this.legs) {
      const target = leg.swing < 0 ? 1 / grounded : 0
      leg.load = MathUtils.damp(leg.load, target, LOAD_RESPONSE, dt)
      supportX += leg.load * leg.neutralX
      supportZ += leg.load * leg.neutralZ
    }

    // A robot on two legs leans over its standing foot instead. See `sway`.
    const count = this.legs.length
    this.supportX = count > 2 ? supportX : 0
    this.supportZ = count > 2 ? supportZ : 0

    const depth = SAG_DEPTH * this.spec.partScale * this.heaviness
    this.sag.step(-depth * (1 - grounded / count), dt)
  }

  /** Fits a plane through the ground under the feet, then moves and tilts the body with it. */
  private followGround(dt: number): void {
    let sum = 0
    let sumX = 0
    let sumZ = 0

    for (const { support, neutralX, neutralZ } of this.legs) {
      sum += support
      sumX += support * neutralX
      sumZ += support * neutralZ
    }

    // Two legs side by side say nothing about the slope from front to back.
    const slopeX = this.spreadX > 1 ? (sumX / this.spreadX) * SLOPE_SHARE : 0
    const slopeZ = this.legs.length > 2 ? (sumZ / this.spreadZ) * SLOPE_SHARE : 0
    const average = sum / this.legs.length
    const target = Math.max(average, this.lowestGroundForBelly(slopeX, slopeZ))
    const pitch = Math.atan(slopeX)
    const roll = -Math.atan(slopeZ)

    this.ground = MathUtils.damp(this.ground, target, GROUND_RESPONSE, dt)
    this.slopePitch = MathUtils.damp(this.slopePitch, pitch, GROUND_RESPONSE, dt)
    this.slopeRoll = MathUtils.damp(this.slopeRoll, roll, GROUND_RESPONSE, dt)
    this.settled =
      Math.abs(this.ground - target) < 0.01 &&
      Math.abs(this.slopePitch - pitch) + Math.abs(this.slopeRoll - roll) < 0.0005
  }

  /** The ground height at which the belly just clears whatever is under the body. */
  private lowestGroundForBelly(slopeX: number, slopeZ: number): number {
    const cos = Math.cos(this.heading)
    const sin = Math.sin(this.heading)
    let highest = 0

    for (const { mount } of this.legs) {
      const x = this.position.x + mount.x * cos + mount.z * sin
      const z = this.position.z + mount.z * cos - mount.x * sin
      const rise = slopeX * mount.x + slopeZ * mount.z
      highest = Math.max(highest, this.terrain.heightAt(x, z) - rise)
    }

    return highest + this.spec.bellyDepth - this.height.value
  }

  /** Works out the body transform, then the joint angles that keep each foot in place. */
  private updatePose(dt: number): void {
    const footSpeed = this.speed + Math.abs(this.turn.value) * this.turnRadius
    const effort = Math.min(1, footSpeed / 20)
    const { legStyle, partScale, sway = 0, wheels } = this.spec
    const bob = wheels ? 0 : 0.18 * partScale * effort * Math.sin(this.phase * Math.PI * 4)
    const lean = -sway * effort * Math.sin(this.phase * Math.PI * 2)

    this.position.y = this.ground + this.height.value + this.sag.value + (dt === 0 ? 0 : bob)
    this.euler.set(
      this.leanRoll.value + this.slopeRoll + lean,
      this.heading,
      this.leanPitch.value + this.slopePitch + this.sitLean,
    )
    this.quaternion.setFromEuler(this.euler)
    this.worldToBody.compose(this.position, this.quaternion, this.unitScale).invert()

    for (const leg of this.legs) {
      leg.footInBody.copy(leg.foot).applyMatrix4(this.worldToBody)

      if (!wheels) {
        bodyToLeg(legStyle, leg.mount, leg.footInBody, this.point)
        solveLeg(this.spec.leg, this.point, leg.angles)
      }
    }
  }
}
