import * as THREE from 'three'
import lampLensUrl from '../assets/lamp-lens.avif'
import { expectArrival } from './arrivals'
import { loadImage } from './steady-load'

export const rubberLook = {
  color: '#212120',
  tread: 0.9,
  wall: 0.74,
  plaque: 0.58,
  dust: 0.09,
  bulge: 0.055,
  flatten: 0.01,
}

const sidewall = `
float shoulder = length(casting.yz);
float angle = atan(casting.y, casting.z);
float side = abs(casting.x);
float groove = abs(fract(side * 8.5 + 0.1) - 0.5);
float channel = 1.0 - smoothstep(0.055, 0.12, groove);
float cleat = abs(fract(angle * 10.185916 + side * 3.4) - 0.5);
float slots = 1.0 - smoothstep(0.025, 0.095, cleat);
float tread = smoothstep(0.91, 0.98, shoulder);
float fine = 1.0 - smoothstep(0.009, 0.04, length(fwidth(casting)));
float bead = 1.0 - smoothstep(0.003, 0.013, abs(shoulder - 0.84));
float wallBand = (1.0 - tread) * smoothstep(0.74, 0.79, shoulder);
float striation = 0.5 + 0.5 * sin(shoulder * 620.0);
float plaqueTurn = abs(fract(angle * 1.2732395) - 0.5);
float plaque = wallBand * (1.0 - smoothstep(0.17, 0.2, plaqueTurn)) * smoothstep(0.785, 0.795, shoulder) * (1.0 - smoothstep(0.875, 0.885, shoulder));
float ridge = wallBand * (1.0 - smoothstep(0.002, 0.008, abs(shoulder - 0.895)));
diffuseColor.rgb *= 1.0 + fine * (0.25 * bead + 0.18 * ridge - 0.68 * max(channel, slots) * tread + 0.05 * (striation - 0.5) * wallBand * (1.0 - plaque)) + 0.12 * tread - 0.06 * plaque;
float rubberDust = smoothstep(0.8, 0.95, shoulder) * (1.0 - 0.6 * tread) * ${rubberLook.dust.toFixed(3)};
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.185, 0.165), rubberDust);`

const rubberRough = `
float rubberRough = mix(mix(${rubberLook.wall.toFixed(2)}, ${rubberLook.tread.toFixed(2)}, tread), ${rubberLook.plaque.toFixed(2)}, plaque);
roughnessFactor = clamp(roughnessFactor + rubberRough - roughness + 0.04 * fine * (striation - 0.5) * wallBand + rubberDust * 1.5, 0.0, 1.0);`

const deflect = `
vec3 tyreDown = (vec4(0.0, -1.0, 0.0, 0.0) * modelMatrix).xyz;
vec2 tyreDrop = tyreDown.yz / max(length(tyreDown.yz), 1e-5);
float tyreRadius = length(transformed.yz);
float tyreFacing = dot(transformed.yz, tyreDrop) / max(tyreRadius, 1e-5);
float tyreNear = smoothstep(0.7, 1.0, tyreFacing);
float tyreWall = smoothstep(0.74, 0.84, tyreRadius) * (1.0 - smoothstep(0.93, 1.0, tyreRadius));
transformed.x *= 1.0 + ${rubberLook.bulge.toFixed(3)} * tyreNear * tyreNear * tyreWall;
float tyreSink = max(0.0, dot(transformed.yz, tyreDrop) - (1.0 - ${rubberLook.flatten.toFixed(3)}));
transformed.yz -= tyreDrop * tyreSink * tyreNear;`

export function rubber(material: THREE.MeshStandardMaterial, deform = false) {
  material.color.set(rubberLook.color)
  material.roughness = rubberLook.tread
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shader.vertexShader = `varying vec3 casting;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
casting = position;${deform ? deflect : ''}`,
    )
    shader.fragmentShader = `varying vec3 casting;\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>${sidewall}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>${rubberRough}`)
  }
  material.customProgramCacheKey = () => `${key}-rubber-wall${deform ? '-deflect' : ''}`
}

export const lampReflector = {
  tile: 0.06,
  depth: 0.55,
  metalness: 0.88,
  tailMetalness: 0.18,
  tail: '#9c120b',
  cup: [0.04, 0.5],
  pitch: 0.075,
  even: 0.3,
  dim: [0.22, 0.62],
  bright: [2.5, 1.5],
  heat: 6,
  blade: [0.4, 1],
  bladeHeat: [0.95, 1.9],
  bladeOnFilm: { tail: [0.6, 0.02, 0.01], brake: [4, 0.07, 0.03], from: 0.35, full: 0.9 },
  glass: 0.08,
} as const

