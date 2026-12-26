import type * as THREE from 'three'
import { cloudShader } from './cloud-shade'

export const slowCloudReach = { pixel: 300, corner: 450 } as const

type Source = Pick<THREE.WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader'>

interface Lent {
  name: string
  when: string
}

export function slowClouds(shader: Source, lent?: Lent) {
  const held = lent?.name ?? 'slowCloud'
  const free = lent ? `${lent.when} && ` : ''
  const named = lent ? '' : `varying float ${held};\n`
  const near = (place: string, reach: number) =>
    `${free}dot(${place}, ${place}) < ${(reach ** 2).toFixed(1)}`
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', `${named}${cloudShader}void main() {`)
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
${lent ? '' : `${held} = 1.0;\n`}if (${near('mvPosition.xyz', slowCloudReach.corner)}) ${held} = cloudLight(mvPosition.xyz);`,
    )
  shader.fragmentShader = shader.fragmentShader.replace(
    'void main() {',
    `${named}#define cloudLight(place) (${near('vViewPosition', slowCloudReach.pixel)} ? clamp(${held}, 0.0, 1.0) : cloudLight(place))
void main() {`,
  )
}
