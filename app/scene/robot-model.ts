import {
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  Sphere,
  Vector2,
  Vector3,
} from 'three'
import type { BufferGeometry, Material, Object3D } from 'three'

import type { RobotSim } from '~/sim/robot-sim'
import type { LegMount, RobotSpec } from '~/sim/robots'

import { CableBundle } from './cables'
import type { Cables, MovingPart, RobotDesign } from './designs/design'
import { createLimb } from './limbs'
import type { Limb } from './limbs'
import {
  createFaceMaterial,
  createLabelMaterial,
  createLoadMaterials,
  createSurfaces,
  SHIFT_ATTRIBUTE,
} from './materials'
import type { Surfaces } from './materials'
import type { PartSet } from './part-builder'

/** `printed` shows the real colors. `load` colors each part by its load. */
export type Finish = 'printed' | 'load'

interface FinishedMesh {
  readonly mesh: Mesh
  readonly printed: Material
  readonly load: Material
}

/** The same joint of every leg, drawn in one call. */
interface JointMeshes {
  readonly joints: readonly Object3D[]
  readonly meshes: readonly InstancedMesh[]
}

/** A cable point that rides on a leg segment. `point` is updated in the body frame. */
interface CableAnchor {
  readonly segment: Object3D
  readonly local: Vector3
  readonly point: Vector3
}

/** How far a leg's color moves for a change in its share of the weight. */
const LOAD_SENSITIVITY = 0.62

/** Further away than this, a screw covers less than two pixels. */
const DETAIL_DISTANCE = 135

/** From here on, the legs of chips and the contacts in sockets show. */
const FINE_DISTANCE = 72

/** How far a tail swings to each side, in radians. */
const WAG_ANGLE = 0.55

/** The robot fits in a sphere of its body radius times this, also with stretched legs. */
const BOUNDS_MARGIN = 1.9

export class RobotModel {
  readonly root = new Group()

  /** Moves with the body. The legs hang on it but are drawn from `root`. */
  private readonly body = new Group()
  private readonly electronics = new Group()
  private readonly movingParts: readonly { readonly group: Group; readonly part: MovingPart }[]

  private readonly surfaces: Surfaces
  private readonly label: Material
  private readonly load: ReturnType<typeof createLoadMaterials>
  private readonly meshes: FinishedMesh[] = []
  private readonly details: Mesh[] = []
  private readonly fineParts: Mesh[] = []
  private readonly limbs: readonly Limb[]
  private readonly jointMeshes: readonly JointMeshes[]
  private readonly shifts: InstancedBufferAttribute
  private readonly bounds: Sphere

  private readonly anchors: CableAnchor[] = []
  private readonly cables: CableBundle | null
  private time = 0

  constructor(
    private readonly spec: RobotSpec,
    private readonly design: RobotDesign,
    private readonly solid: Material,
  ) {
    const { body: size, bodyRadius, mounts, partScale } = spec
    const extent = size
      ? new Vector2(size.length / 2, size.width / 2 + 1)
      : new Vector2(
          Math.max(...mounts.map(({ x }) => Math.abs(x))) + 1,
          Math.max(...mounts.map(({ z }) => Math.abs(z))) + 1,
        )
    const { palette } = design

    this.surfaces = createSurfaces(palette)
    this.label = palette.label
      ? createLabelMaterial(palette.label.color, palette.label.name)
      : solid
    this.load = createLoadMaterials(extent)
    this.shifts = new InstancedBufferAttribute(new Float32Array(mounts.length), 1)
    this.bounds = new Sphere(new Vector3(), bodyRadius * BOUNDS_MARGIN)

    const chassis = design.buildChassis(spec).build(this.surfaces, () => 0, partScale)
    const electronics = design.buildElectronics(spec).build(this.surfaces, () => 0, partScale)
    this.addParts(this.body, chassis)
    this.addParts(this.electronics, electronics)
    this.addFaces()
    this.movingParts = (design.buildMovingParts?.(spec) ?? []).map((part) =>
      this.addMovingPart(part),
    )

    const parts = design.buildLimb(spec)
    this.limbs = mounts.map((mount) => createLimb(spec, mount, parts.length))
    this.jointMeshes = parts.map(({ builder, loadAt }, index) => ({
      joints: this.limbs.flatMap(({ joints }) => joints[index] ?? []),
      meshes: this.createJointMeshes(builder.build(this.surfaces, loadAt, partScale)),
    }))

    this.cables = design.cables ? this.createCables(design.cables) : null

    if (this.cables) {
      this.electronics.add(this.cables.mesh)
    }

    this.body.add(this.electronics, ...this.limbs.map((limb) => limb.root))
    this.root.add(this.body, ...this.jointMeshes.flatMap(({ meshes }) => meshes))
  }

