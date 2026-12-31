import * as THREE from 'three'
import asphaltAlbedoUrl from '../assets/asphalt-albedo.avif'
import asphaltNormalUrl from '../assets/asphalt-normal.avif'
import asphaltOrmUrl from '../assets/asphalt-orm.webp'
import groundDetailUrl from '../assets/ground-detail.avif'
import albedoUrl from '../assets/rock-albedo.avif'
import normalUrl from '../assets/rock-normal.avif'
import { expectArrival } from './arrivals'
import {
  firstCopyFor,
  loadFull,
  loadLighter,
  type Picture,
  readyToSend,
  sendInstead,
  sharpenLater,
} from './first-look'
import { sharpness } from './graphics'
import { loadImage } from './steady-load'

export const surfaceUrls = [
  asphaltAlbedoUrl,
  asphaltNormalUrl,
  asphaltOrmUrl,
  groundDetailUrl,
  albedoUrl,
  normalUrl,
]

export function loadSurfaceTexture(url: string, colorSpace: THREE.ColorSpace) {
  const texture = new THREE.Texture()
  texture.colorSpace = colorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.anisotropy = sharpness(8)
  const show = (image: Picture) => {
    texture.image = image
    texture.needsUpdate = true
  }
  const first = firstCopyFor(url)
  const ready = expectArrival((first ? loadImage(first) : loadLighter(url)).then(show))
  if (first)
    sharpenLater(async () => {
      const image = await loadFull(url)
      const unpacked = await readyToSend(url)
      return () => {
        texture.dispose()
        show(image)
        sendInstead(texture, unpacked)
        return texture
      }
    })
  return { texture, ready }
}

export function loadRoadSurface() {
  const albedo = loadSurfaceTexture(asphaltAlbedoUrl, THREE.SRGBColorSpace)
  const normal = loadSurfaceTexture(asphaltNormalUrl, THREE.NoColorSpace)
  const orm = loadSurfaceTexture(asphaltOrmUrl, THREE.NoColorSpace)
  for (const texture of [albedo.texture, normal.texture, orm.texture]) texture.repeat.set(5, 100)
  return { albedo: albedo.texture, normal: normal.texture, orm: orm.texture }
}

export function loadGroundDetail() {
  return loadSurfaceTexture(groundDetailUrl, THREE.NoColorSpace).texture
}

export function loadRockSurface() {
  const albedo = loadSurfaceTexture(albedoUrl, THREE.SRGBColorSpace)
  const normal = loadSurfaceTexture(normalUrl, THREE.NoColorSpace)
  return {
    albedo: albedo.texture,
    normal: normal.texture,
    ready: Promise.all([albedo.ready, normal.ready]),
  }
}
