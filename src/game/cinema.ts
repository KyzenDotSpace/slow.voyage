import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { type AtmosphereProfile, openAir } from './atmosphere'
import { ExposureMeter, exposureChunk } from './exposure'
import {
  dayChunk,
  dayLook,
  goldenAmount,
  goldenChunk,
  gradeChunk,
  gradeLut,
  nightChunk,
  rainShare,
} from './grade'
import { lensChunk, lensLook, lensVertex, sunOnScreen } from './lens'
import { lensBendAt, lensRainChunk, RainPane } from './rain-pane'
import { shaftLook, shaftMarch } from './shafts'
import { expose, Shutter, shutterUniforms } from './shutter'
import { skyChunk, skyUniforms } from './sky'

export const mirrorTrace = {
  steps: 24,
  refine: 5,
  growth: 1.24,
  thickness: 0.15,
  smear: 6,
  streak: 0.06,
  tight: [0.15, 0.6],
  shadowed: 0.3,
  facing: 0.25,
} as const

export const unshaded = { mark: 1.004, band: 0.002 }

export const noonGrade = {
  contrast: 0.2,
  leafFloor: 0.06,
  leafEdge: 0.12,
  leafLead: [1, 1.1] as const,
  leafTint: [0.8, 1, 0.86],
  leafSaturation: 0.4,
  leafDepth: 1,
  skySaturation: 0.35,
  skyContrast: 0.35,
  skyDepth: 0.97,
  skyBlue: [0.01, 0.06] as const,
  zenith: [0.03, 0.25] as const,
  deepSky: [0.36, 0.55, 0.85] as const,
  zenithDepth: 0.85,
  zenithShare: 0.6,
  floor: 0.035,
}

export const depthSpot = `
vec2 depthSpot(vec2 uv) {
  vec2 size = vec2(textureSize(depth, 0));
  return (floor(uv * size) + 0.5) / size;
}`

export function reflectionTrace(buffer: string, depth: string, uv: string, sample: string) {
  const read = buffer === 'source' ? 'texture2D(depth, SPOT).x' : 'readDepth(SPOT)'
  const sceneDepth = (spot: string) => read.replace('SPOT', spot)
  const taps = Array.from({ length: mirrorTrace.smear }, (_, index) => {
    const place = (index / (mirrorTrace.smear - 1)) * 2 - 1
    return `glint += min(texture2D(${buffer}, hitSpot + streak * ${place.toFixed(3)}).rgb, vec3(12.0));`
  }).join('\n      ')
  return `
  float mirror = clamp(${sample}.a - 1.0, 0.0, 1.0);
  if (mirror > 0.01 && ${depth} < 1.0) {
    vec4 start = unprojection * vec4(${uv} * 2.0 - 1.0, ${depth} * 2.0 - 1.0, 1.0);
    vec3 origin = start.xyz / start.w;
    vec3 bounce = reflect(normalize(origin), viewUp);
    float reach = length(origin);
    float distant = smoothstep(36.0, 180.0, reach);
    float stride = clamp(reach * 0.016, 0.18, 9.0);
    float travelled = stride * (0.35 + 0.3 * grain(gl_FragCoord.xy));
    for (int index = 0; index < ${mirrorTrace.steps}; index++) {
      float last = travelled;
      travelled += stride;
      vec3 point = origin + bounce * travelled;
      vec4 clip = projection * vec4(point, 1.0);
      if (clip.w <= 0.0) break;
      vec2 spot = clip.xy / clip.w * 0.5 + 0.5;
      if (spot.x < 0.0 || spot.x > 1.0 || spot.y < 0.0 || spot.y > 1.0) break;
      float gap = viewDepth(${sceneDepth('spot')}) - point.z;
      float span = stride;
      stride *= ${mirrorTrace.growth.toFixed(2)};
      if (gap <= 0.0) continue;
      float near = last;
      float far = travelled;
      vec2 hitSpot = spot;
      float hitGap = gap;
      for (int refine = 0; refine < ${mirrorTrace.refine}; refine++) {
        float middle = (near + far) * 0.5;
        vec3 probe = origin + bounce * middle;
        vec4 probeClip = projection * vec4(probe, 1.0);
        vec2 probeSpot = probeClip.xy / probeClip.w * 0.5 + 0.5;
        float probeGap = viewDepth(${sceneDepth('probeSpot')}) - probe.z;
        if (probeGap > 0.0) {
          far = middle;
          hitSpot = probeSpot;
          hitGap = probeGap;
        } else near = middle;
      }
      float thickness = max(${mirrorTrace.thickness.toFixed(2)}, span * 0.5);
      if (hitGap >= thickness) continue;
      vec4 seen = texture2D(${buffer}, hitSpot);
      if (seen.a > 1.01) continue;
      vec2 sideStep = vec2(0.0015, 0.0);
      vec2 upStep = vec2(0.0, 0.0015);
      vec4 hitView = unprojection * vec4(hitSpot * 2.0 - 1.0, ${sceneDepth('hitSpot')} * 2.0 - 1.0, 1.0);
      vec4 sideView = unprojection * vec4((hitSpot + sideStep) * 2.0 - 1.0, ${sceneDepth('(hitSpot + sideStep)')} * 2.0 - 1.0, 1.0);
      vec4 upView = unprojection * vec4((hitSpot + upStep) * 2.0 - 1.0, ${sceneDepth('(hitSpot + upStep)')} * 2.0 - 1.0, 1.0);
      vec3 hitPoint = hitView.xyz / hitView.w;
      vec3 face = normalize(cross(sideView.xyz / sideView.w - hitPoint, upView.xyz / upView.w - hitPoint));
      if (dot(face, hitPoint) > 0.0) face = -face;
      if (dot(face, bounce) > ${mirrorTrace.facing.toFixed(2)}) break;
      vec2 border = smoothstep(vec2(0.0), vec2(0.08), hitSpot) * (1.0 - smoothstep(vec2(0.92), vec2(1.0), hitSpot));
      vec4 aheadClip = projection * vec4(origin + bounce * (travelled + 1.0), 1.0);
      vec2 along = aheadClip.w > 0.0 ? aheadClip.xy / aheadClip.w * 0.5 + 0.5 - hitSpot : vec2(0.0, 1.0);
      along = normalize(along + vec2(0.0, 1e-5));
      float rough = 1.0 - mirror * 0.85;
      vec2 streak = along * ${mirrorTrace.streak.toFixed(3)} * rough * clamp(travelled * 0.12, 0.08, 1.6);
      vec3 glint = vec3(0.0);
      ${taps}
      float fade = 1.0 - smoothstep(${(mirrorTrace.steps * 0.6).toFixed(1)}, ${mirrorTrace.steps.toFixed(1)}, float(index));
      float blend = mirror * border.x * border.y * mix(0.72, 0.94, distant) * fade;
      glint /= ${mirrorTrace.smear.toFixed(1)};
      float glintLevel = dot(glint, vec3(0.2126, 0.7152, 0.0722));
      float baseLevel = dot(color, vec3(0.2126, 0.7152, 0.0722));
      float lit = mix(${mirrorTrace.shadowed.toFixed(2)}, 1.0, smoothstep(0.0, 1.0, glintLevel / max(baseLevel, 0.001)));
      float contact = 1.0 - smoothstep(${mirrorTrace.tight[0].toFixed(2)}, ${mirrorTrace.tight[1].toFixed(2)}, hitGap / thickness);
      color = mix(color, glint, blend * contact * lit);
      break;
    }
  }`
}

