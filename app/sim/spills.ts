export type SpillKind = 'water' | 'juice' | 'milk' | 'oil'

/** A puddle on the floor. */
export interface Spill {
  readonly kind: SpillKind
  readonly x: number
  readonly z: number
  /** Average distance from the middle to the edge, in cm. */
  readonly radius: number
}

/** How well a foot holds on in a puddle. A dry floor is 1. */
export const SPILL_GRIP: Readonly<Record<SpillKind, number>> = {
  water: 0.42,
  juice: 0.5,
  milk: 0.42,
  oil: 0.24,
}

/** The edge never reaches further than this many times the radius. */
export const SPILL_REACH = 1.33

/** Distance from the middle to the wavy edge, seen along an angle in radians. */
export function spillEdge({ x, z, radius }: Spill, angle: number): number {
  // The place decides the shape, so no two puddles look the same.
  const seed = x * 0.37 + z * 0.61
  const waves =
    0.16 * Math.sin(angle * 2 + seed) +
    0.11 * Math.sin(angle * 3 + seed * 2.1) +
    0.06 * Math.sin(angle * 5 + seed * 3.7)

  return radius * (1 + waves)
}

export function isInSpill(spill: Spill, x: number, z: number): boolean {
  const offsetX = x - spill.x
  const offsetZ = z - spill.z
  const distance = Math.hypot(offsetX, offsetZ)

  if (distance >= spill.radius * SPILL_REACH) {
    return false
  }

  return distance < spillEdge(spill, Math.atan2(offsetZ, offsetX))
}
