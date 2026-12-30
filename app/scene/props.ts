import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  MeshStandardMaterial,
  Object3D,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from 'three'
import type { BufferGeometry, Material } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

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
  TENNIS_BALL_RADIUS,
  TIRE,
} from '~/sim/courses'
import type { PropKind, PropSpec } from '~/sim/courses'

import { drawOnCanvas } from './canvas-texture'
import { box, polygon } from './shapes'

interface Piece {
  readonly geometry: BufferGeometry
  readonly material: Material
  /** Clear things draw after what is inside of them. */
  readonly layer?: number
}

/** Joins shapes of one material, so they draw in one call. */
function join(...shapes: BufferGeometry[]): BufferGeometry {
  const flat = shapes.map((shape) => (shape.index ? shape.toNonIndexed() : shape))
  flat.forEach((shape) => shape.clearGroups())

  return mergeGeometries(flat)
}

const BEACH_COLORS = ['#e8553a', '#f6f1e6', '#2f8fc4', '#f6f1e6', '#f2b63a', '#f6f1e6'] as const
const CUBE_COLORS = ['#d9573f', '#e6a72f', '#3f8f6b', '#3a77b5', '#8a5fae'] as const
const CUBE_LETTERS = 'HEXAPOD'

function tennisBall(): Piece[] {
  const map = drawOnCanvas(512, 256, (context) => {
    context.fillStyle = '#cfe03a'
    context.fillRect(0, 0, 512, 256)
    context.lineWidth = 9
    context.strokeStyle = '#f4f5ea'
    context.beginPath()

    // One wavy line around the ball gives the seam its shape.
    for (let x = -8; x <= 520; x += 8) {
      context.lineTo(x, 128 + Math.sin((x / 512) * Math.PI * 4) * 62)
    }

    context.stroke()
  })

  return [
    {
      geometry: new SphereGeometry(TENNIS_BALL_RADIUS, 36, 24),
      material: new MeshStandardMaterial({ map, roughness: 0.95 }),
    },
  ]
}

function beachBall(): Piece[] {
  const map = drawOnCanvas(512, 256, (context) => {
    const width = 512 / BEACH_COLORS.length

    BEACH_COLORS.forEach((color, index) => {
      context.fillStyle = color
      context.fillRect(index * width, 0, width + 1, 256)
    })

    context.fillStyle = '#f6f1e6'
    context.fillRect(0, 0, 512, 14)
    context.fillRect(0, 242, 512, 14)
  })

  return [
    {
      geometry: new SphereGeometry(BEACH_BALL_RADIUS, 52, 34),
      material: new MeshStandardMaterial({ map, roughness: 0.28 }),
    },
  ]
}

/** A wooden toy block with a painted frame and a letter on every side. */
function cube(variant: number): Piece[] {
  const color = CUBE_COLORS[variant % CUBE_COLORS.length] ?? '#d9573f'
  const letter = CUBE_LETTERS[variant % CUBE_LETTERS.length] ?? 'H'
  const map = drawOnCanvas(256, 256, (context) => {
    context.fillStyle = '#e7c794'
    context.fillRect(0, 0, 256, 256)
    context.strokeStyle = '#c79a5f'
    context.lineWidth = 2

    for (let y = 9; y < 256; y += 17) {
      context.beginPath()
      context.moveTo(0, y)
      context.bezierCurveTo(80, y + 6, 170, y - 6, 256, y + 2)
      context.stroke()
    }

    context.strokeStyle = color
    context.lineWidth = 20
    context.strokeRect(20, 20, 216, 216)
    context.fillStyle = color
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = '700 150px "Figtree Variable", sans-serif'
    context.fillText(letter, 128, 138)
  })

  return [
    {
      geometry: box(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE, 0.28),
      material: new MeshStandardMaterial({ map, roughness: 0.55 }),
    },
  ]
}

