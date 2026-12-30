import {
  Color,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PMREMGenerator,
  Raycaster,
  Scene,
  Shape,
  ShapeGeometry,
  Sphere,
  Vector2,
  WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

import { COURSES } from '~/sim/courses'
import type { CourseId } from '~/sim/courses'
import type { DriveCommand, RobotSim } from '~/sim/robot-sim'
import type { ImpactListener } from '~/sim/physics'
import type { RobotId } from '~/sim/robots'
import type { Squad } from '~/sim/squad'

import { CameraRig } from './camera-rig'
import type { CameraMode, ViewInsets } from './camera-rig'
import { ROBOT_DESIGNS } from './designs'
import { Dust } from './dust'
import { Floor } from './floor'
import { createSolidMaterial } from './materials'
import { RobotModel } from './robot-model'
import type { Finish } from './robot-model'
import { Scenery } from './scenery'
import { Spills } from './spills'

export type SceneTheme = 'light' | 'dark'

interface ThemeColors {
  readonly background: string
  readonly gridLine: string
  /** Obstacles in the load finish. */
  readonly plain: string
  readonly environment: number
  readonly sun: number
  readonly sky: number
}

const THEMES: Readonly<Record<SceneTheme, ThemeColors>> = {
  light: {
    background: '#e9e7e4',
    gridLine: '#c2beb7',
    plain: '#cfccc6',
    environment: 0.42,
    sun: 3.1,
    sky: 0.55,
  },
  dark: {
    background: '#161412',
    gridLine: '#3a352f',
    plain: '#4a453f',
    environment: 0.34,
    sun: 2.3,
    sky: 0.3,
  },
}

/** The arrow must stand out from the brown wood and from the pale grid. */
const MARKER_COLORS: Readonly<Record<Finish, string>> = { printed: '#fff4e4', load: '#f08a3c' }

/** Sharper than this costs a lot of time, and nobody sees it while the robot moves. */
const MAX_PIXEL_RATIO = 1.5
const MIN_PIXEL_RATIO = 1
const PIXEL_RATIO_STEP = 0.25

/** After this many frames without a change, one picture is drawn in full resolution. */
const FRAMES_TO_REST = 12
const REST_PIXEL_RATIO = 2

/** A frame that takes longer than this is late on a 60 Hz screen, in seconds. */
const SLOW_FRAME = 0.0205
/** Longer pauses come from the browser, such as a tab in the background. */
const PAUSE = 0.15
const FRAMES_TO_JUDGE = 45

/** The floor fades out over this distance, in cm. */
const FOG_DEPTH = 330
const MAX_FRAME_SECONDS = 0.05

/** Shadows cover this far from the robot, in cm. */
const SHADOW_REACH = 72
const SHADOW_MAP_SIZE = 2048

/** A press that moves less than this many pixels is a click and not a drag. */
const CLICK_DISTANCE = 6

/** Lighter hits raise dust but do not shake the picture. */
const SHAKE_STRENGTH = 0.25
/** Lighter hits than this do not even raise dust. */
const DUST_STRENGTH = 0.1

/** Length of the arrow in front of the robot, in cm. */
const MARKER_LENGTH = 2.4

export interface StageOptions {
  readonly canvas: HTMLCanvasElement
  readonly squad: Squad
  readonly readCommand: () => DriveCommand
  /** Called after every step, also when nothing is drawn. */
  readonly onStep: () => void
  readonly onFrame: () => void
  readonly onImpact: ImpactListener
  /** The user clicked on a robot that is not the current one. */
  readonly onPickRobot: (id: RobotId) => void
  readonly onContextLost: () => void
  readonly reducedMotion: () => boolean
}

/** Owns the renderer and runs the loop: read the input, step the world, draw when needed. */
export class Stage {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly fog = new Fog('#ffffff')
  private readonly sun = new DirectionalLight('#fff1de', 3)
  private readonly sky = new HemisphereLight('#ffffff', '#7a5a40', 1)
  private readonly models: ReadonlyMap<RobotSim, RobotModel>
  private readonly scenery: Scenery
  private readonly pointer = new Vector2()
  private readonly raycaster = new Raycaster()
  private readonly marker = new Group()
  private readonly markerMaterial = new MeshBasicMaterial({
    side: DoubleSide,
    transparent: true,
    opacity: 0.9,
  })
  private readonly dust = new Dust()
  private readonly spills = new Spills()
  private readonly floor: Floor
  private readonly rig: CameraRig

  private theme: SceneTheme = 'light'
  private finish: Finish = 'printed'
  private lastTime = 0
  private dirty = true
  private pixelRatio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO)
  private judgedFrames = 0
  private slowFrames = 0
  private wasDrawn = false
  private restingFrames = 0

  constructor(private readonly options: StageOptions) {
    const { canvas, squad } = options
    const solid = createSolidMaterial()

    this.models = new Map(
      squad.robots.map((sim) => [sim, new RobotModel(sim.spec, ROBOT_DESIGNS[sim.spec.id], solid)]),
    )
    this.scenery = new Scenery(squad.robots, options.onImpact)

    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.toneMapping = NeutralToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    // Shadows only change when something moves, and not when only the camera does.
    this.renderer.shadowMap.autoUpdate = false

    this.scene.environment = this.createEnvironment()
    this.scene.fog = this.fog
    this.floor = new Floor(this.renderer)
    this.rig = new CameraRig(canvas, options.reducedMotion)

    this.setUpLights()
    this.setUpMarker()
    this.scene.add(
      this.floor.mesh,
      this.scenery.root,
      this.spills.root,
      this.dust.points,
      ...Array.from(this.models.values(), (model) => model.root),
      this.marker,
      this.sun,
      this.sun.target,
      this.sky,
    )
    this.applyLook()
    this.updateRobots(true)

    for (const sim of squad.robots) {
      sim.onHit = (x, y, z, strength) => this.showHit(sim, x, y, z, strength)
    }

    canvas.addEventListener('webglcontextlost', this.handleContextLost)
    canvas.addEventListener('pointerdown', this.handlePointerDown)
    canvas.addEventListener('pointerup', this.handlePointerUp)
  }

  start(): void {
    this.rig.frame(this.options.squad.current, true)
    this.renderer.setAnimationLoop(this.tick)
  }

  dispose(): void {
    const { canvas } = this.options
    canvas.removeEventListener('webglcontextlost', this.handleContextLost)
    canvas.removeEventListener('pointerdown', this.handlePointerDown)
    canvas.removeEventListener('pointerup', this.handlePointerUp)
    this.renderer.setAnimationLoop(null)
    this.rig.dispose()
    this.scenery.dispose()

    this.scene.traverse((object) => {
      if (object instanceof Mesh) {
        object.geometry.dispose()
      }
    })

    // The page is done with this canvas, so give back all of its GPU memory at once.
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }

  resize(width: number, height: number, insets: ViewInsets): void {
    this.pixelRatio = Math.min(this.pixelRatio, window.devicePixelRatio)
    this.renderer.setPixelRatio(this.pixelRatio)
    this.renderer.setSize(width, height, false)
    this.rig.resize(width, height, insets)
    this.dirty = true
  }

  setTheme(theme: SceneTheme): void {
    this.theme = theme
    this.applyLook()
  }

  setFinish(finish: Finish): void {
    this.finish = finish
    this.applyLook()
  }

  setCameraMode(mode: CameraMode): void {
    this.rig.setMode(mode, this.options.squad.current)
  }

  /** Shows a course with all of its props in place. */
  setCourse(id: CourseId): void {
    this.scenery.setCourse(id)
    this.spills.setSpills(COURSES[id].spills)
    this.dirty = true
  }

  /** Moves the camera over to the robot that is driven now. */
  followCurrent(): void {
    this.rig.setRobot(this.options.squad.current)
    this.dirty = true
  }

  /** Brings the camera back to its starting view. */
  frame(immediately = false): void {
    this.rig.frame(this.options.squad.current, immediately)
  }

  private readonly tick = (time: number): void => {
    const elapsed = Math.max(0, (time - this.lastTime) / 1000)
    const dt = Math.min(MAX_FRAME_SECONDS, elapsed)
    this.lastTime = time
    this.judgeSpeed(elapsed)

    const { squad } = this.options
    const sim = squad.current
    const wasActive = squad.active
    squad.step(dt, this.options.readCommand())
    this.dust.step(dt)
    this.spills.step(dt, squad.robots, squad.terrain, this.options.reducedMotion())
    const isMoving = wasActive || squad.active || this.scenery.moving || this.dust.active

    if (isMoving) {
      this.scenery.step(dt)
    }

    this.options.onStep()
    const viewChanged = this.rig.update(dt, sim)
    const model = this.models.get(sim)
    const animates = (model?.animates ?? false) && !this.options.reducedMotion()

    if (animates) {
      model?.animate(dt)
    }

    // A world at rest looks the same in every frame, so skip the drawing and save the battery.
    this.wasDrawn = isMoving || animates || viewChanged || this.spills.active || this.dirty

    if (!this.wasDrawn) {
      this.drawAtRest()
      return
    }

    if (this.restingFrames >= FRAMES_TO_REST) {
      this.renderer.setPixelRatio(this.pixelRatio)
    }

    this.restingFrames = 0

    this.updateRobots(this.dirty)

    for (const [{ position }, other] of this.models) {
      other.showDetails(position.distanceTo(this.rig.camera.position))
    }

    this.renderer.shadowMap.needsUpdate = isMoving || this.dirty
    this.dirty = false
    this.floor.follow(sim.position.x, sim.position.z)
    this.placeMarker(sim)
    this.sun.position.set(sim.position.x - 68, 156, sim.position.z - 84)
    this.sun.target.position.set(sim.position.x, 0, sim.position.z)

    // Fog starts behind the robot at any zoom, so it only hides the far floor.
    this.fog.near = this.rig.distance * 1.5
    this.fog.far = this.fog.near + FOG_DEPTH

    this.renderer.render(this.scene, this.rig.camera)
    this.options.onFrame()
  }

  /** Dust and a small shake, as strong as the weight behind the hit. */
  private showHit(sim: RobotSim, x: number, y: number, z: number, strength: number): void {
    if (strength < DUST_STRENGTH || this.options.reducedMotion()) {
      return
    }

    if (!this.options.squad.terrain.spillAt(x, z)) {
      this.dust.puff(x, y, z, strength)
    }

    if (strength > SHAKE_STRENGTH && sim === this.options.squad.current) {
      this.rig.bump(strength)
    }
  }

  /** Nothing moves, so there is time for one sharp picture. */
  private drawAtRest(): void {
    this.restingFrames += 1

    if (this.restingFrames === FRAMES_TO_REST) {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, REST_PIXEL_RATIO))
      this.renderer.render(this.scene, this.rig.camera)
    }
  }

  /** Lowers the resolution a step when many frames in a row come late. */
  private judgeSpeed(elapsed: number): void {
    if (!this.wasDrawn || elapsed > PAUSE) {
      return
    }

    this.judgedFrames += 1
    this.slowFrames += Number(elapsed > SLOW_FRAME)

    if (this.judgedFrames < FRAMES_TO_JUDGE) {
      return
    }

    if (this.slowFrames > FRAMES_TO_JUDGE / 3 && this.pixelRatio > MIN_PIXEL_RATIO) {
      this.pixelRatio = Math.max(MIN_PIXEL_RATIO, this.pixelRatio - PIXEL_RATIO_STEP)
      this.renderer.setPixelRatio(this.pixelRatio)
    }

    this.judgedFrames = 0
    this.slowFrames = 0
  }

  /** Parked robots keep their pose, so only the ones that move need an update. */
  private updateRobots(all: boolean): void {
    for (const [sim, model] of this.models) {
      if (all || sim.active) {
        model.update(sim)
      }
    }
  }

  /** Lays the arrow on the ground in front of the robot, also on a slope. */
  private placeMarker(sim: RobotSim): void {
    const { terrain } = this.options.squad
    const { partScale, viewWidth } = sim.spec
    const distance = viewWidth / 2 + 1
    const length = MARKER_LENGTH * partScale
    const cos = Math.cos(sim.heading)
    const sin = Math.sin(sim.heading)
    const heightAt = (ahead: number): number =>
      terrain.heightAt(sim.position.x + cos * ahead, sim.position.z - sin * ahead)

    const back = heightAt(distance)
    const slope = Math.atan2(heightAt(distance + length) - back, length)

    this.marker.position.set(
      sim.position.x + cos * distance,
      back + 0.12,
      sim.position.z - sin * distance,
    )
    this.marker.rotation.set(0, sim.heading, Math.abs(slope) < 0.6 ? slope : 0)
    this.marker.scale.setScalar(partScale)
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.pointer.set(event.clientX, event.clientY)
  }

  /** A click on a parked robot takes control of it. */
  private readonly handlePointerUp = (event: PointerEvent): void => {
    const { canvas, squad } = this.options
    const moved = Math.hypot(event.clientX - this.pointer.x, event.clientY - this.pointer.y)

    if (event.button !== 0 || moved > CLICK_DISTANCE) {
      return
    }

    const area = canvas.getBoundingClientRect()
    const at = new Vector2(
      ((event.clientX - area.left) / area.width) * 2 - 1,
      1 - ((event.clientY - area.top) / area.height) * 2,
    )
    this.raycaster.setFromCamera(at, this.rig.camera)
    const { ray } = this.raycaster

    const hit = squad.robots
      .filter((sim) => ray.intersectsSphere(new Sphere(sim.position, sim.spec.bodyRadius * 0.8)))
      .sort(
        (a, b) =>
          a.position.distanceToSquared(ray.origin) - b.position.distanceToSquared(ray.origin),
      )
      .at(0)

    if (hit && hit !== squad.current) {
      this.options.onPickRobot(hit.spec.id)
    }
  }

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault()
    this.renderer.setAnimationLoop(null)
    this.options.onContextLost()
  }

  private applyLook(): void {
    const colors = THEMES[this.theme]
    this.scene.background = new Color(colors.background)
    this.fog.color.set(colors.background)
    this.scene.environmentIntensity = colors.environment
    this.sun.intensity = colors.sun
    this.sky.intensity = colors.sky
    this.scenery.setFinish(this.finish, colors.plain)
    this.models.forEach((model) => model.setFinish(this.finish))
    this.markerMaterial.color.set(MARKER_COLORS[this.finish])

    if (this.finish === 'load') {
      this.floor.showGrid(colors.background, colors.gridLine)
    } else {
      this.floor.showWood()
    }

    this.dirty = true
  }

  private createEnvironment() {
    const generator = new PMREMGenerator(this.renderer)
    const room = new RoomEnvironment()
    const { texture } = generator.fromScene(room, 0.03)
    room.dispose()
    generator.dispose()

    return texture
  }

  private setUpLights(): void {
    this.sun.castShadow = true
    const mapSize = Math.min(SHADOW_MAP_SIZE, this.renderer.capabilities.maxTextureSize)
    this.sun.shadow.mapSize.set(mapSize, mapSize)
    this.sun.shadow.radius = 2
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.06

    const { camera } = this.sun.shadow
    camera.left = -SHADOW_REACH
    camera.right = SHADOW_REACH
    camera.top = SHADOW_REACH
    camera.bottom = -SHADOW_REACH
    camera.near = 40
    camera.far = 340
    camera.updateProjectionMatrix()
  }

  /** An arrow on the floor that shows which way is forward. */
  private setUpMarker(): void {
    const arrow = new Shape()
    arrow.moveTo(0, -2)
    arrow.lineTo(2.4, 0)
    arrow.lineTo(0, 2)
    arrow.lineTo(0, 1.05)
    arrow.lineTo(1.15, 0)
    arrow.lineTo(0, -1.05)
    arrow.closePath()

    const mesh = new Mesh(new ShapeGeometry(arrow), this.markerMaterial)
    mesh.rotation.x = -Math.PI / 2
    this.marker.add(mesh)
  }
}
