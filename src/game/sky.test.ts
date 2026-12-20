import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile } from './atmosphere'
import { probeDetail } from './reflection-probe'
import { ScenicSky, skyBreakShare, skyUniforms } from './sky'
import { defaults } from './world'

function clipped(camera: THREE.PerspectiveCamera, point: THREE.Vector3, pinned: boolean) {
  camera.updateMatrixWorld(true)
  const clip = new THREE.Vector4(point.x, point.y, point.z, 1)
    .applyMatrix4(camera.matrixWorldInverse)
    .applyMatrix4(camera.projectionMatrix)
  if (pinned) clip.z = clip.w
  return clip.z > clip.w || clip.z < -clip.w
}

test('the reflection probe sees the sky overhead although the dome lies past its far plane', () => {
  const sky = new ScenicSky()
  sky.geometry.computeBoundingSphere()
  const radius = sky.geometry.boundingSphere?.radius ?? 0
  expect(radius).toBeGreaterThan(probeDetail.far)
  expect(sky.material.vertexShader).toContain('.xyww')
  const rig = new THREE.CubeCamera(
    probeDetail.near,
    probeDetail.far,
    new THREE.WebGLCubeRenderTarget(4),
  )
  rig.updateMatrixWorld(true)
  const upward = rig.children[2]
  if (!(upward instanceof THREE.PerspectiveCamera)) throw new Error('missing upward face')
  const zenith = new THREE.Vector3(0, radius, 0)
  expect(clipped(upward, zenith, false)).toBe(true)
  expect(clipped(upward, zenith, true)).toBe(false)
  for (const face of rig.children) {
    if (!(face instanceof THREE.PerspectiveCamera)) continue
    const ahead = new THREE.Vector3(0, 0, -1).transformDirection(face.matrixWorld)
    expect(clipped(face, ahead.multiplyScalar(radius), true)).toBe(false)
  }
  sky.geometry.dispose()
  sky.material.dispose()
})

test('a storm deck has no breaks, rain only a few and overcast keeps its gaps', () => {
  const sky = new ScenicSky()
  const breaks = (weather: string, season = 'summer') => {
    sky.setAppearance(
      atmosphereProfile({ ...defaults, daylight: 'day', weather, season } as typeof defaults, 0),
    )
    return skyUniforms.skyBreaks.value
  }
  expect(breaks('overcast')).toBe(skyBreakShare.overcast)
  expect(breaks('rain')).toBe(skyBreakShare.rain)
  expect(breaks('rain', 'winter')).toBe(skyBreakShare.rain)
  expect(breaks('storm')).toBe(0)
  expect(skyBreakShare.rain).toBeLessThan(skyBreakShare.overcast)
  expect(sky.material.fragmentShader).toContain('max(smoothstep(cut, cut + soft, shape), closing)')
})