function cone(): Piece[] {
  const { radius, base, height } = CONE
  const bottom = -height / 2
  const tip = 0.7
  const radiusAt = (y: number) => radius + ((tip - radius) * (y - 0.8)) / (height - 0.8)
  const orange = new MeshStandardMaterial({ color: '#f0641e', roughness: 0.5 })
  const white = new MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.4 })

  const body = new LatheGeometry(
    [
      new Vector2(radius, 0.8),
      new Vector2(tip, height - 0.15),
      new Vector2(tip - 0.2, height),
      new Vector2(0, height),
    ],
    36,
  ).translate(0, bottom, 0)
  const band = new CylinderGeometry(radiusAt(7) + 0.04, radiusAt(4.6) + 0.04, 2.4, 36, 1, true)

  return [
    { geometry: body, material: orange },
    { geometry: band.translate(0, bottom + 5.8, 0), material: white },
    { geometry: box(base, 0.8, base, 0.3).translate(0, bottom + 0.4, 0), material: orange },
  ]
}

function can(): Piece[] {
  const { radius, height } = CAN
  const map = drawOnCanvas(1024, 512, (context) => {
    context.fillStyle = '#1f7a6d'
    context.fillRect(0, 0, 1024, 512)
    context.fillStyle = '#f2b63a'
    context.fillRect(0, 340, 1024, 40)
    context.fillStyle = '#f7f2e4'
    context.fillRect(0, 392, 1024, 10)
    context.textAlign = 'center'
    context.font = '800 120px "Figtree Variable", sans-serif'

    for (const x of [256, 768]) {
      context.fillText('VOLT', x, 230)
    }

    context.font = '600 40px "Figtree Variable", sans-serif'

    for (const x of [256, 768]) {
      context.fillText('LEMON SODA', x, 296)
    }
  })
  const steel = new MeshStandardMaterial({ color: '#d2d5d9', roughness: 0.25, metalness: 1 })
  const half = height / 2
  const ends = new LatheGeometry(
    [
      new Vector2(0, -half + 0.3),
      new Vector2(radius - 0.75, -half),
      new Vector2(radius, -half + 0.8),
      new Vector2(radius - 0.02, half - 0.9),
      new Vector2(radius - 0.55, half - 0.1),
      new Vector2(radius - 0.65, half),
      new Vector2(radius - 0.8, half - 0.25),
      new Vector2(0, half - 0.25),
    ],
    40,
  )
  const label = new CylinderGeometry(radius + 0.01, radius + 0.01, height - 1.7, 40, 1, true)
  const tab = box(1.5, 0.08, 0.9, 0.03).translate(0.5, half - 0.18, 0)

  return [
    { geometry: ends, material: steel },
    {
      geometry: label.translate(0, -0.05, 0),
      material: new MeshStandardMaterial({ map, roughness: 0.3, metalness: 0.35 }),
    },
    { geometry: tab, material: steel },
  ]
}

