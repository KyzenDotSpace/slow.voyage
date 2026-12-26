import * as THREE from 'three'
import { groundTones } from './landscapes'
import type { Settings } from './world'

export const palettes = {
  summer: { grass: '#7b9145', light: '#afbd70', tree: '#698344', shrub: '#72804d' },
  autumn: { grass: '#a69a64', light: '#c9b77a', tree: '#ad703b', shrub: '#b58d43' },
  winter: { grass: '#d7dfdc', light: '#edf0e7', tree: '#6f8176', shrub: '#9bada2' },
}

export function terrainColors(settings: Pick<Settings, 'landscape' | 'season' | 'weather'>) {
  const palette = palettes[settings.season]
  const ground = groundTones(settings)
  return {
    base: new THREE.Color(ground?.base ?? palette.grass),
    light: new THREE.Color(ground?.light ?? palette.light),
  }
}
