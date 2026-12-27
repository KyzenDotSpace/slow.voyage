import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { shadowTwins } from './shadow-twins'

test('shadow twins carry no colours, so they share the program of the plain shadow', () => {
  const box = new THREE.BoxGeometry()
  const tint = new THREE.Color('#446688')
  const many = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial(), 2)
  many.setColorAt(0, tint)
  const batch = new THREE.BatchedMesh(1, 24, 36, new THREE.MeshStandardMaterial())
  batch.setColorAt(batch.addInstance(batch.addGeometry(box)), tint)
  const [manyTwin, batchTwin] = shadowTwins(new THREE.Group().add(many, batch)).children
  expect((manyTwin as THREE.InstancedMesh).instanceColor).toBeNull()
  expect(batchTwin).toMatchObject({ isBatchedMesh: true, _colorsTexture: null })
  expect(many.instanceColor).not.toBeNull()
  expect(batch).not.toMatchObject({ _colorsTexture: null })
})