/** Where the dots of one half of a domino go, on a grid from -1 to 1. */
const PIPS: readonly (readonly (readonly [number, number])[])[] = [
  [[0, 0]],
  [
    [-1, -1],
    [1, 1],
  ],
  [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
]

function domino(variant: number): Piece[] {
  const { thickness, height, width } = DOMINO
  const map = drawOnCanvas(128, 256, (context) => {
    context.fillStyle = '#17171a'
    context.fillRect(0, 0, 128, 256)
    context.fillStyle = '#f3efe6'
    context.fillRect(18, 126, 92, 4)

    for (const [half, pips] of [variant % 6, (variant * 5 + 2) % 6].entries()) {
      for (const [x, y] of PIPS[pips] ?? []) {
        context.beginPath()
        context.arc(64 + x * 32, 64 + half * 128 + y * 32, 11, 0, Math.PI * 2)
        context.fill()
      }
    }
  })
  const geometry = new BoxGeometry(thickness, height, width)
  geometry.clearGroups()
  const uv = geometry.getAttribute('uv')

  // The first two sides show the dots. The rest use a plain corner of the picture.
  for (let index = 8; index < uv.count; index += 1) {
    uv.setXY(index, 0.02, 0.02)
  }

  return [{ geometry, material: new MeshStandardMaterial({ map, roughness: 0.3 }) }]
}

/** A clear bottle. Variant 1 has lost its cap and its water. */
function bottle(variant: number): Piece[] {
  const { radius, height } = BOTTLE
  const bottom = -height / 2
  const isFull = variant === 0
  const wall: Vector2[] = [
    new Vector2(0, 0.7),
    new Vector2(radius * 0.55, 0.1),
    new Vector2(radius - 0.3, 0),
    new Vector2(radius, 0.6),
  ]

  // Ribs make thin plastic stiff.
  for (let rib = 0; rib < 5; rib += 1) {
    const y = 1.6 + rib * 0.9
    wall.push(new Vector2(radius, y), new Vector2(radius - 0.22, y + 0.45))
  }

  wall.push(
    new Vector2(radius, 6.6),
    new Vector2(radius, 13.4),
    new Vector2(radius - 0.25, 13.9),
    new Vector2(radius, 14.4),
    new Vector2(radius * 0.86, 16),
    new Vector2(1.35, 18),
    new Vector2(1.25, 18.4),
    new Vector2(1.65, 18.6),
    new Vector2(1.25, 18.8),
    new Vector2(1.2, height - 0.2),
  )

  const map = drawOnCanvas(512, 192, (context) => {
    context.fillStyle = '#1d6fb0'
    context.fillRect(0, 0, 512, 192)

    for (const [color, base] of [
      ['#4fa3d8', 132],
      ['#dff1fa', 156],
    ] as const) {
      context.fillStyle = color
      context.beginPath()
      context.moveTo(0, 192)

      for (let x = 0; x <= 512; x += 8) {
        context.lineTo(x, base + Math.sin((x / 512) * Math.PI * 8) * 9)
      }

      context.lineTo(512, 192)
      context.fill()
    }

    context.fillStyle = '#ffffff'
    context.textAlign = 'center'
    context.font = '800 74px "Figtree Variable", sans-serif'
    context.fillText('AQUA', 128, 96)
    context.fillText('AQUA', 384, 96)
  })

  const label = new CylinderGeometry(radius + 0.03, radius + 0.03, 5.6, 40, 1, true)
  const pieces: Piece[] = [
    {
      geometry: new LatheGeometry(wall, 40).translate(0, bottom, 0),
      material: new MeshStandardMaterial({
        color: '#dcecf2',
        roughness: 0.06,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
      layer: 2,
    },
    {
      geometry: label.translate(0, bottom + 9.8, 0),
      material: new MeshStandardMaterial({ map, roughness: 0.35 }),
    },
  ]

  if (isFull) {
    const water = new LatheGeometry(
      [
        new Vector2(0, 0.8),
        new Vector2(radius - 0.45, 0.3),
        new Vector2(radius - 0.4, 14.4),
        new Vector2(radius * 0.72, 16),
        new Vector2(0, 16),
      ],
      32,
    )
    const cap = new CylinderGeometry(1.55, 1.6, 1.7, 24)
    const ring = new CylinderGeometry(1.62, 1.62, 0.3, 24).translate(0, -0.95, 0)
    pieces.push(
      {
        geometry: water.translate(0, bottom, 0),
        material: new MeshStandardMaterial({
          color: '#8cc4de',
          roughness: 0.05,
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
        }),
        layer: 1,
      },
      {
        geometry: join(cap, ring).translate(0, bottom + height - 0.85, 0),
        material: new MeshStandardMaterial({ color: '#1d6fb0', roughness: 0.4 }),
      },
    )
  }

  return pieces
}

/** A paper cup, upside down. */
function cup(): Piece[] {
  const { radius, foot, height } = CUP
  const map = drawOnCanvas(512, 256, (context) => {
    context.fillStyle = '#f7f2e6'
    context.fillRect(0, 0, 512, 256)

    for (let stripe = 0; stripe < 12; stripe += 1) {
      context.fillStyle = '#d9482f'
      context.fillRect(stripe * 42.67, 0, 21, 256)
    }

    context.fillStyle = '#f7f2e6'
    context.fillRect(0, 88, 512, 74)
    context.fillStyle = '#d9482f'
    context.beginPath()

    for (const x of [128, 384]) {
      context.moveTo(x + 26, 125)
      context.arc(x, 125, 26, 0, Math.PI * 2)
    }

    context.fill()
  })
  const half = height / 2
  const side = new CylinderGeometry(foot, radius - 0.15, height, 40, 1, true)
  const top = new CylinderGeometry(foot - 0.05, foot - 0.05, 0.2, 40).translate(0, half - 0.35, 0)
  const rim = new TorusGeometry(radius - 0.18, 0.2, 10, 40)

  return [
    { geometry: side, material: new MeshStandardMaterial({ map, roughness: 0.6 }) },
    {
      geometry: join(top, rim.rotateX(Math.PI / 2).translate(0, 0.2 - half, 0)),
      material: new MeshStandardMaterial({ color: '#f7f2e6', roughness: 0.6 }),
    },
  ]
}

function carton(): Piece[] {
  const { width, height } = CARTON
  const shoulder = 14.5
  const half = width / 2
  const bottom = -height / 2
  const map = drawOnCanvas(256, 512, (context) => {
    context.fillStyle = '#f5f4ef'
    context.fillRect(0, 0, 256, 512)
    context.fillStyle = '#2f7fc1'
    context.fillRect(0, 0, 256, 120)
    context.fillStyle = '#7cb342'
    context.beginPath()
    context.ellipse(90, 540, 210, 120, 0, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#8bc34a'
    context.beginPath()
    context.ellipse(230, 560, 170, 110, 0, 0, Math.PI * 2)
    context.fill()
    context.textAlign = 'center'
    context.fillStyle = '#f5f4ef'
    context.font = '800 78px "Figtree Variable", sans-serif'
    context.fillText('MILK', 128, 90)
    context.fillStyle = '#23303a'
    context.beginPath()
    context.ellipse(128, 262, 62, 50, 0.2, 0, Math.PI * 2)
    context.ellipse(66, 330, 24, 18, 0, 0, Math.PI * 2)
    context.ellipse(196, 344, 30, 20, -0.3, 0, Math.PI * 2)
    context.fill()
  })
  const roof = polygon(new Shape(), [
    new Vector2(-half, shoulder),
    new Vector2(half, shoulder),
    new Vector2(0.35, height - 1.6),
    new Vector2(0.35, height),
    new Vector2(-0.35, height),
    new Vector2(-0.35, height - 1.6),
  ])
  const gable = new ExtrudeGeometry(roof, { depth: width, bevelEnabled: false })
  const cap = new CylinderGeometry(1.35, 1.35, 1, 22).rotateZ(-Math.PI / 5.2)
  const body = new BoxGeometry(width, shoulder, width)
  body.clearGroups()

  return [
    {
      geometry: body.translate(0, bottom + shoulder / 2, 0),
      material: new MeshStandardMaterial({ map, roughness: 0.5 }),
    },
    {
      geometry: join(gable.translate(0, bottom, -half)),
      material: new MeshStandardMaterial({ color: '#f5f4ef', roughness: 0.5 }),
    },
    {
      geometry: cap.translate(2.1, bottom + 16.5, 0),
      material: new MeshStandardMaterial({ color: '#d9482f', roughness: 0.4 }),
    },
  ]
}

const FRUIT_COLORS = ['#c42e26', '#8db33a', '#ef8a1d'] as const

/** Red apples, green apples and oranges. */
function fruit(variant: number): Piece[] {
  const color = FRUIT_COLORS[variant % FRUIT_COLORS.length] ?? '#c42e26'
  const isOrange = variant === 2
  const outline: Vector2[] = []

  for (let step = 0; step <= 28; step += 1) {
    const angle = (step / 28) * Math.PI
    const shape = isOrange ? 1 : 1 - Math.cos(angle) * 0.07
    const x = Math.sin(angle) * FRUIT_RADIUS * shape
    const dent = isOrange ? 0.1 : step > 14 ? 1.1 : 0.6
    const y = -Math.cos(angle) * FRUIT_RADIUS
    outline.push(new Vector2(x, y + Math.sign(Math.cos(angle)) * dent * Math.exp(-x * x * 0.7)))
  }

  const pieces: Piece[] = [
    {
      geometry: new LatheGeometry(outline, 40),
      material: new MeshStandardMaterial({ color, roughness: isOrange ? 0.6 : 0.28 }),
    },
  ]
  const top = FRUIT_RADIUS - (isOrange ? 0.1 : 1.1)

  if (isOrange) {
    pieces.push({
      geometry: new CylinderGeometry(0.4, 0.5, 0.2, 8).translate(0, top, 0),
      material: new MeshStandardMaterial({ color: '#5d6b2c', roughness: 0.8 }),
    })
    return pieces
  }

  const stem = new CylinderGeometry(0.16, 0.12, 1.9, 8).rotateZ(-0.2).translate(0.15, top + 0.8, 0)
  const leaf = new SphereGeometry(1, 16, 10)
    .scale(1.3, 0.12, 0.6)
    .rotateZ(0.35)
    .translate(1.5, top + 1.3, 0)
  pieces.push(
    { geometry: stem, material: new MeshStandardMaterial({ color: '#5a3c20', roughness: 0.9 }) },
    { geometry: leaf, material: new MeshStandardMaterial({ color: '#4f8a35', roughness: 0.6 }) },
  )

  return pieces
}

/** A rubber duck that looks along +x. */
function duck(): Piece[] {
  const { length, width, height } = DUCK
  const bottom = -height / 2
  const ball = (radiusX: number, radiusY: number, radiusZ: number) =>
    new SphereGeometry(1, 32, 22).scale(radiusX, radiusY, radiusZ)

  const body = ball(length * 0.45, 2.15, width / 2).translate(-0.3, bottom + 2.1, 0)
  const head = ball(1.95, 1.9, 1.85).translate(1.5, bottom + 4.9, 0)
  const tail = new ConeGeometry(1.2, 2.4, 20).rotateZ(0.9).translate(-3.3, bottom + 3.3, 0)
  const wings = [-1, 1].map((side) =>
    ball(1.75, 1.05, 0.5)
      .rotateY(side * 0.18)
      .translate(-0.7, bottom + 2.5, side * (width / 2 - 0.15)),
  )
  const bill = join(
    ball(1.05, 0.28, 0.95).translate(3.5, bottom + 4.75, 0),
    ball(0.85, 0.22, 0.75).translate(3.35, bottom + 4.4, 0),
  )
  const eyes = [-1, 1].map((side) =>
    ball(0.3, 0.36, 0.3).translate(2.75, bottom + 5.6, side * 1.22),
  )

  return [
    {
      geometry: join(body, head, tail, ...wings),
      material: new MeshStandardMaterial({ color: '#f7c81e', roughness: 0.32 }),
    },
    { geometry: bill, material: new MeshStandardMaterial({ color: '#e8701a', roughness: 0.4 }) },
    {
      geometry: join(...eyes),
      material: new MeshStandardMaterial({ color: '#141416', roughness: 0.15 }),
    },
  ]
}

const BARREL_COLORS = ['#2a6fa3', '#d3602b', '#3d7a4c'] as const

function barrel(variant: number): Piece[] {
  const { radius, height } = BARREL
  const half = height / 2
  const outline = [new Vector2(0, 0.5 - half), new Vector2(radius - 0.5, 0.5 - half)]
  outline.push(new Vector2(radius - 0.4, -half), new Vector2(radius, 0.4 - half))

  // Two rings stand out where the barrel rolls.
  for (const y of [-height / 6, height / 6]) {
    outline.push(
      new Vector2(radius - 0.3, y - 0.8),
      new Vector2(radius, y),
      new Vector2(radius - 0.3, y + 0.8),
    )
  }

  outline.push(
    new Vector2(radius, half - 0.4),
    new Vector2(radius - 0.4, half),
    new Vector2(radius - 0.6, half - 0.5),
    new Vector2(0, half - 0.5),
  )
  const plugs = join(
    new CylinderGeometry(1, 1, 0.4, 20).translate(radius * 0.55, half - 0.35, 0),
    new CylinderGeometry(0.55, 0.55, 0.4, 16).translate(-radius * 0.55, half - 0.35, 0),
  )

  return [
    {
      geometry: new LatheGeometry(outline, 44),
      material: new MeshStandardMaterial({
        color: BARREL_COLORS[variant % BARREL_COLORS.length],
        roughness: 0.38,
        metalness: 0.35,
      }),
    },
    {
      geometry: plugs,
      material: new MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.3, metalness: 1 }),
    },
  ]
}

/** A small tire that lies flat until something hits it. */
function tire(): Piece[] {
  const { radius, hole, width } = TIRE
  const tube = (radius - hole) / 2
  const ring = new TorusGeometry(hole + tube, tube, 16, 44)
    .rotateX(Math.PI / 2)
    .scale(1, width / 2 / tube, 1)
  const blocks = Array.from({ length: 48 }, (_, index) => {
    const side = index % 2 === 0 ? 1 : -1
    return box(0.45, width * 0.42, 0.7, 0.1)
      .rotateX(side * 0.35)
      .translate(radius - 0.12, side * width * 0.18, 0)
      .rotateY((index / 48) * Math.PI * 2)
  })
  const line = new TorusGeometry(hole + tube * 0.9, 0.14, 6, 44).rotateX(Math.PI / 2)

  return [
    {
      geometry: join(ring, ...blocks),
      material: new MeshStandardMaterial({ color: '#232326', roughness: 0.9 }),
    },
    {
      geometry: join(line.clone().translate(0, width / 2, 0), line.translate(0, -width / 2, 0)),
      material: new MeshStandardMaterial({ color: '#e9e4d8', roughness: 0.7 }),
    },
  ]
}

const VARIANTS: Readonly<Record<PropKind, number>> = {
  tennisBall: 1,
  beachBall: 1,
  cube: CUBE_COLORS.length * CUBE_LETTERS.length,
  cone: 1,
  can: 1,
  domino: 6,
  bottle: 1,
  cup: 1,
  carton: 1,
  fruit: FRUIT_COLORS.length,
  duck: 1,
  barrel: BARREL_COLORS.length,
  tire: 1,
}

const BUILDERS: Readonly<Record<PropKind, (variant: number) => Piece[]>> = {
  tennisBall,
  beachBall,
  cube,
  cone,
  can,
  domino,
  bottle,
  cup,
  carton,
  fruit,
  duck,
  barrel,
  tire,
}

function variantOf({ kind, lying }: PropSpec, index: number): number {
  return kind === 'bottle' ? Number(lying ?? false) : index % VARIANTS[kind]
}

/** Where one prop is drawn: its row in the meshes of its kind. */
interface PropSlot {
  readonly meshes: readonly InstancedMesh[]
  readonly row: number
}

/** All loose things of a course. Things that look the same draw together. */
export class PropSet {
  readonly root = new Group()

  private readonly slots: PropSlot[] = []

  constructor(props: readonly PropSpec[], factory: PropFactory) {
    const groups = new Map<string, { pieces: readonly Piece[]; members: PropSpec[] }>()
    const keys: string[] = []

    props.forEach((prop, index) => {
      const variant = variantOf(prop, index)
      const key = `${prop.kind}-${variant}`
      const group = groups.get(key)
      keys.push(key)

      if (group) {
        group.members.push(prop)
      } else {
        groups.set(key, { pieces: factory.pieces(prop.kind, variant), members: [prop] })
      }
    })

    const built = new Map<string, { meshes: readonly InstancedMesh[]; next: number }>()

    for (const [key, { pieces, members }] of groups) {
      const meshes = pieces.map(({ geometry, material, layer = 0 }) => {
        const mesh = new InstancedMesh(geometry, material, members.length)
        mesh.instanceMatrix.setUsage(DynamicDrawUsage)
        mesh.castShadow = layer === 0
        mesh.receiveShadow = true
        mesh.renderOrder = layer
        // The things of one kind can be far apart, and they move.
        mesh.frustumCulled = false
        return mesh
      })
      built.set(key, { meshes, next: 0 })
      this.root.add(...meshes)
    }

    for (const key of keys) {
      const group = built.get(key)

      if (group) {
        this.slots.push({ meshes: group.meshes, row: group.next })
        group.next += 1
      }
    }
  }

  get count(): number {
    return this.slots.length
  }

  /** Moves one prop to the pose of `target`. */
  place(index: number, target: Object3D): void {
    const slot = this.slots[index]
    target.updateMatrix()

    for (const mesh of slot?.meshes ?? []) {
      mesh.setMatrixAt(slot?.row ?? 0, target.matrix)
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  dispose(): void {
    for (const { meshes } of this.slots) {
      meshes.forEach((mesh) => mesh.dispose())
    }
  }
}

/** Builds the shapes of loose things and keeps them for the next course. */
export class PropFactory {
  private readonly built = new Map<string, readonly Piece[]>()

  pieces(kind: PropKind, variant: number): readonly Piece[] {
    const key = `${kind}-${variant}`
    const pieces = this.built.get(key) ?? BUILDERS[kind](variant)
    this.built.set(key, pieces)

    return pieces
  }
}
