import {
  Color,
  DataTexture,
  LinearFilter,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector2,
} from 'three'

import { drawOnCanvas } from './canvas-texture'
import type { Face } from './circuit-board'
import { LOAD_STOPS } from './load-ramp'

/** Roughness, metalness, glow and print lines of every vertex, each from 0 to 1. */
export const SURFACE_ATTRIBUTE = 'aSurface'

/** How a plain surface looks. All values from 0 to 1. */
export interface Surface {
  readonly hex: string
  readonly roughness: number
  readonly metalness?: number
  readonly glow?: number
  /** Shows the fine lines between the layers of a 3D print. */
  readonly layers?: boolean
}

/** The colors that make each robot look different. */
export interface Palette {
  readonly print: string
  readonly accent: string
  readonly servo: string
  readonly battery: string
  readonly shell: string
  /** The label on the servos, for robots that show theirs. */
  readonly label?: { readonly color: string; readonly name: string }
}

/** Metal, boards and wires that look the same on every robot. */
const SHARED_SURFACES = {
  steel: { hex: '#d5d7da', roughness: 0.28, metalness: 1 },
  gold: { hex: '#e2b04a', roughness: 0.25, metalness: 1 },
  copper: { hex: '#c9713a', roughness: 0.3, metalness: 0.9 },
  rubber: { hex: '#141415', roughness: 0.92 },
  plastic: { hex: '#0b0b0c', roughness: 0.45 },
  board: { hex: '#0c4a94', roughness: 0.42 },
  boardGreen: { hex: '#17734a', roughness: 0.45 },
  boardPurple: { hex: '#43237a', roughness: 0.42 },
  pins: { hex: '#d9c79c', roughness: 0.6 },
  capacitor: { hex: '#b9bec6', roughness: 0.3, metalness: 0.8 },
  cell: { hex: '#2a9d8f', roughness: 0.35 },
  connector: { hex: '#d8a32a', roughness: 0.5 },
  lens: { hex: '#101626', roughness: 0.08 },
  spot: { hex: '#121214', roughness: 0.3 },
  wireRed: { hex: '#c22a1c', roughness: 0.45 },
  wireBlack: { hex: '#19191b', roughness: 0.45 },
  wireBlue: { hex: '#2563c9', roughness: 0.45 },
  wireYellow: { hex: '#e9b824', roughness: 0.45 },
  wireGreen: { hex: '#2f9a4d', roughness: 0.45 },
  wireWhite: { hex: '#ece9e2', roughness: 0.5 },
  glowRed: { hex: '#ff3b2a', roughness: 0.5, glow: 1 },
  glowGreen: { hex: '#3dff7a', roughness: 0.5, glow: 1 },
  glowBlue: { hex: '#4db4ff', roughness: 0.5, glow: 1 },
  glowWarm: { hex: '#ffe9c2', roughness: 0.5, glow: 1 },
} as const satisfies Record<string, Surface>

export type SurfaceName =
  keyof typeof SHARED_SURFACES | 'print' | 'accent' | 'servo' | 'battery' | 'shell'
export type MaterialName = SurfaceName | 'label'
export type Surfaces = Readonly<Record<SurfaceName, Surface>>

export function createSurfaces(palette: Palette): Surfaces {
  return {
    ...SHARED_SURFACES,
    print: { hex: palette.print, roughness: 0.56, layers: true },
    accent: { hex: palette.accent, roughness: 0.5, layers: true },
    servo: { hex: palette.servo, roughness: 0.36 },
    battery: { hex: palette.battery, roughness: 0.5 },
    shell: { hex: palette.shell, roughness: 0.22 },
  }
}

function drawServoLabel(context: CanvasRenderingContext2D, color: string, name: string): void {
  const { width, height } = context.canvas
  const isLight = new Color(color).getHSL({ h: 0, s: 0, l: 0 }).l > 0.5

  const ink = isLight ? '#1b2a44' : '#e3dbe8'

  context.fillStyle = color
  context.fillRect(0, 0, width, height)
  context.fillStyle = ink
  context.fillRect(0, height * 0.1, width, height * 0.018)
  context.fillRect(0, height * 0.88, width, height * 0.018)
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = `700 ${height * 0.17}px "Figtree Variable", sans-serif`
  context.fillText(name, width / 2, height * 0.32)
  context.font = `600 ${height * 0.08}px "Figtree Variable", sans-serif`
  context.fillText('DIGITAL SERVO', width / 2, height * 0.52)
  context.font = `500 ${height * 0.065}px "Figtree Variable", sans-serif`
  context.fillText('METAL GEAR  180°', width / 2, height * 0.65)
  context.fillText('4.8 V – 6.6 V', width / 2, height * 0.76)
}

