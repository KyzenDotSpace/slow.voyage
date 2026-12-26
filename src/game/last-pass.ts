import * as THREE from 'three'
import { filmCurve, filmLook } from './film'
import { dayChunk, goldenChunk, gradeChunk, nightChunk } from './grade'
import { paneChunk } from './rain-pane'

const weights = 'vec3(0.2126, 0.7152, 0.0722)'

const quadVertex = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

function bakePass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertex,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  })
}

export type Draw = (material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) => void

export const cloudFieldLook = { cells: 640, span: 12.8, step: 0.5, slack: 0.5 } as const

export class CloudField {
  place = new THREE.Vector3()
  target: THREE.WebGLRenderTarget
  material: THREE.ShaderMaterial
  bakes = 0
  private centre = new THREE.Vector2(Number.NaN, Number.NaN)

  constructor(
    private scale: number,
    field: string,
  ) {
    const { cells, span } = cloudFieldLook
    this.target = new THREE.WebGLRenderTarget(cells, cells, {
      type: THREE.HalfFloatType,
      format: THREE.RedFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
    })
    this.material = bakePass(
      `
uniform vec2 centre;
varying vec2 vUv;
${field}
void main() {
  gl_FragColor = vec4(cloudMass(centre + (vUv - 0.5) * ${span.toFixed(2)}));
}`,
      { centre: { value: this.centre } },
    )
  }

  fit(renderer: THREE.WebGLRenderer) {
    if (renderer.extensions?.has('EXT_color_buffer_float') === false)
      this.target.texture.format = THREE.RGBAFormat
  }

  aim(eye: THREE.Vector3, sun: THREE.Vector3, time: number, lift: number, draw: Draw) {
    const { span, step, slack } = cloudFieldLook
    const x = (eye.x + (sun.x / sun.y) * lift) * this.scale + time * 0.0016 * 0.6
    const z = (eye.z + (sun.z / sun.y) * lift) * this.scale + time * 0.0006 * 0.6
    const { centre } = this
    if (!(Math.abs(x - centre.x) <= slack && Math.abs(z - centre.y) <= slack)) {
      centre.set(Math.round(x / step) * step, Math.round(z / step) * step)
      draw(this.material, this.target)
      this.bakes++
    }
    this.place.set((x - centre.x) / span + 0.5, (z - centre.y) / span + 0.5, this.scale / span)
  }

  forget() {
    this.centre.x = Number.NaN
  }

  dispose() {
    this.target.dispose()
    this.material.dispose()
  }
}

export const toneTableLook = { nodes: 63, tile: 64, drift: 0.002 } as const

const dials = ['white', 'day', 'toe', 'golden', 'night'] as const

export class ToneTable {
  target: THREE.WebGLRenderTarget
  material: THREE.ShaderMaterial
  bakes = 0
  private shown = new Float64Array(dials.length).fill(Number.NaN)

  constructor(lut: THREE.Data3DTexture) {
    const { nodes, tile } = toneTableLook
    this.target = new THREE.WebGLRenderTarget(nodes * tile, nodes, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
    })
    this.material = bakePass(
      `
uniform float white;
uniform float day;
uniform float toe;
uniform float golden;
uniform float night;
${gradeChunk}
${dayChunk}
${nightChunk}
${goldenChunk}
void main() {
  vec2 cell = floor(gl_FragCoord.xy);
  float slice = floor(cell.x / ${tile.toFixed(1)});
  vec3 display = min(vec3(cell.x - slice * ${tile.toFixed(1)}, cell.y, slice) / ${(nodes - 1).toFixed(1)}, 1.0);
  vec3 shown = nightTone(goldenTone(dayPunch(graded(display, white), day, toe), golden), night);
  gl_FragColor = vec4(shown, 1.0);
}`,
      {
        gradeLut: { value: lut },
        ...Object.fromEntries(dials.map((name) => [name, { value: 0 }])),
      },
    )
  }

  set(wanted: Record<(typeof dials)[number], number>, draw: Draw) {
    const { shown } = this
    let stale = false
    for (let at = 0; at < dials.length; at++)
      stale ||= !settled(wanted[dials[at] as (typeof dials)[number]], shown[at] as number)
    if (!stale) return
    for (const [at, name] of dials.entries()) {
      const uniform = this.material.uniforms[name]
      shown[at] = wanted[name]
      if (uniform) uniform.value = wanted[name]
    }
    draw(this.material, this.target)
    this.bakes++
  }

  forget() {
    this.shown.fill(Number.NaN)
  }

  dispose() {
    this.target.dispose()
    this.material.dispose()
  }
}

function settled(wanted: number, shown: number) {
  return wanted === shown || (wanted !== 0 && Math.abs(wanted - shown) <= toneTableLook.drift)
}

const { nodes, tile } = toneTableLook

export const toneTableChunk = `
uniform sampler2D toneTable;
vec3 toned(vec3 display) {
  vec3 at = clamp(display, 0.0, 1.0) * ${(nodes - 1).toFixed(1)};
  float slice = min(floor(at.b), ${(nodes - 2).toFixed(1)});
  vec2 spot = vec2((slice * ${tile.toFixed(1)} + at.r + 0.5) * ${(1 / (nodes * tile)).toFixed(12)}, (at.g + 0.5) * ${(1 / nodes).toFixed(10)});
  vec3 low = texture2D(toneTable, spot).rgb;
  vec3 high = texture2D(toneTable, vec2(spot.x + ${(1 / nodes).toFixed(10)}, spot.y)).rgb;
  return mix(low, high, at.b - slice);
}`

