import { MathUtils, PerspectiveCamera, Spherical, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

import type { RobotSim } from '~/sim/robot-sim'
import { Spring } from '~/sim/spring'

export const CAMERA_MODES = ['follow', 'free', 'top'] as const

/** `follow` turns with the robot, `free` only travels with it, `top` looks straight down. */
export type CameraMode = (typeof CAMERA_MODES)[number]

/** Screen space taken by panels, in CSS pixels. The robot is centered in what is left. */
export interface ViewInsets {
  top: number
  bottom: number
}

/** The camera looks at this share of the robot's middle height. */
const TARGET_SHARE = 0.7
const FIELD_OF_VIEW = 36

const MOVE_SECONDS = 0.7
const TURN_RESPONSE = 3.5

/** Angle from straight up, for the normal view and for the top view. */
const CHASE_TILT = 0.88
const TOP_TILT = 0.001

/** The chase camera sits a little to one side, which shows the legs better than a view from behind. */
const CHASE_SIDE = 0.55

/** The camera can look past the robot when it is nearer than this many robot widths. */
const LOOK_RANGE = 2.6
const LOOK_RETURN = 3

/** The hardest hit moves the picture this fast, in pixels per second. */
const SHAKE_KICK = 170

export class CameraRig {
  readonly camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 1100)

  private readonly controls: OrbitControls
  private readonly offset = new Vector3()
  private readonly step = new Vector3()
  /** Where the camera still looks after a change of robot, next to the new one. */
  private readonly glide = new Vector3()
  /** How far the camera looks past the robot after zooming in on one of its parts. */
  private readonly look = new Vector3()
  /** The target after the last frame, to notice when zooming moved it. */
  private readonly aim = new Vector3()
  /** The camera after the last frame. Zooming moves it between two frames. */
  private readonly seenFrom = new Vector3()
  private readonly orbit = new Spherical()
  private readonly from = new Spherical()
  private readonly to = new Spherical()

  private mode: CameraMode = 'follow'
  private insets: ViewInsets = { top: 0, bottom: 0 }
  private width = 1
  private height = 1
  private followedHeading = 0
  private moveProgress = 1
  private viewWidth = 62
  /** Moves the picture up and down when something heavy lands, in pixels. */
  private readonly shake = new Spring(24, 0.35)

  constructor(
    element: HTMLElement,
    private readonly reducedMotion: () => boolean,
  ) {
    this.controls = new OrbitControls(this.camera, element)
    this.controls.enablePan = false
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.09
    this.controls.minDistance = 9
    // Zooming goes to the pointer, so every part of the robot can be looked at from close by.
    this.controls.zoomToCursor = true
    this.controls.maxDistance = 320
    this.controls.maxPolarAngle = 1.5
    // A drag takes over from a camera move that is still running.
    this.controls.addEventListener('start', () => {
      this.moveProgress = 1
      this.glide.set(0, 0, 0)
    })
  }

  /** From the camera to the robot, in cm. */
  get distance(): number {
    return this.controls.getDistance()
  }

  resize(width: number, height: number, insets: ViewInsets): void {
    this.width = width
    this.height = height
    this.insets = insets
    this.camera.aspect = width / height
    this.placeView()
  }

  /** Lets the ground shake. `strength` goes from 0 to 1. */
  bump(strength: number): void {
    if (!this.reducedMotion()) {
      // Feet that land together shake the ground once.
      this.shake.speed = Math.min(this.shake.speed, -strength * SHAKE_KICK)
    }
  }

  /** Moves over to another robot. */
  setRobot(sim: RobotSim): void {
    this.followedHeading = sim.heading
    this.frame(sim)
  }

  setMode(mode: CameraMode, sim: RobotSim): void {
    this.mode = mode
    this.followedHeading = sim.heading
    this.frame(sim)
  }

  /** Moves to the starting view of the current mode. */
  frame(sim: RobotSim, immediately = false): void {
    this.viewWidth = sim.spec.viewWidth
    this.look.set(0, 0, 0)
    this.placeTarget(sim)
    this.glide.subVectors(this.controls.target, this.step)
    this.aim.copy(this.controls.target)

    // The camera looks along the heading. An angle of zero would put it at +z of the robot.
    const behind = sim.heading - Math.PI / 2
    const side = this.mode === 'top' ? 0 : CHASE_SIDE

    this.to.set(this.framingDistance(), this.mode === 'top' ? TOP_TILT : CHASE_TILT, behind + side)
    this.from.setFromVector3(this.offset.subVectors(this.camera.position, this.controls.target))

    // Take the short way around.
    const turn = this.to.theta - this.from.theta
    this.from.theta += Math.round(turn / (Math.PI * 2)) * Math.PI * 2
    this.moveProgress = 0

    if (immediately || this.reducedMotion()) {
      this.moveProgress = 1
      this.glide.set(0, 0, 0)
      this.placeTarget(sim)
      this.controls.target.copy(this.step)
      this.aim.copy(this.step)
      this.placeCamera(1)
    }
  }

  /** Returns true when the view changed. */
  update(dt: number, sim: RobotSim): boolean {
    const { target } = this.controls
    this.keepLook(dt, sim)
    this.placeTarget(sim)

    if (this.moveProgress < 1) {
      this.step.addScaledVector(this.glide, 1 - MathUtils.smootherstep(this.moveProgress, 0, 1))
    }

    this.step.sub(target)
    let changed = this.step.lengthSq() > 1e-10 || !this.seenFrom.equals(this.camera.position)
    target.add(this.step)
    this.aim.copy(target)
    this.camera.position.add(this.step)

    const turn = this.mode === 'free' ? 0 : this.followTurn(dt, sim.heading)

    if (this.moveProgress < 1) {
      this.moveProgress = Math.min(1, this.moveProgress + dt / MOVE_SECONDS)
      this.from.theta += turn
      this.to.theta += turn
      this.placeCamera(MathUtils.smootherstep(this.moveProgress, 0, 1))
      changed = true
    } else if (turn !== 0) {
      this.orbit.setFromVector3(this.offset.subVectors(this.camera.position, target))
      this.orbit.theta += turn
      this.camera.position.setFromSpherical(this.orbit).add(target)
      changed = true
    }

    changed = this.controls.update(dt) || changed

    if (this.shake.isAt(0, 0.05)) {
      this.shake.reset()
    } else {
      this.shake.step(0, dt)
      this.placeView()
      changed = true
    }

    this.seenFrom.copy(this.camera.position)

    return changed
  }

  /**
   * Zooming moves the point that the camera looks at, between two frames. It may go further from
   * the robot the closer the camera is, and it returns when the robot walks.
   */
  private keepLook(dt: number, sim: RobotSim): void {
    this.look.add(this.offset.subVectors(this.controls.target, this.aim))
    const closeness = 1 - MathUtils.clamp(this.distance / (this.viewWidth * LOOK_RANGE), 0, 1)
    this.look.clampLength(0, (this.viewWidth / 2) * Math.min(1, closeness * 2))

    if (sim.speed > 1) {
      this.look.multiplyScalar(Math.exp(-LOOK_RETURN * dt))
    }
  }

  dispose(): void {
    this.controls.dispose()
  }

  /** Centers the robot between the panels. */
  private placeView(): void {
    const { width, height, insets } = this
    const shift = (insets.bottom - insets.top) / 2 + this.shake.value
    this.camera.setViewOffset(width, height, 0, shift, width, height)
  }

  /** Writes the point that the camera should look at to `step`. */
  private placeTarget({ position, groundHeight, spec }: RobotSim): void {
    const { min, max } = spec.bodyHeight
    const height = ((min + max) / 2) * TARGET_SHARE
    this.step.set(position.x, groundHeight + height, position.z).add(this.look)
  }

  private followTurn(dt: number, heading: number): number {
    const previous = this.followedHeading
    const remaining = heading - previous

    if (Math.abs(remaining) < 0.0005) {
      return 0
    }

    this.followedHeading = this.reducedMotion()
      ? heading
      : MathUtils.damp(previous, heading, TURN_RESPONSE, dt)

    return this.followedHeading - previous
  }

  private placeCamera(blend: number): void {
    this.orbit.set(
      MathUtils.lerp(this.from.radius, this.to.radius, blend),
      MathUtils.lerp(this.from.phi, this.to.phi, blend),
      MathUtils.lerp(this.from.theta, this.to.theta, blend),
    )
    this.camera.position.setFromSpherical(this.orbit).add(this.controls.target)
  }

  /** How far back the camera must be for the whole robot to fit between the panels. */
  private framingDistance(): number {
    const freeHeight = Math.max(1, this.height - this.insets.top - this.insets.bottom)
    const perPixel = (2 * Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2))) / this.height
    const fitWidth = this.viewWidth / (perPixel * this.width)
    const fitHeight = (this.viewWidth * 0.88) / (perPixel * freeHeight)

    return MathUtils.clamp(
      Math.max(fitWidth, fitHeight),
      this.controls.minDistance,
      this.controls.maxDistance,
    )
  }
}
