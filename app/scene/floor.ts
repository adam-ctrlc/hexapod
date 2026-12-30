import {
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  WebGLRenderTarget,
} from 'three'
import type { Texture, WebGLRenderer } from 'three'

/** Size of one repeat of the wood pattern, in cm. It must match `TILE` in the shader. */
const TILE = 120
const TEXTURE_SIZE = 2048
const FLOOR_SIZE = 1200

const WOOD_SHADER = /* glsl */ `
  uniform bool uDetail;
  varying vec2 vUv;

  const float TILE = 120.0;
  const float PLANK_WIDTH = 12.0;

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float noise(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    float bottom = mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x);
    float top = mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), f.x);
    return mix(bottom, top, f.y);
  }

  float fbm(vec2 p) {
    float sum = 0.0;
    float weight = 0.5;

    for (int octave = 0; octave < 4; octave++) {
      sum += weight * noise(p);
      p = p * 2.03 + 17.1;
      weight *= 0.5;
    }

    return sum;
  }

  void main() {
    vec2 at = vUv * TILE;
    float row = floor(at.y / PLANK_WIDTH);
    float across = at.y - row * PLANK_WIDTH;

    // Every row holds two planks. Measuring from the joint keeps the grain whole across the
    // edge of the tile, so the pattern repeats without a seam.
    float joint = hash(vec2(row, 3.7)) * TILE;
    float split = mix(42.0, 78.0, hash(vec2(row, 9.1)));
    float along = mod(at.x - joint, TILE);
    float isSecond = step(split, along);
    float plank = row * 2.0 + isSecond;
    float plankLength = mix(split, TILE - split, isSecond);
    along -= split * isSecond;

    float tone = hash(vec2(plank, 21.3));
    vec2 offset = vec2(tone * 90.0, plank * 13.7);

    // Some planks have a knot that bends the grain around it.
    float hasKnot = step(0.7, hash(vec2(plank, 5.5)));
    vec2 knotAt = vec2(plankLength * mix(0.2, 0.8, tone), PLANK_WIDTH * mix(0.3, 0.7, tone));
    float knotDistance = length((vec2(along, across) - knotAt) * vec2(0.45, 1.0));
    float knot = hasKnot * exp(-knotDistance * knotDistance * 1.1);
    float bend = hasKnot * exp(-knotDistance * 0.55) * 2.4;

    float warp = fbm(vec2(along * 0.035, across * 0.22) + offset) * 5.5 + bend;
    float rings = 0.5 + 0.5 * sin((across * 0.75 + warp) * 3.6);
    float grain = fbm(vec2(along * 0.16, across * 4.2) + offset);
    float pores = smoothstep(0.55, 0.85, noise(vec2(along * 0.11, across * 5.0) + offset * 2.0));
    float scrape = smoothstep(0.74, 0.95, noise(vec2(along * 0.06, across * 2.2) + offset * 3.0));

    float edgeAcross = min(across, PLANK_WIDTH - across);
    float edgeAlong = min(along, plankLength - along);
    float gap = 1.0 - smoothstep(0.03, 0.13, min(edgeAcross, edgeAlong));
    float bevel = 1.0 - smoothstep(0.0, 0.4, min(edgeAcross, edgeAlong));

    if (uDetail) {
      float height = 0.75 + grain * 0.12 - pores * 0.12 - scrape * 0.14 - bevel * 0.25 - gap * 0.4;
      float roughness = 0.4 + grain * 0.22 + pores * 0.12 + scrape * 0.1 + gap * 0.3;
      gl_FragColor = vec4(height, roughness, 0.0, 1.0);
      return;
    }

    vec3 dark = vec3(0.29, 0.18, 0.11);
    vec3 warm = vec3(0.50, 0.34, 0.21);
    vec3 light = vec3(0.64, 0.47, 0.31);

    vec3 color = mix(warm, light, smoothstep(0.35, 1.0, tone) * 0.75);
    color = mix(color, dark, smoothstep(0.35, 0.0, tone) * 0.5);
    color = mix(color, dark, rings * 0.24);
    color *= 0.78 + grain * 0.46;
    color = mix(color, dark * 0.7, pores * 0.3);
    color = mix(color, dark * 0.5, scrape * 0.42);
    color = mix(color, dark * 0.35, knot * 0.55);
    color *= 1.0 - bevel * 0.25;
    color = mix(color, vec3(0.05, 0.03, 0.02), gap);

    // The colors above are display values. The texture stores linear light.
    gl_FragColor = vec4(pow(color, vec3(2.2)), 1.0);
  }
`

