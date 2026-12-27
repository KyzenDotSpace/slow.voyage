import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { crownRun, holdShadowMap, leanShadowMap, ShadowCover, ShadowReach } from './shadow-layer'
import { random } from './world'

function view(yaw: number, pitch: number) {
  const camera = new THREE.PerspectiveCamera(68, 1.7, 0.1, 3600)
  camera.position.set(3, 4, 8)
  camera.rotation.set(pitch, yaw, 0, 'YXZ')
  camera.updateMatrixWorld()
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  )
  return { camera, frustum }
}

const everywhere = new THREE.Frustum(
  ...Array.from({ length: 6 }, () => new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6)),
)

const suns = [new THREE.Vector3(90, -110, 65), new THREE.Vector3(90, -24, 65)]

test('no caster whose shadow crosses the view is left out', () => {
  const rng = random(5)
  const reach = new ShadowReach()
  let kept = 0
  let dropped = 0
  let crossing = 0
  for (const sun of suns)
    for (let turn = 0; turn < 8; turn++) {
      const away = sun.clone().normalize()
      const { frustum } = view((turn * Math.PI) / 4, -0.1)
      reach.aim(frustum, everywhere, away)
      for (let index = 0; index < 150; index++) {
        const low = new THREE.Vector3((rng() - 0.5) * 160, rng() * 6, (rng() - 0.5) * 160)
        const box = new THREE.Box3(
          low,
          low.clone().add(new THREE.Vector3(1 + rng() * 9, 1 + rng() * 25, 1 + rng() * 9)),
        )
        const held = reach.box(box)
        if (held) kept++
        else dropped++
        let crosses = false
        for (let probe = 0; probe < 24 && !crosses; probe++) {
          const from = new THREE.Vector3(rng(), rng(), rng())
            .multiply(box.getSize(new THREE.Vector3()))
            .add(low)
          for (let along = 0; along < 300 && !crosses; along += 4)
            crosses = frustum.containsPoint(from.clone().addScaledVector(away, along))
        }
        if (!crosses) continue
        crossing++
        expect(held).toBe(true)
      }
    }
  expect(crossing).toBeGreaterThan(300)
  expect(dropped).toBeGreaterThan(kept * 0.8)
})

test('a held choice of casters stays right until the view or the light has moved too far', () => {
  const rng = random(41)
  const reach = new ShadowReach()
  const centre = new THREE.Vector3()
  const away = (suns[0] as THREE.Vector3).clone().normalize()
  let held = 0
  let renewed = 0
  let crossing = 0
  for (let frame = 0; frame < 120; frame++) {
    const { frustum } = view(frame < 60 ? 0.3 : 0.3 + (frame - 60) * 0.012, -0.1)
    const shift = new THREE.Vector3(0, 0, -frame * 0.463)
    for (const plane of frustum.planes) plane.translate(shift)
    centre.copy(shift)
    if (reach.follow(frustum, everywhere, away, centre)) renewed++
    else held++
    for (let index = 0; index < 60; index++) {
      const low = new THREE.Vector3((rng() - 0.5) * 140, rng() * 6, (rng() - 0.5) * 140).add(shift)
      let crosses = false
      for (let along = 0; along < 200 && !crosses; along += 2)
        crosses = frustum.containsPoint(low.clone().addScaledVector(away, along))
      if (!crosses) continue
      crossing++
      expect(reach.box(new THREE.Box3(low, low))).toBe(true)
    }
  }
  expect(crossing).toBeGreaterThan(500)
  expect(held).toBeGreaterThan(renewed * 1.5)
})

test('the covered part of the shadow map is never read from the view and is nearly all of the rest', () => {
  const rng = random(17)
  const home = new THREE.Vector3(0, 0, 3000)
  let covered = 0
  let free = 0
  for (const sun of suns)
    for (let turn = 0; turn < 8; turn++) {
      const { frustum } = view((turn * Math.PI) / 4 + 0.2, -0.1)
      const cover = new ShadowCover()
      const light = new THREE.OrthographicCamera(-75, 75, 75, -75, 1, 350)
      light.position.set(3, 1, -4).sub(sun).add(home)
      light.lookAt(home.x + 3, home.y + 1, home.z - 4)
      light.updateMatrixWorld(true)
      cover.aim(frustum, light, home)
      const { drawRange } = cover.mesh.geometry
      expect(cover.mesh.visible).toBe(drawRange.count > 0)
      for (let index = 0; index < 500; index++) {
        const x = (rng() - 0.5) * 150
        const y = (rng() - 0.5) * 150
        let read = false
        for (let depth = 1; depth < 350 && !read; depth += 0.5) {
          const at = new THREE.Vector3(x, y, -depth).applyMatrix4(light.matrixWorld).sub(home)
          read = frustum.containsPoint(at)
        }
        if (read) expect(cover.covers(x, y)).toBe(false)
        else if (cover.covers(x, y)) covered++
        else free++
      }
      expect(cover.mesh.material).toBeInstanceOf(THREE.MeshBasicMaterial)
      Reflect.apply(cover.mesh.onAfterShadow, cover.mesh, [])
      expect(cover.mesh.material).toEqual([])
      cover.dispose()
    }
  expect(covered).toBeGreaterThan(1500)
  expect(free).toBeLessThan(covered * 0.06)
})

test('leaf clusters that the shadow map throws away are not sent to it', () => {
  const crown = new THREE.BufferGeometry()
  crown.setAttribute('position', new THREE.BufferAttribute(new Float32Array(27), 3))
  crown.setAttribute(
    'cluster',
    new THREE.BufferAttribute(
      new Float32Array(Array.from({ length: 18 }, (_, at) => (at < 6 ? 0 : 0.9))),
      2,
    ),
  )
  crown.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8])
  expect(crownRun(crown)).toBe(3)
  expect(crownRun(new THREE.BoxGeometry())).toBe(Number.POSITIVE_INFINITY)
})

test('the shadow map keeps its depth and a colour of one byte', () => {
  const map = leanShadowMap(4096)
  expect([map.width, map.height]).toEqual([4096, 4096])
  expect(map.texture.format).toBe(THREE.RedFormat)
  expect(map.texture.type).toBe(THREE.UnsignedByteType)
  expect(map.depthTexture?.type).toBe(THREE.UnsignedIntType)
  expect(map.depthTexture?.compareFunction).toBe(THREE.LessEqualCompare)
  expect(map.depthTexture?.magFilter).toBe(THREE.LinearFilter)
  expect(map.texture.generateMipmaps).toBe(false)
  map.dispose()
})

test('the shadow map is made only in a frame that draws it', () => {
  const { shadow } = new THREE.DirectionalLight()
  shadow.mapSize.set(1024, 1024)
  shadow.autoUpdate = false
  holdShadowMap(shadow)
  expect(shadow.map).toBeNull()
  shadow.autoUpdate = true
  holdShadowMap(shadow)
  const held = shadow.map
  expect(held?.width).toBe(1024)
  holdShadowMap(shadow)
  expect(shadow.map).toBe(held)
  shadow.dispose()
})
