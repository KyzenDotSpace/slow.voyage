import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { shadePlant } from './boulders'
import { applyCoveredColours, brightestLight, coveredColour, settledLight } from './covered-colour'
import { MeadowMaterial, nearestSight } from './ground'
import { defaults } from './world'

test('vertex colour is read inside the covered part of a pixel, so edges never run past its range', () => {
  applyCoveredColours()
  for (const chunk of [THREE.ShaderChunk.color_pars_vertex, THREE.ShaderChunk.color_pars_fragment])
    expect(chunk).toContain('centroid varying vec4 vColor;')
})

test('applying it twice changes nothing and a moved varying is reported', () => {
  const once = coveredColour(THREE.ShaderChunk.color_pars_fragment)
  expect(coveredColour(once)).toBe(once)
  expect(() => coveredColour('varying vec3 vTone;')).toThrow()
})

test('what the ground blends by is read inside the covered part of a pixel in both shaders', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), { ...defaults, season: 'winter' }, false)
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  }
  material.onBeforeCompile(shader as never, null as never)
  const read = (text: string) => text.match(/centroid varying \w+ field\w+/g) ?? []
  expect(read(shader.fragmentShader).length).toBe(9)
  const loose = shader.fragmentShader
    .split('\n')
    .filter((line) => /\b(fieldBankHeight|fieldWideChannel|sheerChannel)\b/.test(line))
    .filter((line) => !/^varying float \w+;$|\bsheerChannel = mix\(/.test(line))
  expect(loose.length).toBeGreaterThan(2)
  for (const line of loose)
    expect(line).toMatch(
      /(smoothstep|clamp)\([^()]*\b(fieldBankHeight|fieldWideChannel|sheerChannel)\b/,
    )
  expect(read(shader.vertexShader)).toEqual(read(shader.fragmentShader))
  material.dispose()
  Reflect.deleteProperty(globalThis, 'document')
})

test('the height a plant is lit by is read inside the covered part of a pixel', () => {
  const material = new THREE.MeshStandardMaterial()
  shadePlant(material, 0, 1)
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
  const shader = { uniforms: {}, vertexShader, fragmentShader }
  material.onBeforeCompile(shader as never, null as never)
  for (const text of [shader.vertexShader, shader.fragmentShader])
    expect(text).toContain('centroid varying float plantLift;')
  material.dispose()
})

test('a sliver of far ground closer than anything can be seen is not drawn', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), defaults, false)
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
  const shader = { uniforms: {}, vertexShader, fragmentShader }
  material.onBeforeCompile(shader as never, null as never)
  expect(shader.fragmentShader).toContain(
    '#ifdef FIELD_OPEN\nif (abs(gl_FragCoord.w - 5.0) > 5.0 || abs(fieldCorridorOffset) < ',
  )
  const drawn = (distance: number) => Math.abs(1 / distance - 5) <= 5
  for (const distance of [nearestSight, 1, 50, 3500]) expect(drawn(distance)).toBe(true)
  for (const distance of [-0.07, -300, 0.05]) expect(drawn(distance)).toBe(false)
  material.dispose()
  Reflect.deleteProperty(globalThis, 'document')
})

test('light that is negative, endless or not a number never reaches the picture', () => {
  const chunk = settledLight('gl_FragColor = vec4( outgoingLight, diffuseColor.a );')
  expect(settledLight(chunk)).toBe(chunk)
  expect(() => settledLight('gl_FragColor = vec4( 1.0 );')).toThrow()
  expect(chunk.indexOf('? max( outgoingLight, vec3( 0.0 ) ) : vec3( 0.0 );')).toBeLessThan(
    chunk.indexOf('gl_FragColor'),
  )
  expect(chunk).toMatch(/^#if defined\( STANDARD \)[^\n]*\n[^\n]*\n#endif\ngl_FragColor/)
  expect(THREE.ShaderLib.basic.fragmentShader).not.toMatch(/#define (STANDARD|LAMBERT|PHONG)/)
  for (const name of ['standard', 'lambert', 'phong'] as const)
    expect(THREE.ShaderLib[name].fragmentShader).toContain(`#define ${name.toUpperCase()}`)
  const kept = (light: number) => (Math.abs(light) < brightestLight ? Math.max(light, 0) : 0)
  expect([Number.NaN, Number.POSITIVE_INFINITY, -65504, -0.5, 0.4, 64].map(kept)).toEqual([
    0, 0, 0, 0, 0.4, 64,
  ])
})
