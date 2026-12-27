import * as THREE from 'three'
import { reflectSkyline } from './skyline'
import { paintSwatches } from './styling'

export const paintFinish = {
  environment: 1,
  skyline: 1.18,
  chase: 0.42,
  bonnet: 0.3,
  live: 1.18,
  liveSkyline: 0,
}

export const paintLayers = {
  plain: { base: 1, coat: 0.04, strength: 1.18, ripple: [0.25, 0.9] as const },
  deep: { base: 0.6, coat: 0.075, strength: 1.5, ripple: [0.2, 0.5] as const },
}

interface PaintShares {
  base: THREE.IUniform<number>
  coat: THREE.IUniform<number>
  ripple: THREE.IUniform<THREE.Vector2>
}

const layerShares = new WeakMap<THREE.Material, PaintShares>()

export function layerPaint(paint: THREE.Material, deep: number) {
  const { plain, deep: full } = paintLayers
  const mix = THREE.MathUtils.lerp
  const shares = layerShares.get(paint)
  if (shares) {
    shares.base.value = mix(plain.base, full.base, deep)
    shares.coat.value = mix(plain.coat, full.coat, deep)
    shares.ripple.value.set(
      mix(plain.ripple[0], full.ripple[0], deep),
      mix(plain.ripple[1], full.ripple[1], deep),
    )
  }
  return mix(plain.strength, full.strength, deep)
}

export const paintKinds = ['solid', 'metallic', 'pearl', 'matte'] as const
export type PaintKind = (typeof paintKinds)[number]

export interface PaintLook {
  metalness: number
  roughness: number
  clearcoat: number
  clearcoatRoughness: number
  flakes: number
  iridescence: number
}

export const paintLooks: Record<PaintKind, PaintLook> = {
  solid: {
    metalness: 0,
    roughness: 0.35,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    flakes: 0,
    iridescence: 0,
  },
  metallic: {
    metalness: 0.5,
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    flakes: 1,
    iridescence: 0,
  },
  pearl: {
    metalness: 0.22,
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    flakes: 0.45,
    iridescence: 0.3,
  },
  matte: {
    metalness: 0.08,
    roughness: 0.55,
    clearcoat: 0.1,
    clearcoatRoughness: 0.45,
    flakes: 0,
    iridescence: 0,
  },
}

export const paintFlakes = {
  scale: 900,
  glint: 9,
  sharpness: 900,
  sheen: 0.22,
  spread: 0.5,
  coverage: 0.12,
}
export const orangePeel = { scale: 70, amplitude: 0.00007 }
export const pearlFilm: [number, number] = [250, 400]

export const paintTone = { depth: 0.62, saturation: 1, floor: 0.012 }

const tone = { h: 0, s: 0, l: 0 }

export function tintPaint(paint: THREE.Color, color: THREE.ColorRepresentation) {
  paint.set(color).getHSL(tone)
  paint.setHSL(tone.h, tone.s * paintTone.saturation, tone.l).multiplyScalar(paintTone.depth)
  paint.r = Math.max(paint.r, paintTone.floor)
  paint.g = Math.max(paint.g, paintTone.floor)
  paint.b = Math.max(paint.b, paintTone.floor)
  return paint
}

const swatchKinds = new Map<string, PaintKind>(
  paintSwatches.map((swatch) => [swatch.color.toLowerCase(), swatch.finish]),
)
const probe = new THREE.Color()
const shade = { h: 0, s: 0, l: 0 }

export function paintKind(color: THREE.ColorRepresentation): PaintKind {
  probe.set(color)
  const known = swatchKinds.get(`#${probe.getHexString()}`)
  if (known) return known
  probe.getHSL(shade, THREE.SRGBColorSpace)
  if (shade.l > 0.86) return 'solid'
  if (shade.l < 0.12 || shade.s < 0.16) return 'metallic'
  if (shade.s > 0.55 && shade.l > 0.3) return 'solid'
  return 'metallic'
}

const flakeShare = new WeakMap<THREE.Material, { value: number }>()

export function finishPaint(paint: THREE.MeshStandardMaterial, color: THREE.ColorRepresentation) {
  tintPaint(paint.color, color)
  const look = paintLooks[paintKind(color)]
  paint.metalness = look.metalness
  paint.roughness = look.roughness
  if (paint instanceof THREE.MeshPhysicalMaterial) {
    paint.clearcoat = look.clearcoat
    paint.clearcoatRoughness = look.clearcoatRoughness
    paint.iridescence = look.iridescence
    paint.iridescenceThicknessMinimum = pearlFilm[0]
    paint.iridescenceThicknessMaximum = pearlFilm[1]
  }
  const share = flakeShare.get(paint)
  if (share) share.value = look.flakes
  return paint
}

