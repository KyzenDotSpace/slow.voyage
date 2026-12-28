import type * as THREE from 'three'
import { type CragTones, cragLook } from './crag'
import { drawRank, rankMaterial } from './draw-order'
import { MeadowMaterial } from './ground'
import { landscapeProfiles } from './landscapes'
import { programKey } from './shader-choice'
import type { Waterfall } from './waterfalls'
import { woodlandCoverage } from './woodland'
import type { Settings, World } from './world'

export function cragTones(
  world: World,
  fall: Waterfall,
  tones: Omit<CragTones, 'grove'>,
): CragTones {
  const { landscape, seed } = world.settings
  const grove = landscapeProfiles[landscape].woodland
    ? woodlandCoverage(fall.foot.x, fall.foot.s, seed, landscape)
    : 0
  return { ...tones, grove }
}

export function softGlint(shine: number) {
  return (shine * cragLook.glint) / (cragLook.glint + shine)
}

const vector = (values: readonly number[]) =>
  `vec3(${values.map((value) => value.toFixed(3)).join(', ')})`

export function cragMaterial(
  ground: MeadowMaterial,
  texture: THREE.Texture,
  settings: Settings,
  software: boolean,
) {
  const material = new MeadowMaterial(texture, settings, software, ground)
  delete material.defines?.FIELD_OPEN
  const write = material.write
  const key = programKey(material)
  material.write = (shader) => {
    write.call(material, shader)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
float cragWet = clamp((fieldRoadDistance - ${cragLook.dry.toFixed(1)}) / ${cragLook.wet.toFixed(1)}, 0.0, 1.0);
float cragStain = smoothstep(0.3, 0.72, cragWet + (fieldVariation - 0.5) * 0.7);
float cragDamp = smoothstep(0.08, 0.35, cragWet) * (1.0 - smoothstep(0.6, 0.95, cragWet));
float cragTooth = clamp(dot(diffuseColor.rgb, vec3(0.333)) / max(dot(fieldRock, vec3(0.333)), 0.01), 0.3, 1.7);
float cragMoss = cragDamp * smoothstep(0.5, 0.74, (cragTooth - 1.0) * 0.16 + fieldVariation * 0.75 + fieldDrift * 0.2 + max(fieldNormal.y, 0.0) * 0.32) * (1.0 - fieldFrost);
diffuseColor.rgb = mix(diffuseColor.rgb, sheerGround * vec3(0.42, 0.46, 0.34) * (0.35 + cragTooth * 0.65), cragMoss * rockBlend * ${cragLook.moss.toFixed(2)});
diffuseColor.rgb *= mix(vec3(mix(1.0, ${cragLook.bleached.toFixed(2)}, rockBlend)), ${vector(cragLook.soaked)}, cragStain) * (1.0 - ${cragLook.hollow.toFixed(2)} * clamp(fieldBankHeight, 0.0, 1.0));
roughnessFactor *= 1.0 - ${cragLook.gloss.toFixed(2)} * cragStain;`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      'vec3 totalSpecular =',
      `reflectedLight.directSpecular *= ${cragLook.glint.toFixed(2)} / (${cragLook.glint.toFixed(2)} + dot(reflectedLight.directSpecular, vec3(0.333)));
vec3 totalSpecular =`,
    )
  }
  material.customProgramCacheKey = () => `${key()}-waterfall-crag`
  return rankMaterial(material, drawRank.verge) as MeadowMaterial
}
