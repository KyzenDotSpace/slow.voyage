import type * as THREE from 'three'
import { openGroundLight, stockLeaves } from './leafage'
import type { Leafage, PlantGrade, Tone } from './scenes/scene'

export const barkTone = 1.15

type Swaps = readonly (readonly [from: string, to: string])[]

export const groundSwaps: Swaps = [
  ['uniform vec3 leafTurned;', 'uniform vec4 leafTurned;'],
  ['leafTurned, foliageTurned)', 'leafTurned.rgb, foliageTurned)'],
  [
    '#include <opaque_fragment>',
    `#if NUM_HEMI_LIGHTS > 0
outgoingLight += diffuseColor.rgb * (hemisphereLights[0].groundColor.r * leafTurned.a);
#endif
#include <opaque_fragment>`,
  ],
]

export const oliveSwaps: Swaps = [
  ['uniform vec3 leafTone;', 'uniform vec4 leafTone;'],
  ['mix(leafTone, ', 'mix(leafTone.rgb, '],
  [
    '1.0 - sampledDiffuseColor.b / max(sampledDiffuseColor.r, 0.001))',
    '1.0 - sampledDiffuseColor.b / max(sampledDiffuseColor.r, 0.001) + leafTone.a)',
  ],
  [', vec3(0.8), foliageSnow)', ', vec3(0.8), max(foliageSnow, leafTone.a))'],
  ['uniform vec3 stemTone;', 'uniform vec4 stemTone;'],
  ['vec4(stemTone * (', 'vec4(stemTone.rgb * ('],
  [` * ${barkTone.toFixed(2)} * mix(vec3(`, ' * stemTone.a * mix(vec3('],
]

export const barkLight = { gain: 2.8, ridge: 0.08, tone: [1.1, 1, 0.85] } as const

export const barkSwaps: Swaps = [
  [
    'float foliageDim =',
    `float barkRidge = diffuseColor.g * ${(1 / barkLight.ridge).toFixed(1)};
float barkPale = barkRidge * barkRidge;
outgoingLight += max(reflectedLight.indirectDiffuse * ${barkLight.gain.toFixed(2)} - reflectedLight.directDiffuse, vec3(0.0)) * vec3(${barkLight.tone.map((value) => value.toFixed(2)).join(', ')}) * ((1.0 - max(foliageLeaf, foliageTurned)) * barkRidge / (1.0 + barkPale * barkPale));
float foliageDim =`,
  ],
]

export const leafLooks = {
  shared: barkSwaps,
  open: groundSwaps,
  dry: [...groundSwaps, ...oliveSwaps],
} as const satisfies Record<string, Swaps>

export type LeafLook = keyof typeof leafLooks

export function leafLook(leafage: Leafage | null): LeafLook {
  if (!leafage) return 'shared'
  return leafage.olive ? 'dry' : 'open'
}

export function lookKey(look: LeafLook) {
  return look === 'shared' ? '' : `-${look}`
}

export function paleShader(source: string, look: LeafLook) {
  let shader = source
  for (const [from, to] of leafLooks[look]) {
    if (!shader.includes(from)) throw new Error(`The leaf shader has lost ${from}`)
    shader = shader.replace(from, () => to)
  }
  return shader
}

export const groundDusk = 0.6

export function groundLightLeft(dim: number) {
  return 1 - Math.min(1, Math.max(0, dim / groundDusk))
}

export const eveningTone = { leaves: 0.55, bark: 0.27, plants: 0.6, dust: 0.47 } as const

export function evened(tone: number, share: number) {
  return tone + (1 - tone) * share
}

interface LitPlant {
  plantLow: { value: THREE.Vector3 }
  plantHigh: { value: THREE.Vector3 }
  plantFill: { value: number }
}

const litPlants = new Map<PlantGrade, { shown: LitPlant; relight: () => void }>()
let plantLight = 1

export function litPlant(
  grade: PlantGrade,
  fill: number,
  low: THREE.Vector3,
  high: THREE.Vector3,
): LitPlant {
  const known = litPlants.get(grade)
  if (known) return known.shown
  const shown = {
    plantLow: { value: low.clone() },
    plantHigh: { value: high.clone() },
    plantFill: { value: fill },
  }
  const evening = fill > 0 ? (grade.dusk ?? eveningTone.plants) : 1
  const relight = () => {
    const tone = evened(evening, plantLight)
    shown.plantLow.value.copy(low).multiplyScalar(tone)
    shown.plantHigh.value.copy(high).multiplyScalar(tone)
    shown.plantFill.value = fill * plantLight
  }
  relight()
  litPlants.set(grade, { shown, relight })
  return shown
}

export function lightPlants(share: number) {
  if (share === plantLight) return
  plantLight = share
  for (const { relight } of litPlants.values()) relight()
}

export function paleTones(leafage: Leafage | null) {
  const leaves = leafage ?? stockLeaves
  const fill = leafage ? (leafage.fill ?? openGroundLight) : 0
  const pack = (tone: Tone, extra = 0) => [...tone, extra] as const
  return { tone: pack(leaves.tone, leafage?.olive), turned: pack(leaves.turned, fill) }
}
