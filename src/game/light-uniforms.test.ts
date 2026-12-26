import { describe, expect, test } from 'bun:test'
import { Color, Matrix4, UniformsLib } from 'three'
import { LightUploads, lightUniforms } from './light-uniforms'

function rig() {
  const sent: string[] = []
  const slot = (id: string) => ({
    id,
    setValue: (_gl: unknown, value: unknown) => {
      sent.push(`${id}=${value}`)
    },
  })
  const slots = [slot('map'), slot('ambientLightColor'), slot('sunShadowMatrix'), slot('opacity')]
  const values = (opacity: number, fresh?: boolean) => ({
    map: { value: 'm' },
    ambientLightColor: { value: 'a', needsUpdate: fresh },
    sunShadowMatrix: { value: 's' },
    opacity: { value: opacity },
  })
  const uploads = new LightUploads()
  const flush = () => sent.splice(0)
  return { slots, values, uploads, flush }
}

describe('light uniforms', () => {
  test('every shared light uniform of the renderer is known', () => {
    const samplers = ['ltc_1', 'ltc_2']
    const known = Object.keys(UniformsLib.lights).filter(
      (name) => !samplers.includes(name) && !/ShadowMap$|^spotLightMap$|^probes/.test(name),
    )
    expect(known.filter((name) => !lightUniforms.has(name))).toEqual([])
  })

  test('lights reach a program once in a pass and again in the next', () => {
    const { slots, values, uploads, flush } = rig()
    uploads.begin()
    uploads.upload(null, slots, values(1, true), null)
    expect(flush()).toEqual(['map=m', 'opacity=1', 'ambientLightColor=a', 'sunShadowMatrix=s'])
    uploads.upload(null, slots, values(2, true), null)
    expect(flush()).toEqual(['map=m', 'opacity=2'])
    uploads.upload(null, [...slots], values(3, true), null)
    expect(flush()).toEqual(['map=m', 'opacity=3'])
    uploads.begin()
    uploads.upload(null, slots, values(1, true), null)
    expect(flush()).toHaveLength(4)
  })

  test('a material that brings its own lights is always written and clears the memory', () => {
    const { slots, values, uploads, flush } = rig()
    uploads.begin()
    uploads.upload(null, slots, values(1, true), null)
    uploads.upload(null, slots, values(1), null)
    expect(flush()).toHaveLength(8)
    uploads.upload(null, slots, values(1, true), null)
    expect(flush()).toHaveLength(4)
  })

  test('matrices are written flat, and only when they change', () => {
    const matrix = new Matrix4().makeTranslation(1, 2, 3)
    const sent: number[][] = []
    const place = (id: string) => ({
      id,
      size: 1,
      setValue: (_gl: unknown, value: unknown) => {
        if (id === 'directionalShadowMatrix') sent.push([...(value as Float32Array)])
      },
    })
    const slots = [place('ambientLightColor'), place('directionalShadowMatrix')]
    const values = {
      ambientLightColor: { value: 'a', needsUpdate: true },
      directionalShadowMatrix: { value: [matrix] },
    }
    const uploads = new LightUploads()
    for (let pass = 0; pass < 3; pass++) {
      uploads.begin()
      uploads.upload(null, slots, values, null)
    }
    expect(sent).toEqual([matrix.toArray()])
    matrix.makeTranslation(4, 5, 6)
    uploads.begin()
    uploads.upload(null, slots, values, null)
    expect(sent[1]).toEqual(matrix.toArray())
  })

  test('the list of a material is kept for each program', () => {
    const uploads = new LightUploads()
    const { slots, values } = rig()
    const own = values(1)
    const list = uploads.listed(slots, own)
    expect(list).toEqual(slots)
    expect(uploads.listed(slots, own)).toBe(list)
    expect(uploads.listed([...slots], own)).not.toBe(list)
  })

  test('each lamp field is written only when it changes', () => {
    const sent: string[] = []
    const field = (id: string, note = id) => ({
      id,
      setValue: (_gl: unknown, value: unknown) => {
        const shown = value instanceof Color ? value.getHexString() : value
        sent.push(`${note}=${shown}`)
      },
    })
    const lamps = [
      { color: new Color('#ff0000'), distance: 4 },
      { color: new Color('#00ff00'), distance: 5 },
    ]
    const program = () => [
      field('ambientLightColor'),
      {
        id: 'pointLights',
        seq: [0, 1].map((lamp) => ({
          id: String(lamp),
          seq: [field('color', `${lamp}.color`), field('distance', `${lamp}.distance`)],
          setValue: () => {},
        })),
        setValue: () => {
          sent.push('whole')
        },
      },
    ]
    const values = (due?: boolean) => ({
      ambientLightColor: { value: 'a', needsUpdate: due },
      pointLights: { value: lamps, needsUpdate: due },
    })
    const uploads = new LightUploads()
    const one = program()
    const two = program()
    const flush = () => sent.splice(0).filter((entry) => !entry.startsWith('ambient'))
    uploads.begin()
    uploads.upload(null, one, values(true), null)
    const all = ['0.color=ff0000', '0.distance=4', '1.color=00ff00', '1.distance=5']
    expect(flush()).toEqual(all)
    uploads.begin()
    ;(lamps[1] as { distance: number }).distance = 6
    uploads.upload(null, one, values(true), null)
    expect(flush()).toEqual(['1.distance=6'])
    uploads.upload(null, two, values(true), null)
    expect(flush()).toEqual([...all.slice(0, 3), '1.distance=6'])
    uploads.upload(null, one, values(), null)
    expect(flush()).toEqual(['whole'])
    uploads.upload(null, one, values(true), null)
    expect(flush()).toHaveLength(4)
  })
})
