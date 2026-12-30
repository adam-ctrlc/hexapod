import { Group, Mesh, MeshStandardMaterial, Object3D } from 'three'
import type { Material } from 'three'

import { COURSES } from '~/sim/courses'
import type { CourseId } from '~/sim/courses'
import type { RobotSim } from '~/sim/robot-sim'
import { loadPhysics, placeProp, PropPhysics } from '~/sim/physics'
import type { ImpactListener } from '~/sim/physics'

import { createObstacles } from './obstacles'
import { PropFactory, PropSet } from './props'
import { createRoads } from './roads'
import type { Finish } from './robot-model'
import { createSceneryMaterials } from './scenery-materials'

interface FinishedMesh {
  readonly mesh: Mesh
  readonly printed: Material | Material[]
}

/** Everything on the floor besides the robots: fixed obstacles and loose props. */
export class Scenery {
  readonly root = new Group()

  private readonly materials = createSceneryMaterials()
  private readonly plain = new MeshStandardMaterial({ roughness: 0.9 })
  private readonly factory = new PropFactory()
  private readonly obstacles = new Group()
  private readonly pose = new Object3D()
  private props = new PropSet([], this.factory)
  private meshes: FinishedMesh[] = []

  private course: CourseId = 'open'
  private finish: Finish = 'printed'
  private rapier: Awaited<ReturnType<typeof loadPhysics>> | null = null
  private physics: PropPhysics | null = null
  private disposed = false

  constructor(
    private readonly robots: readonly RobotSim[],
    private readonly onImpact: ImpactListener,
  ) {
    this.root.add(this.obstacles)
  }

  get moving(): boolean {
    return this.physics?.moving ?? false
  }

  /** Builds a course. It also puts the props of the current course back in place. */
  setCourse(id: CourseId): void {
    const { blocks, props, roads, gates } = COURSES[id]

    if (id !== this.course) {
      this.obstacles.traverse((object) => {
        if (object instanceof Mesh) {
          object.geometry.dispose()
        }
      })
      this.obstacles.clear()
      this.obstacles.add(
        createObstacles(blocks, this.materials),
        createRoads(roads, gates, this.materials),
      )
    }

    this.course = id
    this.props.root.removeFromParent()
    this.props.dispose()
    this.props = new PropSet(props, this.factory)
    this.root.add(this.props.root)
    props.forEach((prop, index) => {
      placeProp(prop, this.pose.position, this.pose.quaternion)
      this.props.place(index, this.pose)
    })
    this.collectMeshes()
    this.applyFinish()
    this.startPhysics()
  }

  /** The load finish shows everything in one plain color, like a drawing. */
  setFinish(finish: Finish, plainColor: string): void {
    this.finish = finish
    this.plain.color.set(plainColor)
    this.applyFinish()
  }

  step(dt: number): void {
    if (!this.physics) {
      return
    }

    this.physics.step(dt)

    for (let index = 0; index < this.props.count; index += 1) {
      this.physics.place(index, this.pose)
      this.props.place(index, this.pose)
    }
  }

  dispose(): void {
    this.disposed = true
    this.physics?.dispose()
    this.physics = null
  }

  private startPhysics(): void {
    this.physics?.dispose()
    this.physics = null
    const course = COURSES[this.course]

    if (course.props.length === 0) {
      return
    }

    if (this.rapier) {
      this.physics = new PropPhysics(this.rapier, course, this.robots, this.onImpact)
      return
    }

    // Until the engine has loaded, the props simply stand still.
    loadPhysics()
      .then((rapier) => {
        if (!this.disposed && !this.rapier) {
          this.rapier = rapier
          this.startPhysics()
        }
      })
      .catch((error: unknown) => {
        console.warn('The loose objects will not move, because the physics did not load.', error)
      })
  }

  /** Lists every mesh with its real material, which the load finish hides. */
  private collectMeshes(): void {
    for (const { mesh, printed } of this.meshes) {
      mesh.material = printed
    }

    this.meshes = []
    this.root.traverse((object) => {
      if (object instanceof Mesh) {
        this.meshes.push({ mesh: object, printed: object.material })
      }
    })
  }

  private applyFinish(): void {
    for (const { mesh, printed } of this.meshes) {
      mesh.material = this.finish === 'load' ? this.plain : printed
    }
  }
}
