import * as THREE from 'three'
import lampLensUrl from '../assets/lamp-lens.webp'

function relief(material: THREE.MeshStandardMaterial, pattern: string) {
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shader.vertexShader = `varying vec3 casting;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
casting = position;`,
    )
    shader.fragmentShader = `varying vec3 casting;\n${shader.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
${pattern}`,
    )
  }
  material.customProgramCacheKey = () => key + pattern
}

export function rubber(material: THREE.MeshStandardMaterial) {
  material.color.set('#292928')
  material.roughness = 0.81
  relief(
    material,
    `
float shoulder = length(casting.yz);
float angle = atan(casting.y,casting.z);
float side = abs(casting.x);
float groove = abs(fract(side * 8.5 + 0.1) - 0.5);
float channel = 1.0 - smoothstep(0.055,0.12,groove);
float cleat = abs(fract(angle * 10.185916 + side*3.4)-0.5);
float slots = 1.0 - smoothstep(0.025,0.095,cleat);
float tread = smoothstep(0.91,0.98,shoulder);
float fine = 1.0-smoothstep(0.009,0.04,length(fwidth(casting)));
float bead = 1.0-smoothstep(0.003,0.013,abs(shoulder-0.84));
diffuseColor.rgb *= 1.0 + fine*(0.25*bead - 0.68*max(channel,slots)*tread) + 0.12*tread;`,
  )
}

export const lampReflector = {
  tile: 0.06,
  depth: 0.55,
  metalness: 0.88,
  tailMetalness: 0.18,
  tail: '#9c120b',
}

let reflector: THREE.Texture | null = null

function reflectorMap() {
  if (reflector) return reflector
  reflector = new THREE.TextureLoader().load(lampLensUrl)
  reflector.wrapS = reflector.wrapT = THREE.RepeatWrapping
  reflector.colorSpace = THREE.NoColorSpace
  reflector.anisotropy = 4
  return reflector
}

export function lampLens(material: THREE.MeshStandardMaterial, rear: boolean) {
  material.roughness = rear ? 0.2 : 0.14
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
totalEmissiveRadiance *= 0.6 + 0.55 * pow(lampCore, 4.0);`,
        )
  }
  material.customProgramCacheKey = () => `${key}-lamp-reflector-${rear ? 'tail' : 'head'}`
}