export const airLook = {
  density: openAir.density,
  clear: 300,
  falloff: openAir.falloff,
  mie: 0.75,
  broad: 0.3,
  sharpShare: 0.6,
  mieShare: 0.55,
  sunGlow: 0.7,
  warmth: [1.04, 1, 0.9],
  floor: 0.2,
  cloudScale: 1 / 900,
  cloudSoft: 0.22,
  cloudShade: 0.42,
  skyRise: 0.012,
  valleyClear: 6,
  valleyDeep: 120,
  ceiling: 0.85,
} as const

export const closureFade = { onset: 75, full: 400 } as const

export const airAloft = { from: 20, scale: 80, near: 450, far: 1100, sky: 2600 } as const

export const mistLook = {
  density: 0.0055,
  near: 140,
  ramp: 160,
  top: 25,
  fall: 22,
  patch: 1 / 650,
  patchShare: 0.65,
  lift: 1.25,
  seaLift: 1,
  seaCeiling: 0.65,
  seaLevel: [0.4, 1.6],
  ceiling: 0.8,
  dry: ['canyon', 'desert'],
} as const

export function mistFor(amount: number, landscape: string) {
  return (mistLook.dry as readonly string[]).includes(landscape) ? 0 : amount
}

function lobe(g: number, share: number) {
  const scale = (share * (1 - g) ** 3) / (1 - g * g)
  return `${scale.toFixed(5)} * ${(1 - g * g).toFixed(4)} / pow(${(1 + g * g).toFixed(4)} - ${(2 * g).toFixed(3)} * cosine, 1.5)`
}

