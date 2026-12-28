import { describe, expect, it } from 'bun:test'
import * as THREE from 'three'
import { SteadyValues, steadyBeforeRender, steadySurface } from './steady'

const broken = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]

function finite(values: ArrayLike<number>) {
  return Array.from(values).every((value) => Number.isFinite(value))
}

describe('steady values', () => {
  it('puts the last finite number back when a number goes bad', () => {
    const level = { value: 0.4 }
    const steady = new SteadyValues().keep(level, 'value', 0, 1)
    expect(steady.steady()).toBe(0)
    level.value = 0.7
    expect(steady.steady()).toBe(0)
    for (const bad of broken) {
      level.value = bad
      expect(steady.steady()).toBe(1)
      expect(level.value).toBe(0.7)
    }
  })
  it('clamps finite numbers into their range', () => {
    const level = { value: 0.5 }
    const steady = new SteadyValues().keep(level, 'value', 0, 1)
    level.value = 3
    expect(steady.steady()).toBe(1)
    expect(level.value).toBe(1)
    level.value = Number.NaN
    steady.steady()
    expect(level.value).toBe(1)
  })
  it('restores vectors, colours and matrices whole when any part goes bad', () => {
    const vector = { value: new THREE.Vector4(0.1, 0.2, 0.3, 0.4) }
    const color = { value: new THREE.Color(0.5, 0.4, 0.3) }
    const matrix = { value: new THREE.Matrix4().makeTranslation(12, -3, 400) }
    const steady = new SteadyValues()
      .keep(vector, 'value', 0, 1)
      .keep(color, 'value', 0, 1)
      .keep(matrix, 'value')
    const kept = matrix.value.clone()
    for (const bad of broken) {
      vector.value.y = bad
      color.value.b = bad
      matrix.value.elements[13] = bad
      expect(steady.steady()).toBe(3)
      expect(vector.value.toArray()).toEqual([0.1, 0.2, 0.3, 0.4])
      expect(color.value.toArray()).toEqual([0.5, 0.4, 0.3])
      expect(matrix.value.equals(kept)).toBe(true)
    }
    matrix.value.elements.fill(Number.NaN)
    steady.steady()
    expect(matrix.value.equals(kept)).toBe(true)
    vector.value.set(2, -1, 0.5, 0.5)
    steady.steady()
    expect(vector.value.toArray()).toEqual([1, 0, 0.5, 0.5])
  })
  it('follows a value replaced by one of its kind and restores one replaced by anything else', () => {
    const tint = { value: new THREE.Color(0.2, 0.2, 0.2) as unknown }
    const steady = new SteadyValues().keep(tint as { value: THREE.Color }, 'value', 0, 1)
    const fresh = new THREE.Color(0.6, 0.5, 0.4)
    tint.value = fresh
    expect(steady.steady()).toBe(0)
    tint.value = Number.NaN
    expect(steady.steady()).toBe(1)
    expect(tint.value).toBe(fresh)
    expect(fresh.toArray()).toEqual([0.6, 0.5, 0.4])
    tint.value = null
    steady.steady()
    expect(tint.value).toBe(fresh)
  })
  it('keeps every lighting value a car material hands its shader', () => {
    const paint = new THREE.MeshPhysicalMaterial({ color: '#336699', clearcoat: 1 })
    const steady = steadySurface(paint)
    const color = paint.color.clone()
    paint.color.setRGB(Number.NaN, 0, 0)
    paint.roughness = Number.NaN
    paint.metalness = Number.POSITIVE_INFINITY
    paint.clearcoat = Number.NaN
    paint.clearcoatRoughness = Number.NaN
    paint.envMapIntensity = Number.NaN
    paint.opacity = Number.NEGATIVE_INFINITY
    paint.normalScale.set(Number.NaN, 1)
    steady.steady()
    expect(paint.color.equals(color)).toBe(true)
    expect(paint.roughness).toBe(1)
    expect(paint.metalness).toBe(0)
    expect(paint.clearcoat).toBe(1)
    expect(paint.clearcoatRoughness).toBe(0)
    expect(paint.envMapIntensity).toBe(1)
    expect(paint.opacity).toBe(1)
    expect(finite(paint.normalScale.toArray())).toBe(true)
    const glass = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.4 })
    const kept = steadySurface(glass)
    glass.opacity = Number.NaN
    kept.steady()
    expect(glass.opacity).toBe(0.4)
    paint.dispose()
    glass.dispose()
  })
  it('steadies values before the first draw of each picture and keeps any earlier hook', () => {
    const material = new THREE.MeshStandardMaterial()
    const level = { value: 0.3 }
    const order: string[] = []
    material.onBeforeRender = () => {
      order.push(`earlier ${level.value}`)
    }
    steadyBeforeRender(material, new SteadyValues().keep(level, 'value', 0, 1))
    level.value = Number.NaN
    const renderer = { info: { render: { frame: 1 } } }
    const draw = () => {
      const call = material.onBeforeRender as (...args: unknown[]) => void
      call.call(material, renderer, null, null, null, null, null)
    }
    draw()
    level.value = 7
    draw()
    renderer.info.render.frame++
    draw()
    expect(order).toEqual(['earlier 0.3', 'earlier 7', 'earlier 1'])
    material.dispose()
  })
})
