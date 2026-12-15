import type * as THREE from 'three'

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

export function lampLens(material: THREE.MeshStandardMaterial, rear: boolean) {
  material.roughness = 0.19
  if (rear) material.color.set('#7b1010')
  relief(
    material,
    `
vec2 ribs = casting.xy * vec2(54.0,42.0);
vec2 bevel = abs(fract(ribs)-0.5);
float detail = 1.0-smoothstep(0.15,0.82,max(fwidth(ribs.x),fwidth(ribs.y)));
float prism = smoothstep(0.24,0.45,max(bevel.x,bevel.y));
float inset = clamp(0.58+casting.y*1.4,0.22,1.0);
float lens = inset*(1.0+detail*(0.36-prism*0.72));
diffuseColor.rgb *= lens;
totalEmissiveRadiance *= lens;`,
  )
}