export const airChunk = `
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 hazeColor;
uniform vec3 scatter;
uniform vec4 closureMist;
uniform float mistBank;
uniform float airAloft;
uniform float airThin;
uniform float airDensity;
uniform float airFalloff;
uniform float valleyHaze;
${skyChunk}
uniform vec3 cloudShadow;
float airHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float airNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 fraction = fract(p);
  fraction = fraction * fraction * (3.0 - 2.0 * fraction);
  return mix(
    mix(airHash(cell), airHash(cell + vec2(1.0, 0.0)), fraction.x),
    mix(airHash(cell + vec2(0.0, 1.0)), airHash(cell + vec2(1.0, 1.0)), fraction.x),
    fraction.y
  );
}
float cloudCover(vec2 ground) {
  vec2 p = ground * ${airLook.cloudScale.toFixed(6)} + vec2(cloudShadow.z * 0.0016, cloudShadow.z * 0.0006) * 0.6;
  const mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  float total = airNoise(p) * 0.5;
  p = turn * p * 2.03;
  total += airNoise(p) * 0.25;
  p = turn * p * 2.01;
  total += airNoise(p) * 0.125;
  total /= 0.875;
  float cut = mix(0.79, 0.28, cloudShadow.x);
  return smoothstep(cut - 0.04, cut + ${airLook.cloudSoft.toFixed(2)}, total);
}
float airLobe(float cosine) {
  return ${lobe(airLook.mie, airLook.sharpShare)} + ${lobe(airLook.broad, 1 - airLook.sharpShare)};
}
vec3 airTint(vec3 ray) {
  return hazeColor * vec3(${airLook.warmth.map((share) => share.toFixed(2)).join(', ')}) + sunColor * airLobe(dot(ray, sunDirection)) * ${airLook.sunGlow.toFixed(2)};
}
vec3 closureLight(vec3 color, vec3 view) {
  if (closureMist.z <= 0.0) return color;
  vec3 eye = cameraWorld[3].xyz;
  vec3 point = (cameraWorld * vec4(view, 1.0)).xyz;
  float gone = smoothstep(${closureFade.onset.toFixed(1)}, ${closureFade.full.toFixed(1)}, point.z - closureMist.x) * closureMist.z;
  if (gone <= 0.0) return color;
  return mix(color, skyColor(normalize(point - eye)), gone);
}
vec3 mistLight(vec3 color, vec3 world, vec3 eye, float reach, vec3 airColor, float amount, float sea) {
  if (mistBank <= 0.0 || amount <= 0.0) return color;
  float mistFrom = max(eye.y - ${mistLook.top.toFixed(1)}, 0.0) / ${mistLook.fall.toFixed(1)};
  float mistTo = max(world.y - ${mistLook.top.toFixed(1)}, 0.0) / ${mistLook.fall.toFixed(1)};
  float mistRise = mistTo - mistFrom;
  float mistLayer = abs(mistRise) > 1e-3 ? (exp(-mistFrom) - exp(-mistTo)) / mistRise : exp(-mistFrom);
  float mistPatch = mix(1.0 - ${mistLook.patchShare.toFixed(2)}, 1.0, airNoise(world.xz * ${mistLook.patch.toFixed(6)} + vec2(cloudShadow.z * 0.004, 0.0)));
  float mistReach = smoothstep(${mistLook.near.toFixed(1)}, ${(mistLook.near + mistLook.ramp).toFixed(1)}, reach) * max(reach - ${mistLook.near.toFixed(1)}, 0.0);
  float mist = 1.0 - exp(-${mistLook.density.toFixed(5)} * mistBank * mistReach * mistLayer * mistPatch);
  return mix(color, airColor * mix(${mistLook.lift.toFixed(2)}, ${mistLook.seaLift.toFixed(2)}, sea), min(mist, mix(${mistLook.ceiling.toFixed(2)}, ${mistLook.seaCeiling.toFixed(2)}, sea)) * amount);
}
float airThickness(float eyeRise, float worldRise, float climb, float reach) {
  float rise = climb * airFalloff;
  float layer = abs(rise) > 1e-3 ? (1.0 - exp(-rise)) / rise : 1.0;
  float span = airDensity * reach * reach / (reach + ${airLook.clear.toFixed(1)});
  float thickness = span * exp(-max(eyeRise, 0.0) * airFalloff) * max(layer, ${airLook.floor.toFixed(2)});
  float sunk = max(-climb - ${airLook.valleyClear.toFixed(1)}, 0.0);
  thickness += span * valleyHaze * sunk / (sunk + ${airLook.valleyDeep.toFixed(1)});
  return thickness * mix(1.0, exp(-max(worldRise - eyeRise - ${airAloft.from.toFixed(1)}, 0.0) / ${airAloft.scale.toFixed(1)}), airThin * smoothstep(${airAloft.near.toFixed(1)}, ${airAloft.far.toFixed(1)}, reach));
}
vec3 airLight(vec3 color, vec3 view, float solid, float mirrored) {
  vec3 world = (cameraWorld * vec4(view, 1.0)).xyz;
  vec3 eye = cameraWorld[3].xyz;
  vec3 offset = world - eye;
  float reach = length(offset);
  vec3 ray = offset / max(reach, 1e-4);
  if (cloudShadow.y > 0.0 && sunDirection.y > 0.02) {
    vec2 aloft = world.xz + sunDirection.xz / sunDirection.y * 1500.0;
    color *= 1.0 - cloudCover(aloft) * cloudShadow.y * solid;
  }
  float thickness = airThickness(eye.y, world.y, offset.y, reach);
  float cosine = dot(ray, sunDirection);
  float lobe = airLobe(cosine);
  vec3 thick = 1.0 - exp(-thickness * scatter * (1.0 + lobe * ${airLook.mieShare.toFixed(2)}));
  vec3 behind = skySample(normalize(vec3(ray.x, max(ray.y, ${airLook.skyRise.toFixed(3)} * length(ray.xz)), ray.z)), 0.0);
  vec3 airColor = min(airTint(ray), behind);
  color = mix(color, airColor, clamp(thick, 0.0, ${airLook.ceiling.toFixed(2)}) * solid);
  float sea = step(1.001, mirrored) * (1.0 - smoothstep(${mistLook.seaLevel[0].toFixed(1)}, ${mistLook.seaLevel[1].toFixed(1)}, world.y));
  return mistLight(color, world, eye, reach, airColor, solid, sea);
}
vec3 skyMist(vec3 color, vec3 view) {
  vec3 eye = cameraWorld[3].xyz;
  vec3 ray = normalize((cameraWorld * vec4(view, 0.0)).xyz);
  vec3 world = eye + ray * ${airAloft.sky.toFixed(1)};
  return mistLight(color, world, eye, ${airAloft.sky.toFixed(1)}, min(airTint(ray), color), airAloft, 0.0);
}
`

export const passLayout = { settleFrames: 24 }

export const hazeLayer = {
  occlusionTaps: 8,
  shaftSteps: 10,
  occlusionMatch: 0.012,
} as const

export const bloomTaps = { shrink: 0.75, grow: 0.577 } as const

export const packChunk = `
vec2 packed(float value) {
  float whole = floor(clamp(value, 0.0, 1.0) * 65535.0 + 0.5);
  float high = floor(whole / 256.0);
  return vec2(high, whole - high * 256.0) / 255.0;
}
float unpacked(vec2 pair) {
  return dot(pair, vec2(65280.0, 255.0)) / 65535.0;
}`

export const cinemaLook = {
  samples: 2,
  bloomLevels: 5,
  bloomThreshold: 1.6,
  bloomKnee: 0.5,
  bloomStrength: 0.5,
  bloomSkyCeiling: 32,
  bloomSolidCeiling: 5,
  bloomCalm: 0.25,
  occlusionRadius: 0.6,
  occlusionStrength: 0.8,
  occlusionFade: [38, 85],
  shadeMatch: 0.03,
  contrast: 0.14,
  saturation: 1,
  vignette: 0.18,
  rushReach: 0.07,
  shutterOpen: 0.011,
} as const

export function brightFragment(sampler: string) {
  return `
uniform sampler2D ${sampler};
uniform vec2 texel;
uniform float threshold;
uniform float knee;
varying vec2 vUv;
vec4 glint(vec2 uv) {
  vec4 scene = texture2D(${sampler}, uv);
  float solid = clamp(scene.a, 0.0, 1.0);
  vec3 color = min(scene.rgb, vec3(mix(${cinemaLook.bloomSkyCeiling.toFixed(1)}, ${cinemaLook.bloomSolidCeiling.toFixed(1)}, solid)));
  float level = max(color.r, max(color.g, color.b));
  float weight = 1.0 / (1.0 + level * solid * ${cinemaLook.bloomCalm.toFixed(2)});
  return vec4(color * weight, weight);
}
void main() {
  vec4 total = glint(vUv + texel * vec2(-1.0, -1.0)) + glint(vUv + texel * vec2(1.0, -1.0)) +
    glint(vUv + texel * vec2(-1.0, 1.0)) + glint(vUv + texel * vec2(1.0, 1.0));
  vec3 color = total.rgb / total.a;
  float level = max(color.r, max(color.g, color.b));
  float soft = clamp(level - threshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-4);
  gl_FragColor = vec4(color * max(soft, level - threshold) / max(level, 1e-4) * vec3(${lensLook.halation.map((value) => value.toFixed(2)).join(', ')}), 1.0);
}`
}

