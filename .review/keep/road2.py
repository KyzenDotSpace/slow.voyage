exec(open('/tmp/step2.py').read().split("sub('src")[0])
sub('src/game/known-place.ts',[
("export function lightFromPlace(","""const carried = `varying vec2 cornerLight;
`
const uniforms = terrainLightShader.slice(0, terrainLightShader.indexOf(asked))

export function lightFromCorners(
  shader: Pick<THREE.WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader'>,
  place: string,
) {
  if (!THREE.ShaderChunk.lights_pars_begin.includes(asked)) return
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', `${uniforms}${carried}${placedLight}\\nvoid main() {`)
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>\\ncornerLight = terrainLightOver(${place});`,
    )
  shader.fragmentShader = shader.fragmentShader.replace(
    'void main() {',
    `${carried}#define terrainLightAt(away) cornerLight\\nvoid main() {`,
  )
}

export function lightFromPlace("""),
])
sub('src/game/road-surface.ts',[
("""shader.fragmentShader = plainLight(
        steadyLamps(litUnder(shader.fragmentShader, 'roadOpen')),
        'roadPosition',
      )""","shader.fragmentShader = plainLight(steadyLamps(litUnder(shader.fragmentShader, 'roadOpen')))\n      lightFromCorners(shader, 'roadPosition')"),
("import { dippedPattern, headBeam } from './lamps'","import { lightFromCorners } from './known-place'\nimport { dippedPattern, headBeam } from './lamps'"),
("""float roadLine(float offset, float width) {
  float reach = max(width, min(fwidth(offset), roadFoot * 6.0) * 1.3);""","""float roadLineOver(float offset, float width, float spread) {
  float reach = max(width, min(spread, roadFoot * 6.0) * 1.3);"""),
("""reach * 0.5, reach, abs(offset))) * min(1.0, width / reach * 1.6);
}
""","""reach * 0.5, reach, abs(offset))) * min(1.0, width / reach * 1.6);
}
float roadLine(float offset, float width) {
  return roadLineOver(offset, width, fwidth(offset));
}
"""),
("export const drySheen = ","export const roadTiltLeast = 0.001\n\nexport const drySheen = "),
])
