import { isInSpill, SPILL_REACH } from './spills'
import type { Spill, SpillKind } from './spills'

export type BlockKind =
  | 'ramp'
  | 'platform'
  | 'plank'
  | 'brick'
  | 'crate'
  | 'box'
  | 'book'
  | 'tin'
  | 'log'
  | 'pipe'
  | 'bump'
  | 'tires'
  | 'post'
  | 'rail'
  | 'board'
  | 'rollingPin'
  | 'chopstick'
  | 'sponge'
  | 'plate'
  | 'pot'
  | 'cereal'

/**
 * How a block looks from above and from the side. A `disc` is round from above, and a `barrel`
 * lies on its side, so its top is an arc along its x axis. All others are boxes.
 */
export type BlockForm = 'box' | 'disc' | 'barrel'

/** Something fixed to the floor. Its top is flat, a slope or an arc along its own x axis. */
export interface Block {
  readonly kind: BlockKind
  readonly x: number
  readonly z: number
  /** Size along its own x axis. */
  readonly width: number
  /** Size along its own z axis. */
  readonly depth: number
  readonly height: number
  /** Height at its -x end, for ramps. The top is flat without it. */
  readonly startHeight?: number
  /** Rotation about +y in radians. */
  readonly angle?: number
  readonly form?: BlockForm
}

export interface GroundPoint {
  x: number
  z: number
}

interface PlacedBlock extends Block {
  readonly cos: number
  readonly sin: number
  readonly startHeight: number
  readonly form: BlockForm
}

/** Points checked along the path of a step. A step is at most about 14 cm long. */
const PATH_SAMPLES = 7

/** How far in front of an edge its height is measured from, in cm. */
const EDGE_PROBE = 0.5

/** Size of one square of the lookup grid, in cm. */
const CELL_SIZE = 32

/** No robot has a larger body radius than this, in cm. */
const MAX_BODY_RADIUS = 32

/** The grid has room for this many squares to each side of the middle. */
const CELL_LIMIT = 1 << 14

const EMPTY: readonly never[] = []

function clamp(value: number, limit: number): number {
  return Math.min(limit, Math.max(-limit, value))
}

function topAt(block: PlacedBlock, localX: number): number {
  const share = localX / block.width

  if (block.form === 'barrel') {
    return block.height * Math.sqrt(Math.max(0, 1 - 4 * share * share))
  }

  return block.startHeight + (block.height - block.startHeight) * (share + 0.5)
}

function cellOf(value: number): number {
  return Math.floor(value / CELL_SIZE) + CELL_LIMIT
}

/** Finds the things near a point without looking at all of them. */
class Grid<Item> {
  private readonly cells = new Map<number, Item[]>()

  /** Files an item under every square that a circle around it touches. */
  add(item: Item, x: number, z: number, reach: number): void {
    for (let column = cellOf(x - reach); column <= cellOf(x + reach); column += 1) {
      for (let row = cellOf(z - reach); row <= cellOf(z + reach); row += 1) {
        const key = column * CELL_LIMIT * 2 + row
        const cell = this.cells.get(key)

        if (cell) {
          cell.push(item)
        } else {
          this.cells.set(key, [item])
        }
      }
    }
  }

  near(x: number, z: number): readonly Item[] {
    return this.cells.get(cellOf(x) * CELL_LIMIT * 2 + cellOf(z)) ?? EMPTY
  }
}

/** The height of the ground anywhere, the puddles on it, and the walls that a robot can't pass. */
export class Terrain {
  /** Blocks by the ground they cover. */
  private readonly covers = new Grid<PlacedBlock>()
  /** Blocks by the places where a robot's body may touch them. */
  private readonly walls = new Grid<PlacedBlock>()
  private readonly spills = new Grid<Spill>()

  constructor(blocks: readonly Block[], spills: readonly Spill[] = []) {
    for (const block of blocks) {
      const placed: PlacedBlock = {
        ...block,
        cos: Math.cos(block.angle ?? 0),
        sin: Math.sin(block.angle ?? 0),
        startHeight: block.startHeight ?? block.height,
        form: block.form ?? 'box',
      }
      const reach = Math.hypot(block.width, block.depth) / 2
      this.covers.add(placed, block.x, block.z, reach)
      this.walls.add(placed, block.x, block.z, reach + MAX_BODY_RADIUS)
    }

    for (const spill of spills) {
      this.spills.add(spill, spill.x, spill.z, spill.radius * SPILL_REACH)
    }
  }

  heightAt(x: number, z: number): number {
    let height = 0

    for (const block of this.covers.near(x, z)) {
      const offsetX = x - block.x
      const offsetZ = z - block.z
      const localX = offsetX * block.cos - offsetZ * block.sin
      const localZ = offsetX * block.sin + offsetZ * block.cos
      const isInside =
        block.form === 'disc'
          ? Math.hypot(localX, localZ) <= block.width / 2
          : Math.abs(localX) <= block.width / 2 && Math.abs(localZ) <= block.depth / 2

      if (isInside) {
        height = Math.max(height, topAt(block, localX))
      }
    }

    return height
  }

  /** What is spilled on the floor here, if anything. */
  spillAt(x: number, z: number): SpillKind | null {
    for (const spill of this.spills.near(x, z)) {
      if (isInSpill(spill, x, z)) {
        return spill.kind
      }
    }

    return null
  }

  /** The highest ground on a straight line between two points. */
  highestBetween(fromX: number, fromZ: number, toX: number, toZ: number): number {
    let highest = 0

    for (let sample = 0; sample < PATH_SAMPLES; sample += 1) {
      const share = sample / (PATH_SAMPLES - 1)
      const height = this.heightAt(fromX + (toX - fromX) * share, fromZ + (toZ - fromZ) * share)
      highest = Math.max(highest, height)
    }

    return highest
  }

  /**
   * Pushes a circle out of every edge that is taller than `climb`. The edge is measured from
   * the ground in front of it, so stairs count one step at a time. `ground` is the height that
   * the robot already stands at. Changes `point` and returns true when something was in the way.
   */
  pushOut(point: GroundPoint, radius: number, ground: number, climb: number): boolean {
    let touched = false

    for (const block of this.walls.near(point.x, point.z)) {
      const offsetX = point.x - block.x
      const offsetZ = point.z - block.z
      const localX = offsetX * block.cos - offsetZ * block.sin
      const localZ = offsetX * block.sin + offsetZ * block.cos
      let nearestX = clamp(localX, block.width / 2)
      let nearestZ = clamp(localZ, block.depth / 2)

      if (block.form === 'disc') {
        const share = Math.min(1, block.width / 2 / Math.hypot(localX, localZ))
        nearestX = localX * share
        nearestZ = localZ * share
      }

      const awayX = localX - nearestX
      const awayZ = localZ - nearestZ
      const distance = Math.hypot(awayX, awayZ)

      // The side of something round is as tall as its middle.
      const top = block.form === 'barrel' ? block.height : topAt(block, nearestX)

      if (distance >= radius || distance === 0 || top - ground <= climb) {
        continue
      }

      // The direction away from the block, in the world.
      const outX = (awayX * block.cos + awayZ * block.sin) / distance
      const outZ = (awayZ * block.cos - awayX * block.sin) / distance
      const edgeX = point.x - outX * (distance - EDGE_PROBE)
      const edgeZ = point.z - outZ * (distance - EDGE_PROBE)

      if (top - this.heightAt(edgeX, edgeZ) <= climb) {
        continue
      }

      point.x += outX * (radius - distance)
      point.z += outZ * (radius - distance)
      touched = true
    }

    return touched
  }
}