let reflector: THREE.Texture | null = null

function reflectorMap() {
  if (reflector) return reflector
  let settle = () => {}
  expectArrival(new Promise<void>((resolve) => (settle = resolve)))
  const texture = new THREE.Texture()
  reflector = texture
  loadImage(lampLensUrl)
    .then((image) => {
      texture.image = image
      texture.needsUpdate = true
    })
    .catch(() => {})
    .finally(settle)
  reflector.wrapS = reflector.wrapT = THREE.RepeatWrapping
  reflector.colorSpace = THREE.NoColorSpace
  reflector.anisotropy = 4
  return reflector
}

export function lampLens(material: THREE.MeshStandardMaterial, rear: boolean, blade = false) {
  material.roughness = rear ? lampReflector.glass : 0.14
  material.metalness = rear ? lampReflector.tailMetalness : lampReflector.metalness
  material.color.set(rear ? lampReflector.tail : '#d9dcde')
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  const map = { value: reflectorMap() }
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shader.uniforms.lampReflector = map
    shader.vertexShader =
      `varying vec3 casting;\nvarying vec3 lampFacing;\nvarying mat3 lampTurn;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
casting = position;
lampFacing = objectNormal;
lampTurn = normalMatrix;`,
      )
    shader.fragmentShader =
      `varying vec3 casting;\nvarying vec3 lampFacing;\nvarying mat3 lampTurn;\nuniform sampler2D lampReflector;\n${shader.fragmentShader}`
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
vec3 lampAxis = abs(lampFacing);
bool lampSide = lampAxis.x > max(lampAxis.y, lampAxis.z);
bool lampFlat = !lampSide && lampAxis.y > lampAxis.z;
vec2 lampAt = lampSide ? casting.zy : lampFlat ? casting.xz : casting.xy;
vec3 lampU = lampSide ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
vec3 lampV = lampFlat ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
vec3 lampTilt = texture2D(lampReflector, lampAt / ${lampReflector.tile.toFixed(3)}).xyz * 2.0 - 1.0;
vec3 lampBent = lampTurn * (lampU * lampTilt.x + lampV * lampTilt.y);
normal = normalize(normal * max(lampTilt.z, 0.2) + lampBent * ${lampReflector.depth.toFixed(2)});
float lampCore = clamp(lampTilt.z, 0.0, 1.0);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
${
  blade
    ? `float bladeHeat = clamp(max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b)) / ${lampReflector.heat.toFixed(1)}, 0.0, 1.0);
float lampFace = pow(clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 0.7);
totalEmissiveRadiance *= mix(${lampReflector.blade[0].toFixed(2)}, ${lampReflector.blade[1].toFixed(2)}, lampFace) * mix(${lampReflector.bladeHeat[0].toFixed(2)}, ${lampReflector.bladeHeat[1].toFixed(2)}, bladeHeat) * (0.94 + 0.06 * lampCore);
#ifdef TONE_MAPPING
totalEmissiveRadiance = min(totalEmissiveRadiance, mix(vec3(${lampReflector.bladeOnFilm.tail.map((v) => v.toFixed(2))}), vec3(${lampReflector.bladeOnFilm.brake.map((v) => v.toFixed(2))}), smoothstep(${lampReflector.bladeOnFilm.from}, ${lampReflector.bladeOnFilm.full}, bladeHeat)));
#endif`
    : rear
      ? `vec2 lampCell = lampAt / ${lampReflector.pitch.toFixed(3)};
float lampCup = 1.0 - smoothstep(${lampReflector.cup[0].toFixed(2)}, ${lampReflector.cup[1].toFixed(2)}, length(fract(lampCell) - 0.5));
lampCup = mix(${lampReflector.even.toFixed(2)}, lampCup * lampCup, clamp(1.5 - length(fwidth(lampCell)) * 4.0, 0.0, 1.0));
float lampHeat = clamp(max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b)) / ${lampReflector.heat.toFixed(1)}, 0.0, 1.0);
totalEmissiveRadiance *= mix(mix(${lampReflector.dim[0].toFixed(2)}, ${lampReflector.dim[1].toFixed(2)}, lampHeat), mix(${lampReflector.bright[0].toFixed(2)}, ${lampReflector.bright[1].toFixed(2)}, lampHeat), lampCup);`
      : 'totalEmissiveRadiance *= 0.6 + 0.55 * pow(lampCore, 4.0);'
}`,
        )
  }
  material.customProgramCacheKey = () =>
    `${key}-lamp-reflector-${blade ? 'blade' : rear ? 'tail' : 'head'}`
}
