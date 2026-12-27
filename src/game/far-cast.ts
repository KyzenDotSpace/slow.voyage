import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import * as THREE from 'three'
import { paced } from './paced'
import { finished, type Steps } from './steps'

export const castSteps = {
  from: [60, 120],
  slip: [0.01, 0.016],
  hysteresis: 4,
  least: 48,
  tint: 0.1,
  part: 1,
} as const

const leaned = new WeakMap<THREE.BufferGeometry, readonly THREE.BufferGeometry[]>()

function traits(geometry: THREE.BufferGeometry) {
  const tint = geometry.getAttribute('color')
  const part = geometry.getAttribute('castPart')
  const { count } = geometry.getAttribute('position')
  const values = new Float32Array(count * 4)
  for (let vertex = 0; vertex < count; vertex++) {
    if (tint) values.set([tint.getX(vertex), tint.getY(vertex), tint.getZ(vertex)], vertex * 4)
    if (part) values[vertex * 4 + 3] = part.getX(vertex)
  }
  return values
}

function* placesOf(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  for (let vertex = 0; vertex < position.count; vertex++) {
    yield position.getX(vertex)
    yield position.getY(vertex)
    yield position.getZ(vertex)
  }
}

function* leanSteps(geometry: THREE.BufferGeometry, span: number): Steps<THREE.BufferGeometry[]> {
  const { index } = geometry
  if (!index || !(span > 0)) return [geometry]
  const places = Float32Array.from(placesOf(geometry))
  const looks = traits(geometry)
  const { slip, least, tint, part } = castSteps
  const steps = [geometry]
  for (const error of slip) {
    yield
    const [kept] = MeshoptSimplifier.simplifyWithAttributes(
      Uint32Array.from(index.array),
      places,
      3,
      looks,
      4,
      [tint, tint, tint, part],
      null,
      least * 3,
      error / span,
      ['Permissive'],
    )
    const lean = new THREE.BufferGeometry()
    lean.attributes = geometry.attributes
    lean.setIndex(new THREE.BufferAttribute(Uint16Array.from(kept), 1))
    steps.push(lean)
  }
  leaned.set(geometry, steps)
  return steps
}

export const leanCast = (geometry: THREE.BufferGeometry, span: number) =>
  finished(leanSteps(geometry, span))

function* whileWanted(steps: Steps<unknown>, wanted: () => boolean): Steps<void> {
  while (wanted() && !steps.next().done) yield
}

export async function leanSoon(
  geometry: THREE.BufferGeometry,
  span: number,
  wanted: () => boolean,
) {
  await MeshoptSimplifier.ready
  await paced(whileWanted(leanSteps(geometry, span), wanted))
}

export const castShapes = (geometry: THREE.BufferGeometry) => leaned.get(geometry) ?? [geometry]

export function castStep(distance: number, current: number) {
  const { from, hysteresis } = castSteps
  let step = current
  while (step < from.length && distance > (from[step] ?? 0) + hysteresis) step++
  while (step > 0 && distance < (from[step - 1] ?? 0) - hysteresis) step--
  return step
}
