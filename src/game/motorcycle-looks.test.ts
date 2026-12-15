import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { GrimeUniforms } from './grime'
import { bikeLooks, MotorcycleModel } from './motorcycle'
import { defaults } from './world'

test('bike looks warm every shader a dressed bike draws', () => {
  const looks = bikeLooks(new GrimeUniforms())
  const variants = looks.specimens().map(({ material, rgba }) => {
    const look = material as THREE.MeshStandardMaterial
    return [
      look.vertexColors,
      rgba === true,
      look.transparent,
      look.customProgramCacheKey().replace(/^.*?\}/, ''),
    ].join(' ')
  })
  expect(variants.sort()).toEqual(
    [
      'false false false -grime-seated-trim',
      'true false false -grime-seated-body',
      'true true false ',
      'true true false -grime-seated-body',
      'true true false -skyline-detailed',
      'true true false -skyline-detailed-grime-seated-trim',
      'true true true ',
      'false false false ',
      'false false true ',
      'false false true ',
    ].sort(),
  )
  looks.dispose()
})

test('a dressed bike keeps its painted saddle parts coloured when paint switches to vertex colours', () => {
  const model = new MotorcycleModel({ ...defaults, vehicle: 'motorcycle' })
  model.body.vertexColors = true
  model.fillPaintColours()
  model.firstPerson.traverse((part) => {
    if (part instanceof THREE.Mesh && part.material === model.body)
      expect(part.geometry.hasAttribute('color')).toBe(true)
  })
  model.dispose()
})
