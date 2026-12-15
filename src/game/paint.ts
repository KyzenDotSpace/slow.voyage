import * as THREE from 'three'
import { reflectSkyline } from './skyline'

export const paintFinish = {
  metalness: 0.31,
  roughness: 0.33,
  clearcoat: 1,
  clearcoatRoughness: 0.065,
  environment: 1,
  skyline: 1.18,
  chase: 0.42,
  bonnet: 0.3,
  live: 1.18,
  liveSkyline: 0.26,
}

export const paintTone = { depth: 0.7, saturation: 0.86, floor: 0.012 }

const tone = { h: 0, s: 0, l: 0 }

export function tintPaint(paint: THREE.Color, color: THREE.ColorRepresentation) {
  paint.set(color).getHSL(tone)
  paint.setHSL(tone.h, tone.s * paintTone.saturation, tone.l).multiplyScalar(paintTone.depth)
  paint.r = Math.max(paint.r, paintTone.floor)
  paint.g = Math.max(paint.g, paintTone.floor)
  paint.b = Math.max(paint.b, paintTone.floor)
  return paint
}

export function createPaint(color: THREE.ColorRepresentation) {
  const paint = new THREE.MeshPhysicalMaterial({
    color,
    metalness: paintFinish.metalness,
    roughness: paintFinish.roughness,
    clearcoat: paintFinish.clearcoat,
    clearcoatRoughness: paintFinish.clearcoatRoughness,
    envMapIntensity: paintFinish.environment,
  })
  reflectSkyline(paint, paintFinish.skyline)
  return paint
}
