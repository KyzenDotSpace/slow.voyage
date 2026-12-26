import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { fractured, rockFacets } from '../../tools/assets/vegetation/rocks'
import { boulderLayout, rockFace, rockLattice, rockNoiseMap, snowOnRock } from './boulders'

test('a rock model is cut by flat fracture planes into chunky facets', () => {
  const geometry = new THREE.IcosahedronGeometry(1, 4)
  const before = geometry.getAttribute('position').count
  fractured(geometry, 'erratic.glb')
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  expect(position.count).toBe(before)
  const facets = new Map<string, number>()
  for (let vertex = 0; vertex < position.count; vertex++) {
    const key = [normal.getX(vertex), normal.getY(vertex), normal.getZ(vertex)]
      .map((value) => value.toFixed(4))
      .join(',')
    facets.set(key, (facets.get(key) ?? 0) + 1)
  }
  const flat = [...facets.values()].filter((count) => count > 20)
  expect(flat.length).toBeGreaterThanOrEqual(rockFacets.planes - 2)
  let reach = 0
  const point = new THREE.Vector3()
  for (let vertex = 0; vertex < position.count; vertex++)
    reach += point.fromBufferAttribute(position, vertex).length() / position.count
  expect(reach).toBeLessThan(0.95)
})

test('fracture planes never cut inside the rock collision radius', () => {
  const geometry = fractured(new THREE.IcosahedronGeometry(1, 4), 'crag.glb', 0.84)
  const position = geometry.getAttribute('position')
  const point = new THREE.Vector3()
  let inside = 0
  for (let vertex = 0; vertex < position.count; vertex++) {
    point.fromBufferAttribute(position, vertex)
    if (
      Math.abs(point.y) < 0.3 &&
      Math.hypot(point.x, point.z) < 0.84 * Math.sqrt(1 - point.y ** 2) - 0.02
    )
      inside++
  }
  expect(inside).toBe(0)
})

test('rock faces carry strata, cracks and moss on upward faces under the snow cap', () => {
  const material = new THREE.MeshStandardMaterial()
  snowOnRock(material)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  }
  material.onBeforeCompile(shader as never, {} as never)
  for (const term of ['rockParting', 'rockCrack', 'rockMoss', 'rockCover'])
    expect(shader.fragmentShader).toContain(term)
  expect(shader.vertexShader).toContain('rockLocal = rockPlace.xyz - rockCentre')
})

test('rock detail noise runs only near the camera and stays within three lookups', () => {
  const material = new THREE.MeshStandardMaterial()
  snowOnRock(material)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  }
  material.onBeforeCompile(shader as never, {} as never)
  const body = shader.fragmentShader.slice(shader.fragmentShader.indexOf('float rockUp'))
  const near = body.slice(body.indexOf('if (rockNear > 0.0) {'), body.indexOf('vec3 rockTint'))
  expect(body.match(/rockValue\(/g)?.length).toBe(3)
  expect(near.match(/rockValue\(/g)?.length).toBe(2)
  expect(rockFace.detail[1]).toBeLessThanOrEqual(60)
  expect(shader.fragmentShader).not.toContain('sin(dot(p')
  expect(shader.fragmentShader).not.toContain('rockHash')
  expect(shader.fragmentShader).toContain('texture(rockNoiseMap,')
  expect(shader.uniforms).toHaveProperty('rockNoiseMap', rockNoiseMap)
  const { size } = rockLattice
  const image = rockNoiseMap.value.image
  expect([image.width, image.height, image.depth]).toEqual([size, size, size])
  expect(rockNoiseMap.value.wrapR).toBe(THREE.RepeatWrapping)
})

test('loose scree sinks into the ground past its reach while fixed rock keeps its shape', () => {
  const compiled = (loose: boolean) => {
    const material = new THREE.MeshStandardMaterial()
    snowOnRock(material, loose)
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    }
    material.onBeforeCompile(shader as never, {} as never)
    return { shader, key: material.customProgramCacheKey() }
  }
  const loose = compiled(true)
  const fixed = compiled(false)
  const [from, to] = boulderLayout.looseReach
  expect(to).toBeLessThanOrEqual(100)
  expect(loose.shader.vertexShader).toContain(
    `transformed *= 1.0 - smoothstep(${from.toFixed(1)}, ${to.toFixed(1)}`,
  )
  expect(fixed.shader.vertexShader).not.toContain('transformed *= 1.0 - smoothstep')
  expect(loose.key).not.toBe(fixed.key)
})
