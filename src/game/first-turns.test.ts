import { expect, mock, test } from 'bun:test'
import * as THREE from 'three'
import type { RoadEngine as Engine } from './engine'

mock.module('./sound-worklet.ts?worker&url', () => ({ default: 'worklet.js' }))
const { RoadEngine } = await import('./engine')

test('without a mirror no turn of the first drawing stays empty', () => {
  const car = new THREE.Group().add(new THREE.Mesh(), new THREE.Mesh(), new THREE.Mesh())
  const turns = (mirror: object | null, mirrored = true) =>
    RoadEngine.prototype.firstDraws.call({ mirror } as unknown as Engine, car, true, mirrored)
  expect(turns(null)).toHaveLength(3)
  expect(turns({})).toHaveLength(6)
  expect(turns({}, false)).toHaveLength(3)
})
