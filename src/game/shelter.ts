import * as THREE from 'three'
import { type CrossingWorld, crossingLayout, shelterLayout, tunnelPath } from './crossings'
import { worldZ } from './origin'
import { programKey } from './shader-choice'

export const shelterLight = {
  glow: [0.4, 0.35, 0.28],
  pool: 0.32,
  floor: 0.45,
  environment: 0.1,
  exposure: 1.3,
  adapt: 2,
  lamps: 0.3,
  hold: 4,
}

export const shelterField = {
  shelterPath: {
    value: Array.from({ length: shelterLayout.points }, () => new THREE.Vector3()),
  },
  shelterShape: { value: new THREE.Vector4(0, 0, shelterLayout.ramp, 0) },
}

export function placeShelter(world: CrossingWorld, s: number) {
  const path = tunnelPath(world, s)
  const shape = shelterField.shelterShape.value
  if (!path) {
    shape.w = 0
    return
  }
  for (const [index, point] of path.points.entries())
    shelterField.shelterPath.value[index]?.set(point.x, point.y, worldZ(point.s))
  shape.set(path.width, path.roof, shelterLayout.ramp, 1)
}

export function shareShelter(uniforms: Record<string, THREE.IUniform>) {
  uniforms.shelterPath = shelterField.shelterPath
  uniforms.shelterShape = shelterField.shelterShape
}

export const shelterShader = `
uniform vec3 shelterPath[${shelterLayout.points}];
uniform vec4 shelterShape;
float shelterAlong = 0.0;
float shelterAt(vec3 place) {
  if (shelterShape.w < 0.5) return 0.0;
  float nearest = 1e9;
  float along = 0.0;
  float total = 0.0;
  float rise = 0.0;
  for (int index = 0; index < ${shelterLayout.points - 1}; index++) {
    vec3 from = shelterPath[index];
    vec3 to = shelterPath[index + 1];
    vec2 run = to.xz - from.xz;
    float span = length(run);
    float t = clamp(dot(place.xz - from.xz, run) / max(span * span, 1e-4), 0.0, 1.0);
    float gap = length(place.xz - (from.xz + run * t));
    if (gap < nearest) {
      nearest = gap;
      along = total + span * t;
      rise = place.y - mix(from.y, to.y, t);
    }
    total += span;
  }
  shelterAlong = along;
  float inside = smoothstep(0.0, shelterShape.z, min(along, total - along));
  float beside = 1.0 - smoothstep(shelterShape.x - 0.4, shelterShape.x + 0.4, nearest);
  float under = 1.0 - smoothstep(shelterShape.y - 0.4, shelterShape.y + 0.4, rise);
  return inside * beside * under * step(-1.5, rise);
}
float shelterPool() {
  float phase = mod(shelterAlong - ${(crossingLayout.tunnel.lamp / 2).toFixed(2)}, ${crossingLayout.tunnel.lamp.toFixed(2)});
  float gap = min(phase, ${crossingLayout.tunnel.lamp.toFixed(2)} - phase) / ${(crossingLayout.tunnel.lamp * shelterLight.pool).toFixed(3)};
  return ${shelterLight.floor.toFixed(2)} + exp(-gap * gap);
}
`

function unit(value: number) {
  return Math.min(1, Math.max(0, value))
}

export function uncovered(shelter: number) {
  return 1 - unit(shelter)
}

export function coveredExposure(shelter: number) {
  return 1 + (shelterLight.exposure - 1) * unit(shelter)
}

export function tunnelLamps(held: number, shelter: number, dt: number) {
  return shelter > shelterLight.lamps ? shelterLight.hold : Math.max(0, held - dt)
}

const directSun = 'getDirectionalLightInfo( directionalLight, directLight );'

export function litUnder(fragment: string, open: string) {
  const begin = THREE.ShaderChunk.lights_fragment_begin.replace(
    directSun,
    `${directSun}\n\t\tdirectLight.color *= ${open};`,
  )
  return fragment.replace('#include <lights_fragment_begin>', begin).replace(
    '#include <lights_fragment_maps>',
    `#include <lights_fragment_maps>
irradiance = mix(vec3(${shelterLight.glow.map((value) => value.toFixed(3)).join(', ')}) * shelterPool(), irradiance, ${open});
terrainLit = mix(vec2(1.0), terrainLit, ${open});
iblIrradiance *= mix(${shelterLight.environment.toFixed(3)}, 1.0, ${open});
#if defined( RE_IndirectSpecular )
radiance *= mix(${shelterLight.environment.toFixed(3)}, 1.0, ${open});
#endif`,
  )
}

const sheltered = new WeakSet<THREE.Material>()

export function shelterLit(material: THREE.Material) {
  if (sheltered.has(material) || !('isMeshStandardMaterial' in material)) return
  sheltered.add(material)
  const compile = material.onBeforeCompile
  const key = programKey(material)
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shareShelter(shader.uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 shelterPlace;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vec4 shelterLocal = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
shelterLocal = instanceMatrix * shelterLocal;
#endif
shelterPlace = (modelMatrix * shelterLocal).xyz;`,
      )
    shader.fragmentShader = litUnder(
      shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\n${shelterShader}\nvarying vec3 shelterPlace;`,
        )
        .replace(
          '#include <lights_fragment_begin>',
          'float shelterOpen = 1.0 - shelterAt(shelterPlace);\n#include <lights_fragment_begin>',
        ),
      'shelterOpen',
    )
  }
  material.customProgramCacheKey = () => `${key()}-sheltered`
}

export function shelteredMaterial<Material extends THREE.Material>(material: Material) {
  shelterLit(material)
  return material
}
