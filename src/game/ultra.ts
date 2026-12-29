import { N8AOPostPass } from 'n8ao'
import {
  BlendFunction,
  BloomEffect,
  EdgeDetectionMode,
  Effect,
  EffectAttribute,
  EffectPass,
  SMAAEffect,
  SMAAPreset,
  VignetteEffect,
} from 'postprocessing'
import * as THREE from 'three'
import type { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { askPasses } from './ask-passes'
import {
  airChunk,
  brightFragment,
  cinemaLook,
  cloudShading,
  dayToe,
  lightFormat,
  reflectionTrace,
  shaftDaylight,
  shaftsGlow,
  skyAir,
  unshaded,
} from './cinema'
import { ExposureMeter, exposureChunk } from './exposure'
import {
  dayChunk,
  goldenAmount,
  goldenChunk,
  gradeChunk,
  gradeLut,
  nightChunk,
  rainShare,
} from './grade'
import { lensChunk, lensVertex, sunOnScreen } from './lens'
import { lensBendAt, lensRainChunk, RainPane } from './rain-pane'
import { LightShafts, shaftChunk, shaftLook } from './shafts'
import { expose, Shutter, shutterUniforms } from './shutter'
import { skyUniforms } from './sky'

export const ultraLook = {
  samples: 2,
  occlusionRadius: 1.5,
  occlusionFalloff: 1,
  occlusionStrength: 2.6,
  occlusionSamples: 16,
  bloomLevels: 6,
  bloomRadius: 0.6,
  bloomStrength: 1.6,
  contrast: 0.14,
  saturation: 1,
  vignetteOffset: 0.32,
  vignetteDarkness: 0.42,
} as const

class BrightMaterial extends THREE.ShaderMaterial {
  constructor() {
    super({
      uniforms: {
        inputBuffer: { value: null },
        texel: { value: new THREE.Vector2() },
        threshold: { value: cinemaLook.bloomThreshold },
        knee: { value: cinemaLook.bloomKnee },
      },
      vertexShader: `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`,
      fragmentShader: brightFragment('inputBuffer'),
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.NoBlending,
    })
  }

  set inputBuffer(texture: THREE.Texture | null) {
    const uniform = this.uniforms.inputBuffer
    if (uniform) uniform.value = texture
  }
}

type MipSteps = 'downsamplingMaterial' | 'upsamplingMaterial'
type MipLevels = 'downsamplingMipmaps' | 'upsamplingMipmaps'

class GlowEffect extends BloomEffect {
  active = true
  bright = new BrightMaterial()

  constructor() {
    super({
      blendFunction: BlendFunction.ADD,
      mipmapBlur: true,
      levels: ultraLook.bloomLevels,
      radius: ultraLook.bloomRadius,
      intensity: ultraLook.bloomStrength,
    })
    this.luminancePass.fullscreenMaterial.dispose()
    this.luminancePass.fullscreenMaterial = this.bright
    this.luminancePass.resolution.scale = 0.5
  }

  override update(renderer: THREE.WebGLRenderer, inputBuffer: THREE.WebGLRenderTarget) {
    if (!this.active) return
    this.bright.uniforms.texel?.value.set(1 / inputBuffer.width, 1 / inputBuffer.height)
    super.update(renderer, inputBuffer)
  }

  get stages() {
    const blur = this.mipmapBlurPass as unknown as Record<MipSteps, THREE.ShaderMaterial>
    return [this.bright, blur.downsamplingMaterial, blur.upsamplingMaterial]
  }

  lighten(renderer: THREE.WebGLRenderer) {
    const blur = this.mipmapBlurPass as unknown as Record<MipLevels, THREE.WebGLRenderTarget[]>
    const { renderTarget } = this.luminancePass as unknown as Record<
      'renderTarget',
      THREE.WebGLRenderTarget
    >
    for (const { texture } of [
      renderTarget,
      ...blur.downsamplingMipmaps,
      ...blur.upsamplingMipmaps,
    ])
      lightFormat(texture, renderer)
  }

  show(active: boolean) {
    this.active = active
    this.intensity = active ? ultraLook.bloomStrength : 0
  }
}

class LensEffect extends Effect {
  rush = new THREE.Uniform(0)
  rushEdge = new THREE.Uniform(0)
  previousClip = new THREE.Uniform(new THREE.Matrix4())
  subjectFrame = new THREE.Uniform(new THREE.Matrix4())
  subjectClip = new THREE.Uniform(new THREE.Matrix4())
  wheelFrame = new THREE.Uniform(new THREE.Matrix4())
  hubData = new THREE.Uniform(new THREE.Matrix4())
  spin = new THREE.Uniform(new THREE.Vector4())
  subjectBounds = new THREE.Uniform(new THREE.Vector3())
  lensRain = new THREE.Uniform(0)
  lensTime = new THREE.Uniform(0)
  pane = new RainPane()
  unprojection = new THREE.Uniform(new THREE.Matrix4())
  projection = new THREE.Uniform(new THREE.Matrix4())
  cameraWorld = new THREE.Uniform(new THREE.Matrix4())
  viewUp = new THREE.Uniform(new THREE.Vector3(0, 1, 0))
  sunDirection = new THREE.Uniform(new THREE.Vector3(0, 1, 0))
  sunColor = new THREE.Uniform(new THREE.Color())
  hazeColor = new THREE.Uniform(new THREE.Color())
  closureMist = new THREE.Uniform(new THREE.Vector4())
  scatter = new THREE.Uniform(new THREE.Vector3(1, 1, 1))
  cloudShadow = new THREE.Uniform(new THREE.Vector3())
  mistBank = new THREE.Uniform(0)
  airAloft = new THREE.Uniform(0)
  airThin = new THREE.Uniform(0)
  airDensity = new THREE.Uniform(0)
  airFalloff = new THREE.Uniform(0)
  valleyHaze = new THREE.Uniform(0)
  valleyDeck = new THREE.Uniform(new THREE.Vector4())
  valleyCourse = new THREE.Uniform(new THREE.Matrix4())
  valleyLine = new THREE.Uniform(new THREE.Matrix4())
  shafts = new THREE.Uniform<THREE.Texture | null>(null)
  shaftStrength = new THREE.Uniform(0)

  constructor() {
    super(
      'LensEffect',
      `
uniform float rush;
uniform float rushReach;
${shutterUniforms}
uniform mat4 unprojection;
uniform mat4 projection;
uniform mat4 cameraWorld;
uniform vec3 viewUp;
${airChunk}
${shaftChunk}
vec3 lensBend = vec3(0.0);
float grain(const in vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
}
float viewDepth(const in float value) {
  float clip = value * 2.0 - 1.0;
  return (unprojection[2][2] * clip + unprojection[3][2]) / (unprojection[2][3] * clip + unprojection[3][3]);
}
${lensRainChunk}
void mainUv(inout vec2 uv) {
  lensBend = ${lensBendAt('uv', (spot) => `readDepth(${spot})`)};
  uv += lensBend.xy;
}
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  float solid = clamp(inputColor.a, 0.0, 1.0);
  vec3 color = inputColor.rgb;
  ${expose('inputBuffer', 'uv', 'depth')}
  ${reflectionTrace('inputBuffer', 'depth', 'uv', 'inputColor')}
  if (depth < 1.0) {
    vec4 view = unprojection * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    color = closureLight(airLight(color, view.xyz / view.w, solid, inputColor.a, 1.0), view.xyz / view.w);
  } else {
    vec4 view = unprojection * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
    color = mix(color, skyMist(color, view.xyz / view.w), 1.0 - solid);
  }
  color += shaftLight(uv);
  outputColor = vec4(color * (1.0 + lensBend.z), inputColor.a);
}`,
      { attributes: EffectAttribute.DEPTH },
    )
    for (const name of [
      'rush',
      'rushEdge',
      'previousClip',
      'subjectFrame',
      'subjectClip',
      'wheelFrame',
      'hubData',
      'spin',
      'subjectBounds',
      'lensRain',
      'lensTime',
      'unprojection',
      'projection',
      'cameraWorld',
      'viewUp',
      'sunDirection',
      'sunColor',
      'hazeColor',
      'scatter',
      'closureMist',
      'cloudShadow',
      'mistBank',
      'airAloft',
      'airThin',
      'airDensity',
      'airFalloff',
      'valleyHaze',
      'valleyDeck',
      'valleyCourse',
      'valleyLine',
      'shafts',
      'shaftStrength',
    ] as const)
      this.uniforms.set(name, this[name])
    this.uniforms.set('paneGlass', this.pane.glass)
    this.uniforms.set('paneSize', this.pane.size)
    this.uniforms.set('paneWipe', this.pane.wipe)
    this.uniforms.set('rushReach', new THREE.Uniform(cinemaLook.rushReach))
    for (const [name, uniform] of Object.entries(skyUniforms)) this.uniforms.set(name, uniform)
  }
}

class GradeEffect extends Effect {
  exposureMap: THREE.Uniform<THREE.Texture | null>
  sunSpot = new THREE.Uniform(new THREE.Vector3())
  flareColor = new THREE.Uniform(new THREE.Color())
  lensFrame = new THREE.Uniform(0)
  day = new THREE.Uniform(0)
  white = new THREE.Uniform(0)
  toe = new THREE.Uniform(0)
  night = new THREE.Uniform(0)
  golden = new THREE.Uniform(0)
  contrast = new THREE.Uniform<number>(ultraLook.contrast)
  saturation = new THREE.Uniform<number>(ultraLook.saturation)

  constructor(exposure: ExposureMeter, lut: THREE.Data3DTexture) {
    super(
      'GradeEffect',
      `
#include <tonemapping_pars_fragment>
uniform float contrast;
uniform float saturation;
uniform float day;
uniform float white;
uniform float toe;
uniform float night;
uniform float golden;
${gradeChunk}
${dayChunk}
${nightChunk}
${goldenChunk}
${lensChunk}
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 light = (inputColor.rgb + sunFlare(uv)) * exposed;
  vec3 color = clamp(CustomToneMapping(light), 0.0, 1.0);
  vec3 display = pow(color, vec3(0.4545));
  display = mix(display, display * display * (3.0 - 2.0 * display), contrast);
  float luma = dot(display, vec3(0.2126, 0.7152, 0.0722));
  display = mix(vec3(luma), display, saturation);
  display = grained(nightTone(goldenTone(dayPunch(graded(display, white), day, toe), golden), night), lensFrame);
  outputColor = vec4(pow(clamp(display, 0.0, 1.0), vec3(2.2)), 1.0);
}`,
      {
        vertexShader: `
uniform sampler2D inputBuffer;
${exposureChunk}
${lensVertex}
void mainSupport(const in vec2 uv) {
  flareSeen = sunSeen(inputBuffer);
  exposed = exposureScale();
}`,
        uniforms: new Map<string, THREE.Uniform>([['gradeLut', new THREE.Uniform(lut)]]),
      },
    )
    this.exposureMap = exposure.uniform as THREE.Uniform<THREE.Texture | null>
    for (const name of [
      'exposureMap',
      'sunSpot',
      'flareColor',
      'lensFrame',
      'day',
      'white',
      'toe',
      'night',
      'golden',
      'contrast',
      'saturation',
    ] as const)
      this.uniforms.set(name, this[name])
  }
}

const occlusionQuads = [
  'depthDownsampleQuad',
  'effectShaderQuad',
  'poissonBlurQuad',
  'effectCompositerQuad',
] as const

type OcclusionQuad = (typeof occlusionQuads)[number]

const occlusionFade = 'finalAo = mix(finalAo, 1.0, fogFactor);'

export function spareGlass(material: THREE.ShaderMaterial) {
  material.fragmentShader = material.fragmentShader.replace(
    occlusionFade,
    `${occlusionFade}
        finalAo = mix(finalAo, 1.0, step(abs(sceneTexel.a - ${unshaded.mark.toFixed(4)}), ${unshaded.band.toFixed(4)}));`,
  )
  material.needsUpdate = true
}

const occlusionRow = 'for(int y = -1; y <= 1; y++) {'

export function trimLookup(material: THREE.ShaderMaterial) {
  material.fragmentShader = material.fragmentShader.replace(
    occlusionRow,
    `${occlusionRow}
                if (x * y != 0) continue;`,
  )
}

function buffer() {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
  })
  target.texture.generateMipmaps = false
  return target
}