  /** True when a part moves by itself, so the scene must be drawn even if the robot rests. */
  get animates(): boolean {
    return this.movingParts.length > 0 && this.electronics.visible
  }

  /** Hides what is too small to see from `distance`, in cm. */
  showDetails(distance: number): void {
    const isNear = distance < DETAIL_DISTANCE
    const isClose = distance < FINE_DISTANCE

    for (const mesh of this.details) {
      mesh.visible = isNear
    }

    for (const mesh of this.fineParts) {
      mesh.visible = isClose
    }

    if (this.cables) {
      this.cables.mesh.castShadow = isNear
      this.cables.setFine(isClose)
    }
  }

  setFinish(finish: Finish): void {
    this.electronics.visible = finish === 'printed'

    for (const { mesh, printed, load } of this.meshes) {
      mesh.material = finish === 'printed' ? printed : load
    }
  }

  animate(dt: number): void {
    this.time += dt

    for (const { group, part } of this.movingParts) {
      const { motion, speed, angle = WAG_ANGLE } = part
      const turn = this.time * speed
      group.rotation.y = motion === 'spin' ? -turn : Math.sin(turn) * angle
    }
  }

  /** Copies the pose of the simulation. */
  update(sim: RobotSim): void {
    this.body.position.copy(sim.position)
    this.body.quaternion.copy(sim.quaternion)
    this.bounds.center.copy(sim.position)

    const evenShare = 1 / sim.legs.length
    let lifted = 0

    sim.legs.forEach((leg, index) => {
      this.limbs[index]?.pose(leg)
      this.shifts.setX(index, (leg.load - evenShare) * LOAD_SENSITIVITY)
      lifted += Math.max(0, evenShare - leg.load)
    })

    this.shifts.needsUpdate = true
    // Fewer legs on the floor bend the chassis more.
    this.load.chassis.shift.value = lifted * 0.12
    this.body.updateMatrixWorld()

    for (const { joints, meshes } of this.jointMeshes) {
      for (const mesh of meshes) {
        joints.forEach((joint, index) => mesh.setMatrixAt(index, joint.matrixWorld))
        mesh.instanceMatrix.needsUpdate = true
      }
    }

    this.updateCables()
  }

  private updateCables(): void {
    if (!this.cables || !this.electronics.visible) {
      return
    }

    for (const { segment, local, point } of this.anchors) {
      point.copy(local).applyMatrix4(segment.matrixWorld)
      this.body.worldToLocal(point)
    }

    this.cables.update()
  }

  private addParts(parent: Group, { solid, detail, fine, label }: PartSet): void {
    const add = (geometry: BufferGeometry | null, printed: Material, layer?: Mesh[]): void => {
      if (geometry) {
        const mesh = new Mesh(geometry, printed)
        mesh.castShadow = !layer
        mesh.receiveShadow = true
        parent.add(mesh)
        this.meshes.push({ mesh, printed, load: this.load.chassis })
        layer?.push(mesh)
      }
    }

    add(solid, this.solid)
    add(detail, this.solid, this.details)
    add(fine, this.solid, this.fineParts)
    add(label, this.label, this.details)
  }

