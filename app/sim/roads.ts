import { CatmullRomCurve3, Vector3 } from 'three'

/** Something painted or laid flat on the floor. Robots drive over it as if it were not there. */
export interface Road {
  readonly surface: 'asphalt' | 'lane'
  /** x and z of the points that its middle line runs through. */
  readonly points: Float32Array
  readonly width: number
  /** The last point leads back to the first one. */
  readonly closed: boolean
}

/** Distance between two points of a smooth middle line, in cm. */
const SAMPLE_LENGTH = 6

/** The smooth middle line of a road, as x and z of evenly spaced points. */
export function roadLine({ points, closed }: Road): Float32Array {
  const corners: Vector3[] = []

  for (let index = 0; index < points.length; index += 2) {
    corners.push(new Vector3(points[index], 0, points[index + 1]))
  }

  const curve = new CatmullRomCurve3(corners, closed, 'centripetal')
  curve.arcLengthDivisions = 600
  const count = Math.ceil(curve.getLength() / SAMPLE_LENGTH)
  const line = new Float32Array((count + 1) * 2)

  curve.getSpacedPoints(count).forEach(({ x, z }, index) => {
    line[index * 2] = x
    line[index * 2 + 1] = z
  })

  return line
}
