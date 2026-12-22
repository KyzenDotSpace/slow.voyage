import { expect, test } from 'bun:test'
import { Glob } from 'bun'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { type LampGlow, lampGlows, turnLamps, turnStrip } from './lamp-glows'
import { roundGlows } from './lamps'

const folder = new URL('../assets/models/', import.meta.url).pathname
const files = [...new Glob('{cars,bikes}/**/*.glb').scanSync(folder)].sort()

async function open(file: string) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const { scene } = await loader.parseAsync(await Bun.file(folder + file).arrayBuffer(), '')
  const frame = new THREE.Group()
  scene.rotation.y = Math.PI
  frame.add(scene)
  frame.updateMatrixWorld(true)
  return { scene, frame, glows: lampGlows(scene, frame) }
}

function lensesFor(scene: THREE.Object3D, material: RegExp) {
  const faces: THREE.Triangle[] = []
  scene.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    if (!material.test(part.material.name)) return
    const position = part.geometry.getAttribute('position')
    const index = part.geometry.getIndex()
    const corner = (at: number) =>
      new THREE.Vector3()
        .fromBufferAttribute(position, index ? index.getX(at) : at)
        .applyMatrix4(part.matrixWorld)
    for (let at = 0; at < (index?.count ?? position.count); at += 3)
      faces.push(new THREE.Triangle(corner(at), corner(at + 1), corner(at + 2)))
  })
  return faces
}

function distance(glow: LampGlow, faces: THREE.Triangle[]) {
  const at = new THREE.Vector3(...glow.at)
  const close = new THREE.Vector3()
  return Math.min(...faces.map((face) => face.closestPointToPoint(at, close).distanceTo(at)))
}

const grandTourer = 'cars/touring.glb'
const others = files.filter((file) => file !== grandTourer)

test.each(others)('%s keeps its round lamp glows', async (file) => {
  expect((await open(file)).glows).toBeUndefined()
})

test('round glows sit where they always did, at full size and strength', () => {
  const heads: [number, number, number][] = [
    [-0.6, 0.7, -2],
    [0.6, 0.7, -2],
  ]
  const tails: [number, number, number][] = [
    [-0.5, 0.8, 2],
    [0.5, 0.8, 2],
  ]
  const round = { size: 1, strength: 1 }
  expect(roundGlows(heads, tails)).toEqual([
    { at: [-0.6, 0.7, -2], aim: [0, 0, -1], lamp: 0, ...round },
    { at: [0.6, 0.7, -2], aim: [0, 0, -1], lamp: 0, ...round },
    { at: [-0.5, 0.8, 2], aim: [0, 0, 1], lamp: 1, ...round },
    { at: [0.5, 0.8, 2], aim: [0, 0, 1], lamp: 1, ...round },
    { at: [-0.6 - 0.08, 0.7, -2], aim: [0, 0, -1], lamp: 2, ...round },
    { at: [0.6 + 0.08, 0.7, -2], aim: [0, 0, -1], lamp: 2, ...round },
    { at: [-0.5 - 0.08, 0.8, 2], aim: [0, 0, 1], lamp: 3, ...round },
    { at: [0.5 + 0.08, 0.8, 2], aim: [0, 0, 1], lamp: 3, ...round },
  ])
})

test('the grand tourer glows only on its four amber lenses, evenly along each', async () => {
  const { scene, glows = [] } = await open(grandTourer)
  const amber = lensesFor(scene, /amber/)
  expect(glows.length).toBe(4 * turnStrip.points)
  for (const lamp of [turnLamps.front, turnLamps.rear])
    for (const side of [-1, 1]) {
      const strip = glows.filter((glow) => glow.lamp === lamp && glow.at[0] * side > 0)
      expect(strip.length).toBe(turnStrip.points)
      for (const [step, glow] of strip.entries()) {
        expect(distance(glow, amber)).toBeLessThan(0.02)
        expect(glow.aim[2]).toBeCloseTo(lamp === turnLamps.rear ? 0.928 : -0.928, 2)
        const next = strip[step + 1]
        if (next)
          expect(
            new THREE.Vector3(...glow.at).distanceTo(new THREE.Vector3(...next.at)),
          ).toBeLessThan(0.05)
      }
    }
})