  /** One mesh for the same part of all legs. */
  private createJointMeshes({ solid, detail, fine, label }: PartSet): InstancedMesh[] {
    const create = (
      geometry: BufferGeometry | null,
      printed: Material,
      layer?: Mesh[],
    ): InstancedMesh[] => {
      if (!geometry) {
        return []
      }

      geometry.setAttribute(SHIFT_ATTRIBUTE, this.shifts)
      const mesh = new InstancedMesh(geometry, printed, this.spec.mounts.length)
      mesh.castShadow = !layer
      mesh.receiveShadow = true
      // The legs move all the time, so a fixed size around the body is cheaper to keep up.
      mesh.boundingSphere = this.bounds
      this.meshes.push({ mesh, printed, load: this.load.legs })
      layer?.push(mesh)

      return [mesh]
    }

    return [
      ...create(solid, this.solid),
      ...create(detail, this.solid, this.details),
      ...create(fine, this.solid, this.fineParts),
      ...create(label, this.label, this.details),
    ]
  }

  /** Circuit boards and stickers. */
  private addFaces(): void {
    const scale = this.spec.partScale

    for (const face of this.design.faces ?? []) {
      const geometry = face.createGeometry().applyMatrix4(face.at).scale(scale, scale, scale)
      const mesh = new Mesh(geometry, createFaceMaterial(face))
      mesh.receiveShadow = true
      this.electronics.add(mesh)
    }
  }

  private addMovingPart(part: MovingPart): { group: Group; part: MovingPart } {
    const group = new Group()
    this.addParts(
      group,
      part.builder.build(this.surfaces, () => 0, this.spec.partScale),
    )
    group.position.copy(part.position)
    this.electronics.add(group)

    return { group, part }
  }

  private createCables(cables: Cables): CableBundle {
    const routes = this.spec.mounts.flatMap((mount, index) => {
      const limb = this.limbs[index]
      return limb ? this.routeCables(cables, mount, limb) : []
    })

    return new CableBundle(routes, cables.strands, this.spec.partScale)
  }

  /** Three cables per leg, from the electronics out to each servo. */
  private routeCables(cables: Cables, mount: LegMount, { joints }: Limb): Vector3[][] {
    const [coxa, femur, tibia] = joints

    if (!coxa || !femur || !tibia) {
      return []
    }

    const scale = this.spec.partScale
    const cos = Math.cos(mount.angle)
    const sin = Math.sin(mount.angle)

    const onDeck = (inset: number, height: number, sideways: number): Vector3 =>
      new Vector3(
        mount.x + (sideways * sin - inset * cos) * scale,
        height * scale,
        mount.z + (sideways * cos + inset * sin) * scale,
      )

    const ride = (segment: Object3D, x: number, y: number, z: number): Vector3 => {
      const point = new Vector3()
      this.anchors.push({ segment, local: new Vector3(x, y, z).multiplyScalar(scale), point })
      return point
    }

    const start = (slot: number): Vector3[] =>
      cables.startCable(mount, slot, scale).map((point) => point.multiplyScalar(scale))

    const hip = [
      ...start(0),
      onDeck(4.3, 2.8, 0.2),
      onDeck(3, 2.75, 0.1),
      onDeck(2, 2.45, 0.1),
      onDeck(1.9, 1.8, 0.1),
    ]
    const thigh = [
      ...start(-1),
      onDeck(3.6, 2.85, -0.85),
      ride(coxa, 0.2, 3.5, -1.5),
      ride(coxa, 3, 3.6, -1.1),
      ride(femur, 1.6, 2.5, -0.5),
      ride(femur, 2.6, 1.1, -0.4),
    ]
    const knee = [
      ...start(1),
      onDeck(3.6, 2.9, 0.95),
      ride(coxa, 0.3, 3.6, 1.45),
      ride(coxa, 3.1, 4.3, 0.9),
      ride(femur, 4.6, 2.9, 0.5),
      ride(tibia, -2.9, 0.9, 0.3),
      ride(tibia, -2.3, -0.5, 0.2),
      ride(tibia, -0.9, -0.5, 0.1),
    ]

    return [hip, thigh, knee]
  }
}