function gradedBuffer() {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.UnsignedByteType,
    colorSpace: THREE.SRGBColorSpace,
    depthBuffer: false,
  })
  target.texture.generateMipmaps = false
  return target
}

export class UltraPipeline {
  scene = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: ultraLook.samples,
    depthTexture: new THREE.DepthTexture(1, 1),
  })
  rush = 0
  rushEdge = 0
  shutter = new Shutter()
  lensRain = 0
  get pane() {
    return this.lens.pane
  }
  lensTime = 0
  air = skyAir()
  exposure = new ExposureMeter()
  scale = 1
  private lut = gradeLut()
  private grade = new GradeEffect(this.exposure, this.lut)
  private frame = 0
  private shaded = buffer()
  private graded = gradedBuffer()
  private size = new THREE.Vector2()
  private occlusion: N8AOPostPass
  private lens = new LensEffect()
  private shafts = new LightShafts()
  private glow = new GlowEffect()
  private develop: EffectPass
  private smooth: EffectPass
  private edges = new SMAAEffect({
    preset: SMAAPreset.HIGH,
    edgeDetectionMode: EdgeDetectionMode.COLOR,
  })

  constructor(
    private renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
  ) {
    this.occlusion = new N8AOPostPass(scene, camera, 1, 1)
    const occlusion = this.occlusion.configuration
    occlusion.transparencyAware = false
    this.occlusion.autoDetectTransparency = false
    occlusion.halfRes = true
    occlusion.gammaCorrection = false
    occlusion.aoSamples = ultraLook.occlusionSamples
    occlusion.denoiseSamples = 8
    occlusion.aoRadius = ultraLook.occlusionRadius
    occlusion.distanceFalloff = ultraLook.occlusionFalloff
    occlusion.intensity = ultraLook.occlusionStrength
    trimLookup(this.occlusion.effectCompositerQuad.material)
    spareGlass(this.occlusion.effectCompositerQuad.material)
    this.occlusion.copyQuad.render = () => {}
    this.develop = new EffectPass(
      camera,
      this.lens,
      this.glow,
      this.grade,
      new VignetteEffect({
        offset: ultraLook.vignetteOffset,
        darkness: ultraLook.vignetteDarkness,
      }),
    )
    this.smooth = new EffectPass(camera, this.edges)
    this.smooth.renderToScreen = true
    this.smooth.dithering = true
    const alpha = renderer.getContext().getContextAttributes()?.alpha ?? false
    const depth = this.scene.depthTexture
    for (const pass of [this.occlusion, this.develop, this.smooth]) {
      pass.initialize(renderer, alpha, THREE.HalfFloatType)
      if (depth) pass.setDepthTexture(depth)
    }
    this.glow.lighten(renderer)
  }

  ask() {
    const quads = this.occlusion as unknown as Record<OcclusionQuad, FullScreenQuad>
    const mips = this.occlusion.depthMipAtlas as unknown as { quad: FullScreenQuad }
    askPasses(this.renderer, [
      ...[mips.quad, ...occlusionQuads.map((name) => quads[name])].map(
        ({ material }) => [material as THREE.Material, this.shaded] as const,
      ),
      ...[...this.shafts.stages, this.exposure.material, ...this.glow.stages].map(
        (material) => [material, this.shaded] as const,
      ),
      [this.develop.fullscreenMaterial, this.graded],
      [this.edges.edgeDetectionMaterial, this.shaded],
      [this.edges.weightsMaterial, this.shaded],
      [this.smooth.fullscreenMaterial, null],
    ])
  }

  tune(scale: number) {
    this.scale = scale
  }

  resize() {
    this.renderer.getDrawingBufferSize(this.size)
    const width = Math.max(1, Math.round(this.size.x * this.scale))
    const height = Math.max(1, Math.round(this.size.y * this.scale))
    if (this.scene.width === width && this.scene.height === height) return
    this.scene.setSize(width, height)
    this.graded.setSize(width, height)
    for (const pass of [this.occlusion, this.develop, this.smooth]) pass.setSize(width, height)
    this.shafts.resize(width, height)
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const renderer = this.renderer
    this.resize()
    renderer.setRenderTarget(this.scene)
    renderer.render(scene, camera)
    const reset = renderer.info.autoReset
    renderer.info.autoReset = false
    try {
      let source = this.scene
      if (this.occlusion.enabled) {
        this.occlusion.render(renderer, source, this.shaded)
        source = this.occlusion.outputTargetInternal
      }
      const lens = this.lens
      lens.rush.value = this.shutter.sample(camera, this.rush)
      lens.rushEdge.value = this.rushEdge
      lens.previousClip.value.copy(this.shutter.previousClip)
      lens.subjectFrame.value.copy(this.shutter.subjectFrame)
      lens.subjectClip.value.copy(this.shutter.subjectClip)
      lens.wheelFrame.value.copy(this.shutter.wheelFrame)
      lens.hubData.value.copy(this.shutter.hubData)
      lens.spin.value.copy(this.shutter.spin)
      lens.subjectBounds.value.copy(this.shutter.bounds)
      lens.lensRain.value = this.lensRain
      lens.lensTime.value = this.lensTime
      lens.unprojection.value.copy(camera.projectionMatrixInverse)
      lens.projection.value.copy(camera.projectionMatrix)
      lens.cameraWorld.value.copy(camera.matrixWorld)
      lens.viewUp.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse)
      lens.sunDirection.value.copy(this.air.sunDirection)
      lens.sunColor.value.copy(this.air.sunColor)
      lens.hazeColor.value.copy(this.air.hazeColor)
      lens.closureMist.value.copy(this.air.closure)
      lens.scatter.value.copy(this.air.scatter)
      lens.cloudShadow.value.copy(cloudShading(this.air))
      lens.mistBank.value = this.air.mist
      lens.airAloft.value = this.air.aloft
      lens.airThin.value = this.air.thin
      lens.airDensity.value = this.air.density
      lens.airFalloff.value = this.air.falloff
      lens.valleyHaze.value = this.air.valley
      lens.valleyDeck.value.copy(this.air.deck)
      lens.valleyCourse.value.copy(this.air.course)
      lens.valleyLine.value.copy(this.air.line)
      lens.shafts.value = shaftsGlow(this.air)
        ? this.shafts.render(
            renderer,
            this.scene.depthTexture,
            camera,
            this.air.sunDirection,
            this.air.shadow,
          )
        : null
      lens.shaftStrength.value = lens.shafts.value
        ? shaftLook.strength * shaftDaylight(this.air)
        : 0
      const grade = this.grade
      sunOnScreen(grade.sunSpot.value, camera, skyUniforms.skySun.value)
      grade.flareColor.value.copy(this.air.sunColor).multiplyScalar(1 - this.air.veil)
      grade.lensFrame.value = this.frame++ % 64
      grade.day.value = this.air.day * rainShare('day', this.air.gloom)
      grade.contrast.value = ultraLook.contrast * rainShare('contrast', this.air.gloom)
      grade.saturation.value = ultraLook.saturation * rainShare('saturation', this.air.gloom)
      grade.toe.value = dayToe(this.air) * rainShare('toe', this.air.gloom)
      grade.white.value = this.air.white
      grade.night.value = this.air.night
      grade.golden.value = goldenAmount(this.air.sunDirection.y, this.air.veil, this.air.day)
      this.exposure.aim(this.air)
      this.exposure.measure(renderer, source.texture)
      this.develop.render(renderer, source, this.graded, 0)
      this.smooth.render(renderer, this.graded, this.shaded, 0)
    } finally {
      renderer.setRenderTarget(null)
      renderer.info.autoReset = reset
    }
  }

  rest() {
    for (const target of [this.scene, this.shaded, this.graded]) target.setSize(1, 1)
    for (const pass of [this.occlusion, this.develop, this.smooth]) pass.setSize(1, 1)
    this.shafts.rest()
  }

  dispose() {
    this.scene.depthTexture?.dispose()
    this.scene.dispose()
    this.shaded.dispose()
    this.graded.dispose()
    this.glow.bright.dispose()
    this.exposure.dispose()
    this.lut.dispose()
    this.occlusion.depthMipAtlas.dispose()
    this.shafts.dispose()
    for (const pass of [this.occlusion, this.develop, this.smooth]) pass.dispose()
  }
}