export const filmStrip = { cells: 1024, from: -17, to: 5, gamma: 0.4545 } as const

export function filmStripPixels() {
  const { cells, from, to, gamma } = filmStrip
  const pixels = new Uint16Array(cells * 2)
  for (let cell = 0; cell < cells; cell++) {
    const level = 2 ** (from + ((to - from) * cell) / (cells - 1))
    const light = Math.min(1, Math.max(0, filmCurve(level)))
    pixels[cell * 2] = THREE.DataUtils.toHalfFloat(light ** gamma)
    pixels[cell * 2 + 1] = THREE.DataUtils.toHalfFloat(light)
  }
  return pixels
}

export function filmStripTexture() {
  const texture = new THREE.DataTexture(
    filmStripPixels(),
    filmStrip.cells,
    1,
    THREE.RGFormat,
    THREE.HalfFloatType,
  )
  texture.minFilter = texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

const stripScale = (filmStrip.cells - 1) / filmStrip.cells / (filmStrip.to - filmStrip.from)
const stripOffset = 0.5 / filmStrip.cells - filmStrip.from * stripScale

export const filmStripChunk = `
uniform sampler2D filmStrip;
vec3 developed(vec3 color) {
  #ifdef TONE_MAPPING
  color *= toneMappingExposure * ${filmLook.exposure.toFixed(4)};
  color = mix(vec3(dot(color, ${weights})), color, ${filmLook.inset.toFixed(4)});
  vec3 at = log2(max(color, 1e-9)) * ${stripScale.toFixed(9)} + ${stripOffset.toFixed(9)};
  vec2 red = texture2D(filmStrip, vec2(at.r, 0.5)).rg;
  vec2 green = texture2D(filmStrip, vec2(at.g, 0.5)).rg;
  vec2 blue = texture2D(filmStrip, vec2(at.b, 0.5)).rg;
  vec3 display = vec3(red.x, green.x, blue.x);
  vec3 mapped = vec3(red.y, green.y, blue.y);
  float tone = dot(mapped, ${weights});
  if (tone < ${filmLook.shadowReach.toFixed(4)}) {
    float keep = mix(${filmLook.shadowSaturation.toFixed(4)}, 1.0, smoothstep(0.0, ${filmLook.shadowReach.toFixed(4)}, tone));
    display = pow(mix(vec3(tone), mapped, keep), vec3(${filmStrip.gamma}));
  }
  return display;
  #else
  return pow(clamp(color, 0.0, 1.0), vec3(${filmStrip.gamma}));
  #endif
}`

export const screenCurve = {
  knee: 0.085,
  low: [6.57703184, 13.3293166],
  high: [-0.0439526092, 1.19156258, -0.232191863, 0.085157689],
} as const

export function screenLevel(display: number) {
  const { knee, low, high } = screenCurve
  return display < knee
    ? display * display * (low[0] + low[1] * display)
    : high[0] + display * (high[1] + display * (high[2] + display * high[3]))
}

export const screenChunk = `
vec3 encoded(vec3 display) {
  vec3 high = ${screenCurve.high[0].toFixed(9)} + display * (${screenCurve.high[1].toFixed(9)} + display * (${screenCurve.high[2].toFixed(9)} + display * ${screenCurve.high[3].toFixed(9)}));
  if (min(display.r, min(display.g, display.b)) >= ${screenCurve.knee.toFixed(7)}) return high;
  vec3 low = display * display * (${screenCurve.low[0].toFixed(9)} + ${screenCurve.low[1].toFixed(9)} * display);
  return mix(low, high, step(vec3(${screenCurve.knee.toFixed(7)}), display));
}`

export const leanRainChunk = `
uniform float lensRain;
uniform float lensTime;
${paneChunk}
vec3 lensDrops(vec2 place) {
  vec3 bend = vec3(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float scale = layer == 0 ? 7.0 : 13.0;
    vec2 grid = place * vec2(aspect, 1.0) * scale + float(layer) * 19.7;
    vec2 id = floor(grid);
    vec3 seed;
    seed.y = fract(sin(dot(id, vec2(269.5, 183.3))) * 43758.5453);
    if (seed.y > 0.22 * lensRain) continue;
    seed.xz = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(419.2, 371.9)))) * 43758.5453);
    float life = fract(lensTime * (0.05 + seed.z * 0.09) + seed.x * 13.0);
    vec2 centre = (seed.xy - 0.5) * 0.5;
    centre.y -= life * life * life * 0.35;
    float radius = (0.045 + seed.z * 0.075) * smoothstep(0.0, 0.03, life) * (1.0 - smoothstep(0.7, 1.0, life));
    vec2 delta = fract(grid) - 0.5 - centre;
    delta.y *= 0.82;
    float drop = 1.0 - smoothstep(radius * 0.2, radius, length(delta));
    bend.xy -= delta / scale * drop * 1.5 / vec2(aspect, 1.0);
    bend.z += drop * 0.06;
  }
  return bend;
}
`
