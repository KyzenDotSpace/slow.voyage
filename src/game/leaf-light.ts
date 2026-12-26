import { ShaderChunk, type WebGLProgramParametersWithUniforms } from 'three'
import { cloudShader } from './cloud-shade'
import { terrainLightShader } from './terrain-light'

type Shader = Pick<WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader'>

export const matteFit = {
  scatter: [0.07708, -0.21583, 0.276, -0.12435],
  gain: [1.00284, 0.09018, -0.01593],
} as const

function horner(terms: readonly number[], at: string) {
  return terms.reduceRight(
    (inner, term) => (inner ? `${term.toFixed(5)} + ${at} * (${inner})` : term.toFixed(5)),
    '',
  )
}

export function shadeByVertex(shader: Shader) {
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>\nvarying vec3 leafSky;\n${cloudShader}${terrainLightShader}`,
    )
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
leafSky = vec3(cloudLight(mvPosition.xyz), terrainLightAt(mvPosition.xyz));`,
    )
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <lights_physical_pars_fragment>',
    `#include <lights_physical_pars_fragment>
varying vec3 leafSky;
#define cloudLight( at ) leafSky.x
#define terrainLightAt( at ) leafSky.yz`,
  )
}

export const matteLight = `
float leafFacing;
float leafKept;
bool leafGlossy = false;
void RE_Direct_Matte(const in IncidentLight light, const in vec3 at, const in vec3 normal, const in vec3 view, const in vec3 coat, const in PhysicalMaterial material, inout ReflectedLight lit) {
  if (leafGlossy) {
    RE_Direct_Physical(light, at, normal, view, coat, material, lit);
    return;
  }
  float facing = dot(normal, light.direction);
  if (facing <= 0.0 || !light.visible) return;
  float halfway = sqrt(max(0.5 + 0.5 * dot(light.direction, view), 0.0));
  float gloss = 0.04 + 0.96 * exp2((-5.55473 * halfway - 6.98316) * halfway);
  vec3 power = light.color * (facing * RECIPROCAL_PI);
  lit.directDiffuse += power * material.diffuseContribution * (1.0 - gloss);
  lit.directSpecular += power * (gloss * 0.5 / max(facing + leafFacing, EPSILON) * (${horner(matteFit.gain, 'leafFacing')}));
}
void RE_IndirectDiffuse_Matte(const in vec3 irradiance, const in vec3 at, const in vec3 normal, const in vec3 view, const in vec3 coat, const in PhysicalMaterial material, inout ReflectedLight lit) {
  if (leafGlossy) {
    RE_IndirectDiffuse_Physical(irradiance, at, normal, view, coat, material, lit);
    return;
  }
  lit.indirectDiffuse += irradiance * BRDF_Lambert(material.diffuseContribution) * leafKept;
}
void RE_IndirectSpecular_Matte(const in vec3 radiance, const in vec3 irradiance, const in vec3 polish, const in vec3 at, const in vec3 normal, const in vec3 view, const in vec3 coat, const in PhysicalMaterial material, inout ReflectedLight lit) {
  if (leafGlossy) {
    RE_IndirectSpecular_Physical(radiance, irradiance, polish, at, normal, view, coat, material, lit);
    return;
  }
  vec3 level = irradiance * RECIPROCAL_PI;
  lit.indirectDiffuse += material.diffuseContribution * level * leafKept;
  lit.indirectSpecular += level * (1.0 - leafKept);
}
#undef RE_Direct
#undef RE_IndirectDiffuse
#undef RE_IndirectSpecular
#define RE_Direct RE_Direct_Matte
#define RE_IndirectDiffuse RE_IndirectDiffuse_Matte
#define RE_IndirectSpecular RE_IndirectSpecular_Matte
#ifdef USE_ENVMAP
vec3 leafRadiance(const in vec3 view, const in vec3 normal, const in float rough, const in vec3 soft) {
  if (leafGlossy) return getIBLRadiance(view, normal, rough);
  return soft * RECIPROCAL_PI;
}
#define getIBLRadiance( view, normal, rough ) leafRadiance( view, normal, rough, iblIrradiance )
#endif`

export function lightMatte(shader: Shader, glossy = 'false') {
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <lights_physical_pars_fragment>',
      `#include <lights_physical_pars_fragment>${matteLight}`,
    )
    .replace(
      '#include <lights_fragment_begin>',
      `leafFacing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
leafKept = 1.0 - (${horner(matteFit.scatter, 'leafFacing')});
leafGlossy = ${glossy};
if (leafGlossy) {
  material.dfg = texture2D(dfgLUT, vec2(material.roughness, leafFacing)).rg;
  material.multiScatteringCompensation = 1.0 + material.specularColorBlended * (1.0 / (material.dfg.x + material.dfg.y) - 1.0);
}
#undef STANDARD
#include <lights_fragment_begin>
#define STANDARD`,
    )
}

export function skipSun(shader: Shader, hidden = 'false') {
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <lights_physical_pars_fragment>',
      `#include <lights_physical_pars_fragment>
#if NUM_DIR_LIGHTS > 0
bool leafSunless = false;
void leafSun(const in DirectionalLight source, const in vec3 lamps, const in vec3 normal, out IncidentLight light) {
  light.color = source.color;
  light.direction = source.direction;
  light.visible = dot(normal, source.direction) > 0.0 && (!leafSunless || lamps.r + lamps.g + lamps.b > 0.0);
}
#define getDirectionalLightInfo( source, light ) leafSun( source, reflectedLight.directDiffuse, normal, light )
#endif`,
    )
    .replace(
      '#include <lights_fragment_begin>',
      `#if NUM_DIR_LIGHTS > 0
leafSunless = ${hidden};
#endif
#include <lights_fragment_begin>`,
    )
}

export function hazeByVertex(shader: Shader) {
  const veil = ShaderChunk.fog_fragment
    .replaceAll('gl_FragColor', 'hazed')
    .replaceAll('fogColor', 'vec3( 1.0 )')
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
#ifdef USE_FOG
varying vec3 leafHaze;
#ifdef FOG_EXP2
uniform float fogDensity;
#else
uniform float fogNear;
uniform float fogFar;
#endif
#endif`,
    )
    .replace(
      '#include <fog_vertex>',
      `#include <fog_vertex>
vec4 hazed = vec4(0.0, 0.0, 0.0, 1.0);
${veil}
#ifdef USE_FOG
leafHaze = hazed.rgb;
#endif`,
    )
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <fog_pars_fragment>',
      '#include <fog_pars_fragment>\n#ifdef USE_FOG\nvarying vec3 leafHaze;\n#endif',
    )
    .replace(
      '#include <fog_fragment>',
      '#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, leafHaze);\n#endif',
    )
}
