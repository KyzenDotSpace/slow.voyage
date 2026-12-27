import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { SendAhead } from './send-ahead'
import { shadowLayer } from './shadow-layer'

function sender() {
  const sent: THREE.Texture[] = []
  const ahead = new SendAhead({ initTexture: (texture) => void sent.push(texture) })
  const camera = new THREE.PerspectiveCamera()
  const bring = (textures: (THREE.Texture | null)[], shaded: (THREE.Object3D | null)[] = []) => {
    sent.length = 0
    ahead.update(camera, { batches: [], textures, shaded })
    return [...sent]
  }
  return { ahead, bring }
}

test('a texture goes out ahead when it changed and only then', () => {
  const { bring } = sender()
  const texture = new THREE.Texture()
  expect(bring([texture, null])).toEqual([])
  texture.needsUpdate = true
  expect(bring([texture])).toEqual([texture])
  expect(bring([texture])).toEqual([])
  texture.needsUpdate = true
  expect(bring([texture])).toEqual([texture])
})

test('the courier carries changed lists that only the shadow map reads', () => {
  const { ahead, bring } = sender()
  const shadow = new THREE.InstancedMesh(new THREE.BoxGeometry(), [], 4)
  shadow.layers.set(shadowLayer)
  const picture = new THREE.InstancedMesh(new THREE.BoxGeometry(), [], 4)
  const seats = new THREE.InstancedBufferAttribute(new Float32Array(4), 1)
  const crowd = new THREE.Mesh(
    new THREE.InstancedBufferGeometry().setAttribute('castSeat', seats),
    [],
  )
  crowd.layers.set(shadowLayer)
  const group = new THREE.Group().add(shadow, picture, crowd)
  const carried = () => {
    bring([], [group, null])
    return ahead.courier.visible ? Object.values(ahead.courier.geometry.attributes) : []
  }
  expect(carried()).toEqual([shadow.instanceMatrix, seats])
  expect(carried()).toEqual([])
  seats.needsUpdate = true
  picture.instanceMatrix.needsUpdate = true
  expect(carried()).toEqual([seats])
  shadow.instanceMatrix.needsUpdate = true
  shadow.count = 0
  expect(carried()).toEqual([])
  shadow.count = 2
  group.visible = false
  expect(carried()).toEqual([])
  group.visible = true
  expect(carried()).toEqual([shadow.instanceMatrix])
})