const quadVertex = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

const developVertex = `
varying vec2 vUv;
uniform sampler2D source;
uniform float aspect;
${exposureChunk}
${lensVertex}
void main() {
  vUv = uv;
  flareSeen = sunSeen(source);
  exposed = exposureScale();
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

function pass(
  fragmentShader: string,
  uniforms: Record<string, THREE.IUniform>,
  toneMapped = false,
  vertexShader = quadVertex,
) {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped,
  })
}

function buffer(type: THREE.TextureDataType) {
  const target = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false })
  target.texture.minFilter = target.texture.magFilter = THREE.LinearFilter
  target.texture.generateMipmaps = false
  return target
}

export function lightFormat(texture: THREE.Texture, renderer: THREE.WebGLRenderer) {
  const packed = renderer.extensions?.has('EXT_color_buffer_float') !== false
  texture.type = packed ? THREE.UnsignedInt101111Type : THREE.HalfFloatType
  texture.format = packed ? THREE.RGBFormat : THREE.RGBAFormat
}

function glowBuffer() {
  return buffer(THREE.HalfFloatType)
}

function layer() {
  const target = buffer(THREE.UnsignedByteType)
  target.texture.minFilter = target.texture.magFilter = THREE.NearestFilter
  return target
}

export class CinematicPipeline {
  scene = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: cinemaLook.samples,
    depthTexture: new THREE.DepthTexture(1, 1),
  })
  private bloom = Array.from({ length: cinemaLook.bloomLevels }, glowBuffer)
  private rise = Array.from({ length: cinemaLook.bloomLevels - 1 }, glowBuffer)
  private occlusion = [layer(), layer()]
  private size = new THREE.Vector2()
  private laid = { width: 0, height: 0 }
  private laidDrawing = new THREE.Vector2()
  private still = 0
  scale = 1
  bare = false
  finish = 1
  private laidBare = false
  private dark = blank(0)
  private clear = blank(255)
  rush = 0
  rushEdge = 0
  shutter = new Shutter()
  lensRain = 0
  pane = new RainPane()
  lensTime = 0
  air = skyAir()
  exposure = new ExposureMeter()
  private lut = gradeLut()
  private frame = 0
  private bright = pass(brightFragment('source'), {
    source: { value: null },
    texel: { value: new THREE.Vector2() },
    threshold: { value: cinemaLook.bloomThreshold },
    knee: { value: cinemaLook.bloomKnee },
  })
  private shrink = pass(
    `
uniform sampler2D source;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec2 far = texel * ${bloomTaps.shrink.toFixed(3)};
  vec3 color = texture2D(source, vUv - far).rgb + texture2D(source, vUv + far).rgb;
  color += texture2D(source, vUv + vec2(far.x, -far.y)).rgb + texture2D(source, vUv + vec2(-far.x, far.y)).rgb;
  gl_FragColor = vec4(color * 0.25, 1.0);
}`,
    { source: { value: null }, texel: { value: new THREE.Vector2() } },
  )
  private grow = pass(
    `
uniform sampler2D source;
uniform sampler2D detail;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec2 far = texel * ${bloomTaps.grow.toFixed(3)};
  vec3 color = texture2D(source, vUv - far).rgb + texture2D(source, vUv + far).rgb;
  color += texture2D(source, vUv + vec2(far.x, -far.y)).rgb + texture2D(source, vUv + vec2(-far.x, far.y)).rgb;
  gl_FragColor = vec4(color * 0.25 + texture2D(detail, vUv).rgb, 1.0);
}`,
    {
      source: { value: null },
      detail: { value: null },
      texel: { value: new THREE.Vector2() },
    },
  )
  private veil = pass(
    `
uniform sampler2D depth;
uniform mat4 projection;
uniform mat4 unprojection;
uniform vec2 texel;
uniform float radius;
uniform vec2 fade;
uniform float beams;
varying vec2 vUv;
${depthSpot}
${packChunk}
${shaftMarch(hazeLayer.shaftSteps)}
vec3 viewPosition(vec2 uv) {
  vec2 spot = depthSpot(uv);
  vec4 clip = vec4(spot * 2.0 - 1.0, texture2D(depth, spot).x * 2.0 - 1.0, 1.0);
  vec4 view = unprojection * clip;
  return view.xyz / view.w;
}
float grain(vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
}
float openness(vec3 origin, float distance, float turn) {
  vec3 right = viewPosition(vUv + vec2(texel.x, 0.0)) - origin;
  vec3 left = origin - viewPosition(vUv - vec2(texel.x, 0.0));
  vec3 up = viewPosition(vUv + vec2(0.0, texel.y)) - origin;
  vec3 down = origin - viewPosition(vUv - vec2(0.0, texel.y));
  vec3 across = abs(right.z) < abs(left.z) ? right : left;
  vec3 along = abs(up.z) < abs(down.z) ? up : down;
  vec3 normal = normalize(cross(across, along));
  float reach = radius * projection[1][1] * 0.5 / distance;
  float aspect = texel.x / texel.y;
  float occlusion = 0.0;
  for (int index = 0; index < ${hazeLayer.occlusionTaps}; index++) {
    float ring = (float(index) + 0.5) / ${hazeLayer.occlusionTaps.toFixed(1)};
    float angle = turn + float(index) * 2.3999632;
    vec2 offset = vec2(cos(angle) * aspect, sin(angle)) * reach * sqrt(ring);
    vec3 delta = viewPosition(vUv + offset) - origin;
    float span = dot(delta, delta);
    float facing = max(dot(delta, normal) - 0.012 * distance - 0.01, 0.0);
    occlusion += facing / (span + 0.02) * step(span, radius * radius * 2.5);
  }
  float open = clamp(1.0 - occlusion * radius * ${((0.42 * 8) / hazeLayer.occlusionTaps).toFixed(3)}, 0.0, 1.0);
  return mix(open, 1.0, smoothstep(fade.x, fade.y, distance));
}
void main() {
  vec2 spot = depthSpot(vUv);
  float value = texture2D(depth, spot).x;
  vec4 view = unprojection * vec4(spot * 2.0 - 1.0, min(value, 0.999999) * 2.0 - 1.0, 1.0);
  vec3 origin = view.xyz / view.w;
  bool solid = value < 1.0;
  float start = grain(gl_FragCoord.xy);
  float distance = -origin.z;
  float open = solid && distance <= fade.y ? openness(origin, distance, start * 6.2831853) : 1.0;
  float far = solid ? min(length(origin), ${shaftLook.reach.toFixed(1)}) : ${shaftLook.reach.toFixed(1)};
  float beam = beams > 0.5 ? shaftScatter(origin, far, start) : 0.0;
  gl_FragColor = vec4(open, solid ? min(distance / ${shaftLook.reach.toFixed(1)}, 1.0) : 1.0, packed(beam));
}`,
    {
      depth: { value: null },
      projection: { value: new THREE.Matrix4() },
      unprojection: { value: new THREE.Matrix4() },
      texel: { value: new THREE.Vector2() },
      radius: { value: cinemaLook.occlusionRadius },
      fade: { value: new THREE.Vector2(...cinemaLook.occlusionFade) },
      beams: { value: 0 },
      shadowed: { value: 0 },
      sunShadow: { value: null },
      shadowMatrix: { value: new THREE.Matrix4() },
      cameraWorld: { value: new THREE.Matrix4() },
      sunDirection: { value: new THREE.Vector3(0, 1, 0) },
    },
  )
  private soften = pass(
    `
