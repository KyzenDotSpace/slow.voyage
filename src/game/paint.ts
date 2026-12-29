import * as THREE from 'three'
import { matteLook } from './matte'

export const paintFinish = { chase: 0.42, bonnet: 0.3 }

export const paintTone = { depth: 0.62, saturation: 1, floor: 0.012 }

const tone = { h: 0, s: 0, l: 0 }

export function tintPaint(paint: THREE.Color, color: THREE.ColorRepresentation) {
  paint.set(color).getHSL(tone)
  paint.setHSL(tone.h, tone.s * paintTone.saturation, tone.l).multiplyScalar(paintTone.depth)
  paint.r = Math.max(paint.r, paintTone.floor)
  paint.g = Math.max(paint.g, paintTone.floor)
  paint.b = Math.max(paint.b, paintTone.floor)
  return paint
}

export function finishPaint(paint: THREE.MeshStandardMaterial, color: THREE.ColorRepresentation) {
  tintPaint(paint.color, color)
  paint.metalness = 0
  paint.roughness = matteLook.roughness
  return paint
}

export function createPaint(color: THREE.ColorRepresentation) {
  return finishPaint(new THREE.MeshPhysicalMaterial(), color)
}
