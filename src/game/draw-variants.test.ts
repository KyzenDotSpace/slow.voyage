import { describe, expect, test } from 'bun:test'
import {
  BackSide,
  BoxGeometry,
  DoubleSide,
  FrontSide,
  InstancedMesh,
  Mesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  Texture,
} from 'three'
import { DrawVariants, emptyDraws } from './draw-variants'

function twice(variants: DrawVariants, material: MeshStandardMaterial) {
  material.side = BackSide
  material.needsUpdate = true
  const back = variants.face(material)
  material.side = FrontSide
  material.needsUpdate = true
  const front = variants.face(material)
  material.side = DoubleSide
  return { back, front }
}

describe('draw variants', () => {
  test('a two pass material keeps one settled material for each face', () => {
    const variants = new DrawVariants()
    const material = new MeshStandardMaterial({ transparent: true, side: DoubleSide })
    const first = twice(variants, material)
    const versions = [first.back.version, first.front.version]
    material.opacity = 0.4
    const second = twice(variants, material)
    expect(second.back).toBe(first.back)
    expect(second.front).toBe(first.front)
    expect([second.back.version, second.front.version]).toEqual(versions)
    expect([second.back.side, second.front.side]).toEqual([BackSide, FrontSide])
    expect(second.back.opacity).toBe(0.4)
    expect(new Set([material.id, second.back.id, second.front.id]).size).toBe(3)
    material.needsUpdate = true
    const third = twice(variants, material)
    expect(third.back.version).toBe((versions[0] ?? 0) + 1)
    expect(third.front.version).toBe((versions[1] ?? 0) + 1)
  })

  test('single sided materials are drawn as they are', () => {
    const variants = new DrawVariants()
    const front = new MeshStandardMaterial({ transparent: true })
    expect(variants.face(front)).toBe(front)
    const back = new MeshStandardMaterial({ transparent: true, side: BackSide })
    const first = variants.face(back)
    expect(first.side).toBe(BackSide)
    expect(variants.face(back)).toBe(back)
    expect(variants.face(back)).toBe(back)
    const solid = new MeshStandardMaterial({ side: BackSide })
    expect(variants.face(solid)).toBe(solid)
  })

  test('each kind of shadow caster keeps its own material', () => {
    const variants = new DrawVariants()
    const depth = new MeshDepthMaterial()
    const box = new BoxGeometry()
    const plain = new Mesh(box)
    const many = new InstancedMesh(box, undefined, 2)
    const first = variants.cast(depth, plain)
    const other = variants.cast(depth, many)
    expect(other).not.toBe(first)
    expect(variants.cast(depth, many)).toBe(other)
    expect(variants.cast(depth, plain)).toBe(first)
    depth.side = BackSide
    expect(other.side).toBe(BackSide)
    let gone = 0
    other.addEventListener('dispose', () => gone++)
    depth.dispose()
    expect(gone).toBe(1)
  })

  test('an empty mesh is mostly left alone once its programs are warm', () => {
    const variants = new DrawVariants()
    const many = new InstancedMesh(new BoxGeometry(), undefined, 2)
    expect(variants.idle(many)).toBe(false)
    many.count = 0
    let drawn = 0
    for (let time = 0; time < emptyDraws.every; time++) if (!variants.idle(many)) drawn++
    expect(drawn).toBe(emptyDraws.every)
    drawn = 0
    for (let time = 0; time < emptyDraws.every * 10; time++) if (!variants.idle(many)) drawn++
    expect(drawn).toBeLessThan(emptyDraws.every * 2)
    expect(drawn).toBeGreaterThan(0)
    many.count = 1
    expect(variants.idle(many)).toBe(false)
  })

  test('only a cut out shadow reads the texture', () => {
    const variants = new DrawVariants()
    const depth = new MeshDepthMaterial({ map: new Texture() })
    const plain = new Mesh(new BoxGeometry())
    const whole = variants.cast(depth, plain) as MeshDepthMaterial
    expect(whole.map).toBeNull()
    depth.alphaTest = 0.5
    const cut = variants.cast(depth, plain) as MeshDepthMaterial
    expect(cut).not.toBe(whole)
    expect(cut.map).toBe(depth.map)
    expect(cut.alphaTest).toBe(0.5)
  })
})
