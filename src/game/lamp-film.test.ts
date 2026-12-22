import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { filmDevelop, type Triple } from './film'
import { lampGlow } from './lamp-glow'
import { lampLens, lampReflector } from './vehicle-finish'

const luma = ([red, green, blue]: Triple) => 0.2126 * red + 0.7152 * green + 0.0722 * blue

function shown(intensity: number): Triple {
  const { heat, bladeHeat, bladeOnFilm } = lampReflector
  const lens = new THREE.Color('#ff2a1a')
  const lit = [lens.r, lens.g, lens.b].map((channel) => channel * intensity)
  const hot = Math.min(1, Math.max(...lit) / heat)
  const gain = THREE.MathUtils.lerp(bladeHeat[0], bladeHeat[1], hot)
  const share = THREE.MathUtils.smoothstep(hot, bladeOnFilm.from, bladeOnFilm.full)
  const capped = lit.map((channel, index) =>
    Math.min(
      channel * gain,
      THREE.MathUtils.lerp(bladeOnFilm.tail[index] ?? 0, bladeOnFilm.brake[index] ?? 0, share),
    ),
  ) as Triple
  return filmDevelop(capped, 1.1)
}

test('without a picture pipeline the braking light bar stays red and outshines the tail light', () => {
  const brake = shown(lampGlow.brake)
  expect(brake[0]).toBeGreaterThan(0.95)
  expect(brake[1]).toBeLessThan(brake[0] * 0.2)
  expect(brake[2]).toBeLessThan(brake[1])
  for (const tail of [lampGlow.tail, lampGlow.tailNight])
    expect(luma(brake)).toBeGreaterThan(luma(shown(tail)) * 1.4)
})

test('only the light bar is held back, and only where the tone curve runs in the material', () => {
  const source = (blade: boolean) => {
    const material = new THREE.MeshStandardMaterial()
    lampLens(material, true, blade)
    const shader = {
      uniforms: {},
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <normal_fragment_maps>\n#include <emissivemap_fragment>',
    }
    material.onBeforeCompile(shader as never, {} as never)
    return shader.fragmentShader
  }
  expect(source(true)).toMatch(/#ifdef TONE_MAPPING\s+totalEmissiveRadiance = min\([\s\S]+#endif/)
  expect(source(false)).not.toContain('TONE_MAPPING')
})