export function createLabelMaterial(color: string, name: string): MeshStandardMaterial {
  return new MeshStandardMaterial({
    map: drawOnCanvas(512, 512, (context) => drawServoLabel(context, color, name)),
    roughness: 0.35,
  })
}

/** The picture on a circuit board or a sticker. */
export function createFaceMaterial(face: Face): MeshStandardMaterial {
  const { width, height } = face.pixels
  const map = drawOnCanvas(width, height, (context) => face.paint(context))
  return new MeshStandardMaterial({ map, roughness: 0.42 })
}

/** Height of one printed layer, in cm. Real ones are thinner and would not be visible. */
const LAYER_HEIGHT = 0.06

/** The one material for every plain surface. The look comes from the vertices. */
export function createSolidMaterial(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true })

  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 ${SURFACE_ATTRIBUTE};
        varying vec4 vSurface;
        varying float vLayer;
        varying vec3 vLayerUp;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSurface = ${SURFACE_ATTRIBUTE};
        vLayer = position.y / ${LAYER_HEIGHT};
        vec3 layerUp = vec3(0.0, 1.0, 0.0);

        #ifdef USE_INSTANCING
          layerUp = mat3(instanceMatrix) * layerUp;
        #endif

        vLayerUp = normalMatrix * layerUp;`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vSurface;
        varying float vLayer;
        varying vec3 vLayerUp;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // The lines fade out before they get too fine for the screen.
        float layerFade = vSurface.a * (1.0 - smoothstep(0.2, 0.55, fwidth(vLayer)));
        float layerWave = sin(vLayer * 6.28318);
        normal = normalize(normal + normalize(vLayerUp) * layerWave * 0.16 * layerFade);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.r;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.g;')
      .replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance += vColor.rgb * vSurface.b * 1.6;',
      )
  }
  material.customProgramCacheKey = () => 'solid'

  return material
}

function createRampTexture(): DataTexture {
  const texels = new Uint8Array(LOAD_STOPS.length * 4)
  const color = new Color()

  LOAD_STOPS.forEach((stop, index) => {
    // Bytes stay in sRGB, because the texture is marked as sRGB below.
    const hex = color.set(stop).getHex(SRGBColorSpace)
    texels.set([(hex >> 16) & 255, (hex >> 8) & 255, hex & 255, 255], index * 4)
  })

  const texture = new DataTexture(texels, LOAD_STOPS.length, 1)
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true

  return texture
}

/** Moves the color of one leg up or down. It is an attribute, because all legs draw together. */
export const SHIFT_ATTRIBUTE = 'aShift'

/** A material that colors a part by its load. */
export class LoadMaterial extends MeshStandardMaterial {
  /** Moves the color of a part that is drawn once, such as the chassis. */
  readonly shift = { value: 0 }

  /** `extent` is half the size of the chassis. Its load falls off from the center out. */
  constructor(ramp: DataTexture, extent?: Vector2) {
    super({ roughness: 0.55 })

    if (extent) {
      this.defines = { ...this.defines, RADIAL_LOAD: '' }
    }

    this.onBeforeCompile = (shader) => {
      shader.uniforms.uRamp = { value: ramp }
      shader.uniforms.uShift = this.shift
      shader.uniforms.uExtent = { value: extent ?? new Vector2(1, 1) }

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aLoad;
          uniform float uShift;
          varying float vLoad;
          varying vec2 vPlan;

          #ifdef USE_INSTANCING
            attribute float ${SHIFT_ATTRIBUTE};
          #endif`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vLoad = aLoad + uShift;
          vPlan = position.xz;

          #ifdef USE_INSTANCING
            vLoad += ${SHIFT_ATTRIBUTE};
          #endif`,
        )

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uRamp;
          uniform vec2 uExtent;
          varying float vLoad;
          varying vec2 vPlan;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float load = vLoad;

          #ifdef RADIAL_LOAD
            load += 1.02 - 0.52 * length(vPlan / uExtent);
          #endif

          // Flat bands with thin edges, like a plot from a simulation tool.
          float bands = 13.0;
          float level = clamp(load, 0.0, 0.999) * bands;
          float edge = fwidth(level);
          float band = floor(level) + smoothstep(1.0 - edge, 1.0, fract(level));
          diffuseColor.rgb = texture2D(uRamp, vec2((band + 0.5) / bands, 0.5)).rgb;`,
        )
    }
  }

  override customProgramCacheKey(): string {
    return 'load'
  }
}

/** One material for the chassis and one for all legs, with the same colors. */
export function createLoadMaterials(extent: Vector2): {
  chassis: LoadMaterial
  legs: LoadMaterial
} {
  const ramp = createRampTexture()

  return { chassis: new LoadMaterial(ramp, extent), legs: new LoadMaterial(ramp) }
}