const PASS_THROUGH_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

/** Draws the wood once on the GPU, which takes a few milliseconds instead of a download. */
function renderWood(renderer: WebGLRenderer, detail: boolean): Texture {
  const target = new WebGLRenderTarget(TEXTURE_SIZE, TEXTURE_SIZE, {
    colorSpace: detail ? NoColorSpace : SRGBColorSpace,
    depthBuffer: false,
    generateMipmaps: true,
    magFilter: LinearFilter,
    minFilter: LinearMipmapLinearFilter,
    wrapS: RepeatWrapping,
    wrapT: RepeatWrapping,
    anisotropy: renderer.capabilities.getMaxAnisotropy(),
  })
  const material = new ShaderMaterial({
    uniforms: { uDetail: { value: detail } },
    vertexShader: PASS_THROUGH_SHADER,
    fragmentShader: WOOD_SHADER,
    toneMapped: false,
  })
  const quad = new Mesh(new PlaneGeometry(2, 2), material)
  quad.frustumCulled = false

  renderer.setRenderTarget(target)
  renderer.render(new Scene().add(quad), new OrthographicCamera())
  renderer.setRenderTarget(null)

  quad.geometry.dispose()
  material.dispose()

  return target.texture
}

/** A plain sheet with a line every 10 cm. */
function drawGrid(background: string, line: string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const context = canvas.getContext('2d')

  if (context) {
    context.fillStyle = background
    context.fillRect(0, 0, 256, 256)
    context.fillStyle = line
    context.fillRect(0, 0, 256, 3)
    context.fillRect(0, 0, 3, 256)
  }

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.anisotropy = 16

  return texture
}

export class Floor {
  readonly mesh: Mesh<PlaneGeometry, MeshStandardMaterial>

  private readonly wood: MeshStandardMaterial
  private readonly sheet: MeshStandardMaterial

  constructor(renderer: WebGLRenderer) {
    const color = renderWood(renderer, false)
    const detail = renderWood(renderer, true)
    const repeat = new Vector2(FLOOR_SIZE / TILE, FLOOR_SIZE / TILE)
    color.repeat.copy(repeat)
    detail.repeat.copy(repeat)

    this.wood = new MeshStandardMaterial({
      map: color,
      bumpMap: detail,
      bumpScale: 1.6,
      roughnessMap: detail,
      roughness: 1,
    })
    this.sheet = new MeshStandardMaterial({ roughness: 0.95 })

    this.mesh = new Mesh(new PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE), this.wood)
    this.mesh.rotation.x = -Math.PI / 2
    this.mesh.receiveShadow = true
  }

  showWood(): void {
    this.mesh.material = this.wood
  }

  showGrid(background: string, line: string): void {
    this.sheet.map?.dispose()
    this.sheet.map = drawGrid(background, line)
    this.sheet.map.repeat.set(FLOOR_SIZE / 10, FLOOR_SIZE / 10)
    this.sheet.needsUpdate = true
    this.mesh.material = this.sheet
  }

  /** Follows the robot in whole tiles, so the floor never ends and the pattern never jumps. */
  follow(x: number, z: number): void {
    this.mesh.position.x = Math.round(x / TILE) * TILE
    this.mesh.position.z = Math.round(z / TILE) * TILE
  }
}
