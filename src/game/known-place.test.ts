import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { lightFromCorners, lightFromPlace, placedLight, skyTurns, turnSkyOnce } from './known-place'
import { plainLight } from './plain-light'
import { shadeTerrain, terrainLightShader } from './terrain-light'

const body = (text: string) => text.slice(text.indexOf(') {'))

test('ground and road look up the light of the land at the place they already know', () => {
  expect(placedLight).toStartWith('vec2 terrainLightOver(vec2 place) {')
  expect(placedLight).not.toContain('viewMatrix')
  expect(placedLight).not.toContain('lightPlace')
  const again = body(terrainLightShader)
    .replace(/ {2}vec3 lightPlace = [^\n]*\n/, '')
    .replaceAll('lightPlace.xz', 'place')
    .replaceAll('lightPlace.x', 'place.x')
    .replaceAll('lightPlace.z', 'place.y')
  expect(body(placedLight)).toBe(again)
  const kept = {
    begin: THREE.ShaderChunk.lights_pars_begin,
    lit: THREE.ShaderChunk.lights_fragment_begin,
    end: THREE.ShaderChunk.lights_fragment_end,
  }
  const standard = THREE.ShaderLib.standard.fragmentShader
  if (!kept.begin.includes('terrainLightAt')) expect(lightFromPlace(standard, 'at')).toBe(standard)
  shadeTerrain()
  const placed = plainLight(standard, 'fieldPosition')
  expect(placed).toContain(
    '#define terrainLightAt(away) terrainLightOver(fieldPosition)\nvoid main',
  )
  expect(plainLight(standard)).not.toContain('terrainLightOver')
  const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: standard }
  lightFromCorners(shader, 'roadPosition')
  expect(shader.vertexShader).toContain('cornerLight = terrainLightOver(roadPosition);')
  expect(shader.vertexShader).toContain('uniform sampler2D terrainLightMap;')
  expect(shader.fragmentShader).toContain('#define terrainLightAt(away) cornerLight\nvoid main')
  expect(shader.fragmentShader).not.toContain('terrainLightOver')
  Object.assign(THREE.ShaderChunk, {
    lights_pars_begin: kept.begin,
    lights_fragment_begin: kept.lit,
    lights_fragment_end: kept.end,
  })
})

test('a sky reading turns its direction once and asks for no length', () => {
  const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment
  for (const [from] of skyTurns) expect(chunk.split(from).length, from).toBe(2)
  const turned = turnSkyOnce(chunk)
  const read = turned.slice(
    turned.indexOf('vec3 getIBLIrradiance('),
    turned.indexOf('#ifdef USE_RETROREFLECTION'),
  )
  expect(read).not.toContain('normalize(')
  expect(read).not.toContain('InverseViewMatrix')
  expect(read.split('( envMapRotation * transpose( mat3( viewMatrix ) ) ) * ').length).toBe(3)
  expect(turnSkyOnce(turned)).toBe(turned)
  expect(THREE.ShaderChunk.envmap_physical_pars_fragment).toBe(chunk)
})

test('a turned direction points where the start text pointed', () => {
  const view = new THREE.Matrix4().lookAt(
    new THREE.Vector3(3, 2, 9),
    new THREE.Vector3(-4, 0.5, -20),
    new THREE.Vector3(0, 1, 0),
  )
  const turn = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationY(0.7))
  const once = turn.clone().multiply(new THREE.Matrix3().setFromMatrix4(view).transpose())
  for (const way of [
    [0, 1, 0],
    [0.3, 0.8, -0.5],
    [-1.4, 0.2, 0.6],
  ] as const) {
    const direction = new THREE.Vector3(...way)
    const before = direction
      .clone()
      .applyMatrix3(new THREE.Matrix3().setFromMatrix4(view).transpose())
      .normalize()
      .applyMatrix3(turn)
    expect(direction.applyMatrix3(once).normalize().distanceTo(before)).toBeLessThan(1e-9)
  }
})