const flakeCommon = `
uniform float paintFlakes;
uniform float paintBase;
uniform float paintCoat;
uniform vec2 paintRipple;
varying vec3 paintSpot;
varying mat3 paintTurn;
vec3 paintFlakeNormal = vec3(0.0, 0.0, 1.0);
float paintFlakeShare = 0.0;
vec3 paintHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float paintNoise(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec3 low = fract(cell * vec3(0.1031, 0.1030, 0.0973));
  vec3 high = fract((cell + 1.0) * vec3(0.1031, 0.1030, 0.0973));
  vec4 across = vec4(low.x, high.x, low.x, high.x);
  vec4 up = vec4(low.yy, high.yy);
  vec4 level = across * (up + 33.33) + up * (across + 33.33);
  vec4 near = level + low.z * (low.z + 33.33);
  vec4 far = level + high.z * (high.z + 33.33);
  vec4 corners = mix(
    fract((across + near + up + near) * (low.z + near)),
    fract((across + far + up + far) * (high.z + far)),
    f.z
  );
  vec2 edge = mix(corners.xz, corners.yw, f.x);
  return mix(edge.x, edge.y, f.y);
}
vec3 paintBump(vec3 surface, vec3 n, float height) {
  vec3 across = dFdx(surface);
  vec3 down = dFdy(surface);
  vec3 r1 = cross(down, n);
  vec3 r2 = cross(n, across);
  float det = dot(across, r1);
  vec3 grad = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
  return normalize(abs(det) * n - grad);
}`

const flakeLight = `
void RE_Direct_Flaked(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  if (paintFlakes <= 0.0) return;
  float paintLit = saturate(dot(geometryNormal, directLight.direction));
  vec3 paintHalf = normalize(directLight.direction + geometryViewDir);
  vec3 paintTint = material.specularColor / max(max(material.specularColor.r, max(material.specularColor.g, material.specularColor.b)), 0.001);
  float paintGlint = pow(saturate(dot(paintFlakeNormal, paintHalf)), ${paintFlakes.sharpness.toFixed(1)}) * ${paintFlakes.glint.toFixed(2)} * paintFlakeShare;
  float paintSheen = pow(saturate(dot(geometryNormal, paintHalf)), 18.0) * ${paintFlakes.sheen.toFixed(2)} * (paintFlakes - paintFlakeShare);
  reflectedLight.directSpecular += directLight.color * paintLit * (paintGlint + paintSheen) * mix(vec3(1.0), paintTint, 0.65);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Flaked`

const flakeSurface = `
if (paintFlakes > 0.0) {
vec3 paintCell = floor(paintSpot * ${paintFlakes.scale.toFixed(1)});
vec3 paintRoll = paintHash(paintCell + 17.0);
float paintFoot = length(fwidth(paintSpot)) * ${paintFlakes.scale.toFixed(1)};
paintFlakeShare = paintFlakes * step(${(1 - paintFlakes.coverage).toFixed(2)}, paintRoll.z) * (1.0 - smoothstep(0.7, 2.2, paintFoot));
paintFlakeNormal = normalize(normal + paintTurn * ((paintHash(paintCell) - 0.5) * ${(paintFlakes.spread * 2).toFixed(2)}));
}`

const peelSurface = `
#ifdef USE_CLEARCOAT
float paintPeelFade = 1.0 - smoothstep(paintRipple.x, paintRipple.y, length(fwidth(paintSpot)) * ${orangePeel.scale.toFixed(1)});
if (paintPeelFade > 0.0) {
  float paintPeel = paintNoise(paintSpot * ${orangePeel.scale.toFixed(1)}) * 0.65 + paintNoise(paintSpot * ${(orangePeel.scale * 2.3).toFixed(1)} + 7.0) * 0.35;
  clearcoatNormal = paintBump(-vViewPosition, clearcoatNormal, paintPeel * ${orangePeel.amplitude.toFixed(6)} * paintPeelFade);
}
#endif`

function flakePaint(material: THREE.MeshPhysicalMaterial) {
  const share = { value: 0 }
  flakeShare.set(material, share)
  const layers = {
    base: { value: paintLayers.plain.base },
    coat: { value: paintLayers.plain.coat },
    ripple: { value: new THREE.Vector2().fromArray(paintLayers.plain.ripple) },
  }
  layerShares.set(material, layers)
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shader.uniforms.paintFlakes = share
    shader.uniforms.paintBase = layers.base
    shader.uniforms.paintCoat = layers.coat
    shader.uniforms.paintRipple = layers.ripple
    shader.vertexShader =
      `varying vec3 paintSpot;\nvarying mat3 paintTurn;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\npaintSpot = position;\npaintTurn = normalMatrix;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${flakeCommon}`)
      .replace(
        '#include <lights_physical_pars_fragment>',
        `#include <lights_physical_pars_fragment>${flakeLight}`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoatF0 = vec3(paintCoat);
#endif`,
      )
      .replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
#if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
radiance *= paintBase;
#endif`,
      )
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${flakeSurface}`)
      .replace(
        '#include <clearcoat_normal_fragment_maps>',
        `#include <clearcoat_normal_fragment_maps>${peelSurface}`,
      )
  }
  material.customProgramCacheKey = () => `${key}-paint-flaked`
}

export function createPaint(color: THREE.ColorRepresentation) {
  const paint = new THREE.MeshPhysicalMaterial({ envMapIntensity: paintFinish.environment })
  flakePaint(paint)
  finishPaint(paint, color)
  reflectSkyline(paint, paintFinish.skyline)
  return paint
}
