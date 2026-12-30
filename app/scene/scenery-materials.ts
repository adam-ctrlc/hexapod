import { MeshStandardMaterial } from 'three'
import type { Texture } from 'three'

import { drawOnCanvas } from './canvas-texture'

/** The same numbers every time, so a texture never changes between visits. */
function createRandom(seed: number): () => number {
  let state = seed

  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0
    return state / 4_294_967_296
  }
}

/** Long wavy fibers on a base color. The pattern repeats in both directions. */
function woodTexture(base: string, grain: string, seed: number): Texture {
  return drawOnCanvas(512, 512, (context) => {
    const random = createRandom(seed)
    context.fillStyle = base
    context.fillRect(0, 0, 512, 512)
    context.strokeStyle = grain

    for (let fiber = 0; fiber < 170; fiber += 1) {
      const y = random() * 512
      const waves = 1 + Math.floor(random() * 2)
      const height = 2 + random() * 7
      const shift = random() * Math.PI * 2
      context.globalAlpha = 0.06 + random() * 0.2
      context.lineWidth = 0.6 + random() * 2.4
      context.beginPath()

      for (let x = 0; x <= 512; x += 16) {
        context.lineTo(x, y + Math.sin((x / 512) * Math.PI * 2 * waves + shift) * height)
      }

      context.stroke()
    }

    context.globalAlpha = 1
  })
}

/** Thin layers of light and dark wood, as seen on the cut edge of plywood. */
function plywoodEdge(): Texture {
  return drawOnCanvas(64, 256, (context) => {
    const random = createRandom(5)

    for (let layer = 0; layer < 16; layer += 1) {
      context.fillStyle = layer % 2 === 0 ? '#cfa877' : '#9a7146'
      context.fillRect(0, layer * 16, 64, 16)
    }

    context.fillStyle = '#5b3d22'

    for (let speck = 0; speck < 120; speck += 1) {
      context.globalAlpha = random() * 0.35
      context.fillRect(random() * 64, random() * 256, 2 + random() * 8, 1.5)
    }
  })
}

function speckled(base: string, specks: readonly string[], seed: number): Texture {
  return drawOnCanvas(256, 256, (context) => {
    const random = createRandom(seed)
    context.fillStyle = base
    context.fillRect(0, 0, 256, 256)

    for (let index = 0; index < 1400; index += 1) {
      context.globalAlpha = 0.1 + random() * 0.35
      context.fillStyle = specks[index % specks.length] ?? base
      context.fillRect(random() * 256, random() * 256, 1 + random() * 3, 1 + random() * 3)
    }
  })
}

/** Narrow maple boards that all run the same way, like on a bowling lane. */
function laneTexture(): Texture {
  return drawOnCanvas(512, 512, (context) => {
    const random = createRandom(71)
    const boards = 8
    const height = 512 / boards

    for (let board = 0; board < boards; board += 1) {
      const light = 68 + random() * 8
      context.fillStyle = `hsl(${33 + random() * 4} 52% ${light}%)`
      context.fillRect(0, board * height, 512, height)
      context.strokeStyle = '#a9743c'

      for (let fiber = 0; fiber < 14; fiber += 1) {
        const y = (board + random()) * height
        context.globalAlpha = 0.08 + random() * 0.14
        context.lineWidth = 0.6 + random() * 1.6
        context.beginPath()
        context.moveTo(0, y)
        context.lineTo(512, y)
        context.stroke()
      }

      context.globalAlpha = 0.5
      context.fillStyle = '#7d5227'
      context.fillRect(0, board * height, 512, 1.5)
      context.globalAlpha = 1
    }
  })
}

const matte = (map: Texture, roughness: number) => new MeshStandardMaterial({ map, roughness })
const plain = (color: string, roughness: number) => new MeshStandardMaterial({ color, roughness })

/** Paint on the floor is thinner than the depth buffer can tell, so it needs an offset. */
function flat(material: MeshStandardMaterial, layer: number): MeshStandardMaterial {
  material.polygonOffset = true
  material.polygonOffsetFactor = -layer
  material.polygonOffsetUnits = -layer

  return material
}

export function createSceneryMaterials() {
  return {
    plywood: matte(woodTexture('#d3ad7c', '#8a5f36', 11), 0.68),
    edge: matte(plywoodEdge(), 0.8),
    pine: matte(woodTexture('#dfbd86', '#a8773f', 23), 0.62),
    crate: matte(woodTexture('#b98a55', '#6d4722', 37), 0.74),
    crateDark: matte(woodTexture('#8a6238', '#4b2f15', 41), 0.8),
    grip: new MeshStandardMaterial({ color: '#26262a', roughness: 0.95 }),
    brickRed: matte(speckled('#a4503a', ['#7d3526', '#c4745a', '#d9b39c'], 3), 0.92),
    brickSand: matte(speckled('#b98d6c', ['#8f6647', '#d8b595', '#7a5a44'], 7), 0.92),
    brickGray: matte(speckled('#8d8a86', ['#6b6865', '#b3afa9', '#55524f'], 9), 0.92),
    cardboard: matte(speckled('#b98f60', ['#a57c4e', '#c9a175', '#94703f'], 13), 0.85),
    tape: new MeshStandardMaterial({ color: '#d9c39a', roughness: 0.3 }),
    ink: new MeshStandardMaterial({ color: '#3d2c1b', roughness: 0.8 }),
    paper: new MeshStandardMaterial({ color: '#efe6d2', roughness: 0.9 }),
    coverBlue: new MeshStandardMaterial({ color: '#2b4c7e', roughness: 0.6 }),
    coverRed: new MeshStandardMaterial({ color: '#a63a2b', roughness: 0.6 }),
    coverGreen: new MeshStandardMaterial({ color: '#3f6b4f', roughness: 0.6 }),
    metal: new MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.3, metalness: 1 }),
    labelBlue: new MeshStandardMaterial({ color: '#2f6f9f', roughness: 0.5 }),
    labelCream: new MeshStandardMaterial({ color: '#f0e8d8', roughness: 0.5 }),
    hazard: plain('#eda91c', 0.7),
    ceramic: plain('#f4f2ec', 0.16),
    ceramicBlue: plain('#3f6fa8', 0.16),
    sponge: matte(speckled('#efc53c', ['#d6a622', '#f8dc74', '#b98d18'], 17), 0.95),
    scrub: matte(speckled('#3f7d46', ['#2c5f33', '#5c9c62', '#234c29'], 19), 0.98),
    cereal: plain('#c93a2b', 0.45),
    loopOrange: plain('#ee9a2d', 0.7),
    loopGreen: plain('#7fae3c', 0.7),
    pvc: plain('#c9cdd2', 0.4),
    asphalt: flat(matte(speckled('#3c3c40', ['#2c2c30', '#56565c', '#6e6e74'], 29), 0.93), 1),
    lane: flat(matte(laneTexture(), 0.22), 1),
    paint: flat(new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 3),
  }
}

export type SceneryMaterials = ReturnType<typeof createSceneryMaterials>
export type SceneryMaterial = keyof SceneryMaterials