uniform sampler2D source;
uniform vec2 step;
varying vec2 vUv;
${packChunk}
void main() {
  vec4 centre = texture2D(source, vUv);
  vec2 total = vec2(centre.r * 2.0, unpacked(centre.ba));
  vec2 weight = vec2(2.0, 1.0);
  for (int index = -2; index <= 2; index++) {
    if (index == 0) continue;
    vec4 tap = texture2D(source, vUv + step * (float(index) * 2.0 - sign(float(index))));
    float gap = abs(tap.g - centre.g);
    vec2 match = 1.0 - smoothstep(vec2(0.0), vec2(${((hazeLayer.occlusionMatch * cinemaLook.occlusionFade[1]) / shaftLook.reach).toFixed(5)}, ${shaftLook.match.toFixed(3)}), vec2(gap));
    total += vec2(tap.r, unpacked(tap.ba)) * match;
    weight += match;
  }
  total /= weight;
  gl_FragColor = vec4(total.x, centre.g, packed(total.y));
}`,
    { source: { value: null }, step: { value: new THREE.Vector2() } },
  )
  private develop = pass(
    `
uniform sampler2D source;
uniform sampler2D glow;
uniform sampler2D shade;
uniform vec2 shadeTexel;
uniform float glowStrength;
uniform float shadeStrength;
uniform float contrast;
uniform float noon;
uniform float day;
uniform float white;
uniform float toe;
uniform float night;
uniform float golden;
uniform float saturation;
uniform float vignette;
uniform float aspect;
uniform float rush;
uniform float rushReach;
${shutterUniforms}
uniform sampler2D depth;
uniform mat4 unprojection;
uniform mat4 cameraWorld;
uniform float haze;
uniform mat4 projection;
uniform vec3 viewUp;
varying vec2 vUv;
uniform float shaftStrength;
${airChunk}
${packChunk}
${gradeChunk}
${dayChunk}
${nightChunk}
${goldenChunk}
${lensChunk}
float grain(vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
}
float viewDepth(float value) {
  float clip = value * 2.0 - 1.0;
  return (unprojection[2][2] * clip + unprojection[3][2]) / (unprojection[2][3] * clip + unprojection[3][3]);
}
${lensRainChunk}
void main() {
  vec3 lensBend = ${lensBendAt('vUv', (spot) => `texture2D(depth, ${spot}).x`)};
  vec2 sight = vUv + lensBend.xy;
  vec4 scene = texture2D(source, sight);
  float depthValue = texture2D(depth, sight).x;
  float solid = depthValue < 1.0 ? 1.0 : clamp(scene.a, 0.0, 1.0);
  vec3 color = scene.rgb;
  ${expose('source', 'sight', 'depthValue')}
  ${reflectionTrace('source', 'depthValue', 'sight', 'scene')}
  float shadeKey = depthValue < 1.0 ? min(1.0, -viewDepth(depthValue) / ${shaftLook.reach.toFixed(1)}) : 1.0;
  vec2 shadeSpot = sight / shadeTexel - 0.5;
  vec2 shadeCell = floor(shadeSpot);
  vec2 shadeMix = shadeSpot - shadeCell;
  float beam = 0.0;
  float shadeTotal = 0.0;
  float shadeWeight = 0.0;
  for (int row = 0; row < 2; row++) {
    for (int column = 0; column < 2; column++) {
      vec2 corner = vec2(float(column), float(row));
      vec4 tap = texture2D(shade, (shadeCell + corner + 0.5) * shadeTexel);
      vec2 share = mix(1.0 - shadeMix, shadeMix, corner);
      float weight = share.x * share.y * (1.0 - smoothstep(0.0, ${((cinemaLook.shadeMatch * cinemaLook.occlusionFade[1]) / shaftLook.reach).toFixed(5)}, abs(tap.g - shadeKey))) + 0.0001;
      beam += unpacked(tap.ba) * share.x * share.y;
      shadeTotal += tap.r * weight;
      shadeWeight += weight;
    }
  }
  float open = shadeTotal / shadeWeight;
  float bare = step(abs(scene.a - ${unshaded.mark.toFixed(4)}), ${unshaded.band.toFixed(4)});
  color *= mix(1.0, pow(open, shadeStrength), solid * (1.0 - bare));
  if (haze > 0.0) {
    vec4 view = unprojection * vec4(sight * 2.0 - 1.0, depthValue * 2.0 - 1.0, 1.0);
    if (depthValue < 1.0) {
      color = airLight(color, view.xyz / view.w, solid * haze, scene.a);
      color = mix(color, closureLight(color, view.xyz / view.w), haze);
    } else color = mix(color, skyMist(color, view.xyz / view.w), haze);
  }
  color += sunColor * beam * shaftStrength;
  color += texture2D(glow, sight).rgb * glowStrength;
  color += sunFlare(sight) * haze;
  color *= (1.0 + lensBend.z) * mix(1.0, exposed, haze);
  vec3 mapped = color;
  #ifdef TONE_MAPPING
  mapped = toneMapping(color);
  #endif
  color = clamp(mapped, 0.0, 1.0);
  vec3 display = pow(color, vec3(0.4545));
  display = mix(display, display * display * (3.0 - 2.0 * display), contrast + noon * ${noonGrade.contrast.toFixed(3)});
  float luma = dot(display, vec3(0.2126, 0.7152, 0.0722));
  display = mix(vec3(luma), display, saturation);
  if (noon > 0.0) {
    float noonLuma = dot(display, vec3(0.2126, 0.7152, 0.0722));
    float leafChroma = display.g - display.b;
    float leaf = smoothstep(${noonGrade.leafFloor.toFixed(3)}, ${noonGrade.leafEdge.toFixed(3)}, leafChroma) * smoothstep(${noonGrade.leafLead[0].toFixed(3)}, ${noonGrade.leafLead[1].toFixed(3)}, display.g / max(display.r, 1e-3)) * solid;
    vec3 deep = mix(vec3(noonLuma), display * vec3(${noonGrade.leafTint.map((value) => value.toFixed(3)).join(', ')}), 1.0 + ${noonGrade.leafSaturation.toFixed(3)}) * ${noonGrade.leafDepth.toFixed(3)};
    display = mix(display, deep, leaf * noon);
    vec3 crisp = mix(vec3(noonLuma), display, 1.0 + ${noonGrade.skySaturation.toFixed(3)});
    crisp = mix(crisp, crisp * crisp * (3.0 - 2.0 * crisp), ${noonGrade.skyContrast.toFixed(3)}) * ${noonGrade.skyDepth.toFixed(3)};
    display = mix(display, crisp, (1.0 - solid) * noon);
    display = mix(display, max(display, vec3(${noonGrade.floor.toFixed(3)})), noon);
  }
  display = mix(display, nightTone(goldenTone(dayPunch(graded(display, white), day, toe), golden), night), haze);
  if (noon > 0.0) {
    vec4 skyRay = unprojection * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    float skyRise = dot(normalize(skyRay.xyz / skyRay.w), viewUp);
    float skyBlue = smoothstep(${noonGrade.skyBlue[0].toFixed(3)}, ${noonGrade.skyBlue[1].toFixed(3)}, display.b - display.r);
    float zenith = smoothstep(${noonGrade.zenith[0].toFixed(3)}, ${noonGrade.zenith[1].toFixed(3)}, skyRise) * skyBlue * (1.0 - solid);
    vec3 deepSky = vec3(${noonGrade.deepSky.map((value) => value.toFixed(3)).join(', ')});
    vec3 zenithColor = deepSky * dot(display, vec3(0.2126, 0.7152, 0.0722)) / dot(deepSky, vec3(0.2126, 0.7152, 0.0722)) * ${noonGrade.zenithDepth.toFixed(3)};
    display = mix(display, zenithColor, zenith * noon * ${noonGrade.zenithShare.toFixed(3)});
  }
  vec2 lens = (vUv - 0.5) * vec2(aspect, 1.0);
  display *= 1.0 - vignette * smoothstep(0.42, 1.05, length(lens));
  display = mix(display + (grain(gl_FragCoord.xy) - 0.5) / 255.0, grained(display, lensFrame), haze);
  gl_FragColor = vec4(pow(clamp(display, 0.0, 1.0), vec3(2.2)), 1.0);
  #include <colorspace_fragment>
}`,
    {
      source: { value: null },
      glow: { value: null },
      shade: { value: null },
      glowStrength: { value: cinemaLook.bloomStrength },
      shadeStrength: { value: cinemaLook.occlusionStrength },
      shadeTexel: { value: new THREE.Vector2(1, 1) },
      contrast: { value: cinemaLook.contrast },
      noon: { value: 0 },
      day: { value: 0 },
      white: { value: 0 },
      toe: { value: 0 },
      night: { value: 0 },
      golden: { value: 0 },
      saturation: { value: cinemaLook.saturation },
      vignette: { value: cinemaLook.vignette },
      aspect: { value: 1 },
      rush: { value: 0 },
      rushEdge: { value: 0 },
      previousClip: { value: this.shutter.previousClip },
      subjectFrame: { value: this.shutter.subjectFrame },
      subjectClip: { value: this.shutter.subjectClip },
      wheelFrame: { value: this.shutter.wheelFrame },
      hubData: { value: this.shutter.hubData },
      spin: { value: this.shutter.spin },
      subjectBounds: { value: this.shutter.bounds },
      depth: { value: null },
      unprojection: { value: new THREE.Matrix4() },
      cameraWorld: { value: new THREE.Matrix4() },
      sunDirection: { value: new THREE.Vector3(0, 1, 0) },
      sunColor: { value: new THREE.Color() },
      hazeColor: { value: new THREE.Color() },
      scatter: { value: new THREE.Vector3(1, 1, 1) },
      closureMist: { value: new THREE.Vector4() },
      ...skyUniforms,
      cloudShadow: { value: new THREE.Vector3() },
      mistBank: { value: 0 },
      airAloft: { value: 0 },
      airThin: { value: 0 },
      airDensity: { value: openAir.density },
      airFalloff: { value: openAir.falloff },
      valleyHaze: { value: openAir.valley },
      exposureMap: this.exposure.uniform,
      gradeLut: { value: this.lut },
      sunSpot: { value: new THREE.Vector3() },
      flareColor: { value: new THREE.Color() },
      lensFrame: { value: 0 },
      haze: { value: 1 },
      rushReach: { value: cinemaLook.rushReach },
      projection: { value: new THREE.Matrix4() },
      viewUp: { value: new THREE.Vector3(0, 1, 0) },
      lensRain: { value: 0 },
      lensTime: { value: 0 },
      paneGlass: this.pane.glass,
      paneSize: this.pane.size,
      paneWipe: this.pane.wipe,
      shaftStrength: { value: 0 },
    },
    true,
    developVertex,
  )
  private quad = new FullScreenQuad(this.bright)

  constructor(private renderer: THREE.WebGLRenderer) {
    for (const { texture } of [...this.bloom, ...this.rise]) lightFormat(texture, renderer)
  }

  resize() {
    this.renderer.getDrawingBufferSize(this.size)
    const width = Math.max(1, Math.round(this.size.x * this.scale))
    const height = Math.max(1, Math.round(this.size.y * this.scale))
    if (this.scene.width !== width || this.scene.height !== height) {
      this.scene.setSize(width, height)
      this.still = 0
    } else this.still++
    const moved = this.laid.width !== width || this.laid.height !== height
    const settled = this.still >= passLayout.settleFrames || !this.laid.width
    const drawing = !this.laidDrawing.equals(this.size)
    if (!drawing && this.laidBare === this.bare && !(moved && settled)) return
    this.laidDrawing.copy(this.size)
    this.laid.width = width
    this.laid.height = height
    this.laidBare = this.bare
    if (this.bare) {
      for (const target of [...this.bloom, ...this.rise, ...this.occlusion]) target.setSize(1, 1)
      return
    }
    let w = width
    let h = height
    for (const [index, target] of this.bloom.entries()) {
      w = Math.max(1, Math.floor(w / 2))
      h = Math.max(1, Math.floor(h / 2))
      target.setSize(w, h)
      this.rise[index]?.setSize(w, h)
    }
    for (const target of this.occlusion)
      target.setSize(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2)))
  }

  rest() {
    this.scene.setSize(1, 1)
    for (const target of [...this.bloom, ...this.rise, ...this.occlusion]) target.setSize(1, 1)
    this.laidDrawing.set(0, 0)
    this.laid.width = this.laid.height = 0
  }

  private draw(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = material
    this.renderer.setRenderTarget(target)
    this.quad.render(this.renderer)
  }

  private bind(material: THREE.ShaderMaterial, name: string, texture: THREE.Texture | null) {
    const uniform = material.uniforms[name]
    if (uniform) uniform.value = texture
  }

  private texel(material: THREE.ShaderMaterial, source: THREE.WebGLRenderTarget) {
    this.bind(material, 'source', source.texture)
    material.uniforms.texel?.value.set(1 / source.width, 1 / source.height)
  }

  warm() {
    const renderer = this.renderer
    const reset = renderer.info.autoReset
    renderer.info.autoReset = false
    for (const material of [this.bright, this.shrink, this.grow, this.veil, this.soften]) {
      this.draw(material, this.occlusion[0] ?? null)
    }
    this.develop.colorWrite = false
    this.draw(this.develop, null)
    this.develop.colorWrite = true
    renderer.setRenderTarget(null)
    renderer.info.autoReset = reset
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const renderer = this.renderer
    this.resize()
    renderer.setRenderTarget(this.scene)
    renderer.render(scene, camera)
    const reset = renderer.info.autoReset
    renderer.info.autoReset = false
    try {
      if (this.bare) {
        this.compose(camera, this.dark, this.clear, false)
        return
      }
      const first = this.bloom[0]
      if (!first) return
      this.texel(this.bright, this.scene)
      this.draw(this.bright, first)
      let previous = first
      for (let index = 1; index < this.bloom.length; index++) {
        const target = this.bloom[index] as THREE.WebGLRenderTarget
        this.texel(this.shrink, previous)
        this.draw(this.shrink, target)
        previous = target
      }
      let glow = previous
      for (let index = this.bloom.length - 2; index >= 0; index--) {
        const detail = this.bloom[index]
        const target = this.rise[index]
        if (!detail || !target) continue
        this.texel(this.grow, glow)
        this.bind(this.grow, 'detail', detail.texture)
        this.draw(this.grow, target)
        glow = target
      }
      const rough = this.occlusion[0]
      const smooth = this.occlusion[1]
      if (!rough || !smooth) return
      const veil = this.veil.uniforms
      const beams = shaftsGlow(this.air)
      const shadow = this.air.shadow
      const map = shadow?.map?.depthTexture ?? null
      this.bind(this.veil, 'depth', this.scene.depthTexture)
      this.bind(this.veil, 'sunShadow', map)
      veil.projection?.value.copy(camera.projectionMatrix)
      veil.unprojection?.value.copy(camera.projectionMatrixInverse)
      veil.cameraWorld?.value.copy(camera.matrixWorld)
      veil.sunDirection?.value.copy(this.air.sunDirection)
      if (shadow) veil.shadowMatrix?.value.copy(shadow.matrix)
      if (veil.shadowed) veil.shadowed.value = map ? 1 : 0
      if (veil.beams) veil.beams.value = beams ? 1 : 0
      veil.texel?.value.set(1 / rough.width, 1 / rough.height)
      this.draw(this.veil, rough)
      this.bind(this.soften, 'source', rough.texture)
      this.soften.uniforms.step?.value.set(1 / rough.width, 0)
      this.draw(this.soften, smooth)
      this.bind(this.soften, 'source', smooth.texture)
      this.soften.uniforms.step?.value.set(0, 1 / rough.height)
      this.draw(this.soften, rough)
      this.compose(camera, glow.texture, rough.texture, beams)
    } finally {
      renderer.setRenderTarget(null)
      renderer.info.autoReset = reset
    }
  }

  private compose(
    camera: THREE.PerspectiveCamera,
    glow: THREE.Texture,
    shade: THREE.Texture,
    beams: boolean,
  ) {
    const develop = this.develop.uniforms
    this.bind(this.develop, 'source', this.scene.texture)
    if (develop.shaftStrength)
      develop.shaftStrength.value = beams
        ? shaftLook.strength * this.finish * shaftDaylight(this.air)
        : 0
    this.bind(this.develop, 'glow', glow)
    this.bind(this.develop, 'shade', shade)
    const shadeImage = shade.image as { width?: number; height?: number } | undefined
    develop.shadeTexel?.value.set(1 / (shadeImage?.width || 1), 1 / (shadeImage?.height || 1))
    if (develop.aspect) develop.aspect.value = this.scene.width / this.scene.height
    if (develop.rush) develop.rush.value = this.shutter.sample(camera, this.rush * this.finish)
    if (develop.rushEdge) develop.rushEdge.value = this.rushEdge * this.finish
    if (develop.haze) develop.haze.value = this.finish
    if (develop.vignette) develop.vignette.value = cinemaLook.vignette * this.finish
    if (develop.contrast)
      develop.contrast.value =
        cinemaLook.contrast * this.finish * rainShare('contrast', this.air.gloom)
    if (develop.saturation)
      develop.saturation.value =
        cinemaLook.saturation * rainShare('saturation', this.air.gloom * this.finish)
    if (develop.noon)
      develop.noon.value = this.air.noon * this.finish * rainShare('noon', this.air.gloom)
    if (develop.day)
      develop.day.value = this.air.day * this.finish * rainShare('day', this.air.gloom)
    if (develop.toe)
      develop.toe.value = dayToe(this.air) * this.finish * rainShare('toe', this.air.gloom)
    if (develop.white) develop.white.value = this.air.white * this.finish
    if (develop.night) develop.night.value = this.air.night
    if (develop.golden)
      develop.golden.value =
        goldenAmount(this.air.sunDirection.y, this.air.veil, this.air.day) * this.finish
    this.bind(this.develop, 'depth', this.scene.depthTexture)
    develop.unprojection?.value.copy(camera.projectionMatrixInverse)
    develop.projection?.value.copy(camera.projectionMatrix)
    develop.viewUp?.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse)
    if (develop.lensRain) develop.lensRain.value = this.lensRain * this.finish
    if (develop.lensTime) develop.lensTime.value = this.lensTime
    develop.cameraWorld?.value.copy(camera.matrixWorld)
    develop.sunDirection?.value.copy(this.air.sunDirection)
    develop.sunColor?.value.copy(this.air.sunColor)
    develop.hazeColor?.value.copy(this.air.hazeColor)
    develop.closureMist?.value.copy(this.air.closure)
    develop.scatter?.value.copy(this.air.scatter)
    develop.cloudShadow?.value.copy(cloudShading(this.air))
    if (develop.mistBank) develop.mistBank.value = this.air.mist
    if (develop.airAloft) develop.airAloft.value = this.air.aloft
    if (develop.airThin) develop.airThin.value = this.air.thin
    if (develop.airDensity) develop.airDensity.value = this.air.density
    if (develop.airFalloff) develop.airFalloff.value = this.air.falloff
    if (develop.valleyHaze) develop.valleyHaze.value = this.air.valley
    sunOnScreen(develop.sunSpot?.value, camera, skyUniforms.skySun.value)
    develop.flareColor?.value.copy(this.air.sunColor).multiplyScalar(1 - this.air.veil)
    if (develop.lensFrame) develop.lensFrame.value = this.frame++ % 64
    this.exposure.aim(this.air)
    this.exposure.measure(this.renderer, this.scene.texture)
    this.draw(this.develop, null)
  }

  dispose() {
    this.scene.depthTexture?.dispose()
    this.scene.dispose()
    for (const target of [...this.bloom, ...this.rise, ...this.occlusion]) target.dispose()
    for (const material of [
      this.bright,
      this.shrink,
      this.grow,
      this.veil,
      this.soften,
      this.develop,
    ])
      material.dispose()
    this.quad.dispose()
    this.exposure.dispose()
    this.lut.dispose()
    this.dark.dispose()
    this.clear.dispose()
  }
}

export function skyAir() {
  return {
    sunDirection: new THREE.Vector3(0, 1, 0),
    sunColor: new THREE.Color(),
    hazeColor: new THREE.Color(),
    skylight: 0,
    scatter: new THREE.Vector3(1, 1, 1),
    closure: new THREE.Vector4(),
    clouds: 0.5,
    mist: 0,
    aloft: 0,
    thin: 0,
    density: openAir.density as number,
    falloff: openAir.falloff as number,
    valley: openAir.valley as number,
    veil: 0,
    noon: 0,
    day: 0,
    white: 0,
    night: 0,
    gloom: 0,
    time: 0,
    shadow: null as THREE.LightShadow | null,
  }
}

export type AerialAir = Pick<AtmosphereProfile, 'airDensity' | 'airFalloff' | 'valleyHaze'>

export function thickenAir(air: ReturnType<typeof skyAir>, aerial: AerialAir) {
  air.density = aerial.airDensity
  air.falloff = aerial.airFalloff
  air.valley = aerial.valleyHaze
}

export function dayToe(air: Pick<ReturnType<typeof skyAir>, 'day' | 'veil' | 'noon'>) {
  const { toe, lowSunToe, coverToe } = dayLook
  const sunny = lowSunToe + (1 - lowSunToe) * air.noon
  return air.day * toe * (sunny + (coverToe - sunny) * air.veil)
}

export function shaftDaylight(air: ReturnType<typeof skyAir>) {
  return Math.min(1, Math.max(0, (air.sunDirection.y - 0.02) / 0.08)) * (1 - air.clouds * 0.5)
}

export function shaftsGlow(air: ReturnType<typeof skyAir>) {
  const { r, g, b } = air.sunColor
  return Math.max(r, g, b) > 0 && shaftDaylight(air) > 0
}

const shading = new THREE.Vector3()

export function cloudShading(air: ReturnType<typeof skyAir>) {
  const sun = 0.2126 * air.sunColor.r + 0.7152 * air.sunColor.g + 0.0722 * air.sunColor.b
  const strength = airLook.cloudShade * Math.min(1, Math.max(0, sun * 2.2 - 0.1)) * (1 - air.veil)
  return shading.set(air.clouds, strength * Math.min(1, air.clouds * 2), air.time)
}

function blank(level: number) {
  const texture = new THREE.DataTexture(new Uint8Array([level, level, level, 255]), 1, 1)
  texture.needsUpdate = true
  return texture
}
