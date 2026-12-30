import { BufferAttribute, Color, Matrix4 } from 'three'
import type { BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import { SURFACE_ATTRIBUTE } from './materials'
import type { MaterialName, SurfaceName, Surfaces } from './materials'

/** Per-vertex load, from 0 to 1. The load finish turns it into a color. */
export const LOAD_ATTRIBUTE = 'aLoad'

/** Shapes smaller than this cast no shadow. Nobody would see it, and there are thousands. */
const DETAIL_RADIUS = 0.62

/**
 * One part of a robot in as few pieces as possible. The colors are stored in the shapes, so all
 * plain surfaces of all robots share one material and draw in one call.
 */
export interface PartSet {
  readonly solid: BufferGeometry | null
  /** Screws, pins and other small shapes that cast no shadow. */
  readonly detail: BufferGeometry | null
  /** Legs of chips, contacts and other parts that only show from close by. */
  readonly fine: BufferGeometry | null
  /** The servo labels, which need a texture. */
  readonly label: BufferGeometry | null
}

interface Shape {
  readonly surface: SurfaceName
  readonly geometry: BufferGeometry
}

export function move(x: number, y: number, z: number): Matrix4 {
  return new Matrix4().makeTranslation(x, y, z)
}

/** Merging needs an index on every shape, and only some shapes come with one. */
function ensureIndex(geometry: BufferGeometry): void {
  if (geometry.index) {
    return
  }

  const indices = new Uint32Array(geometry.getAttribute('position').count)

  for (let index = 0; index < indices.length; index += 1) {
    indices[index] = index
  }

  geometry.setIndex(new BufferAttribute(indices, 1))
}

/** Writes the color, the roughness, the metalness, the glow and the print lines to each vertex. */
function paint(shapes: readonly Shape[], surfaces: Surfaces): BufferGeometry | null {
  if (shapes.length === 0) {
    return null
  }

  const color = new Color()
  const geometries = shapes.map(({ surface, geometry }) => {
    const { hex, roughness, metalness = 0, glow = 0, layers = false } = surfaces[surface]
    const count = geometry.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    const settings = new Uint8Array(count * 4)
    color.set(hex)

    for (let vertex = 0; vertex < count; vertex += 1) {
      color.toArray(colors, vertex * 3)
      settings[vertex * 4] = roughness * 255
      settings[vertex * 4 + 1] = metalness * 255
      settings[vertex * 4 + 2] = glow * 255
      settings[vertex * 4 + 3] = layers ? 255 : 0
    }

    geometry.deleteAttribute('uv')
    geometry.setAttribute('color', new BufferAttribute(colors, 3))
    geometry.setAttribute(SURFACE_ATTRIBUTE, new BufferAttribute(settings, 4, true))

    return geometry
  })

  return mergeGeometries(geometries)
}

/** Collects shapes by material and merges them, to keep draw calls low. */
export class PartBuilder {
  private readonly solid: Shape[] = []
  private readonly detail: Shape[] = []
  private readonly fine: Shape[] = []
  private readonly labels: BufferGeometry[] = []

  add(material: MaterialName, geometry: BufferGeometry, placement?: Matrix4): this {
    ensureIndex(geometry)

    if (placement) {
      geometry.applyMatrix4(placement)
    }

    if (material === 'label') {
      this.labels.push(geometry)
      return this
    }

    geometry.computeBoundingSphere()
    const isSmall = (geometry.boundingSphere?.radius ?? 0) < DETAIL_RADIUS
    const group = isSmall ? this.detail : this.solid
    group.push({ surface: material, geometry })

    return this
  }

  /** Adds a shape that is only drawn when the camera is near. */
  addFine(surface: SurfaceName, geometry: BufferGeometry, placement: Matrix4): this {
    ensureIndex(geometry)
    this.fine.push({ surface, geometry: geometry.applyMatrix4(placement) })

    return this
  }

  /**
   * `loadAt` gives the load for a distance along the part's x axis. The result is enlarged by
   * `scale` at the end, so every robot can use parts drawn for a standard servo.
   */
  build(surfaces: Surfaces, loadAt: (x: number) => number, scale: number): PartSet {
    const finish = (geometry: BufferGeometry | null): BufferGeometry | null => {
      if (!geometry) {
        return null
      }

      const position = geometry.getAttribute('position')
      const loads = new Float32Array(position.count)

      for (let index = 0; index < loads.length; index += 1) {
        loads[index] = loadAt(position.getX(index))
      }

      geometry.setAttribute(LOAD_ATTRIBUTE, new BufferAttribute(loads, 1))
      geometry.scale(scale, scale, scale)

      return geometry
    }

    return {
      solid: finish(paint(this.solid, surfaces)),
      detail: finish(paint(this.detail, surfaces)),
      fine: finish(paint(this.fine, surfaces)),
      label: finish(this.labels.length > 0 ? mergeGeometries(this.labels) : null),
    }
  }
}
