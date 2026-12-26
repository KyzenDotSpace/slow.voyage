import { expect, test } from 'bun:test'
import { ShaderChunk } from 'three'
import { planeFittedShadows } from './shadow-filter'
import { leanShadowReads } from './shadow-receiver'

const fitted = planeFittedShadows(ShaderChunk.shadowmap_pars_fragment)

test('the three outer shadow reads come first and settle even light and full shade', () => {
  const lean = leanShadowReads(fitted)
  expect(lean).not.toBe(fitted)
  const start = lean.indexOf('float shadowRim')
  const early = lean.slice(start, lean.indexOf('if ( shadowRim', start))
  const late = lean.slice(lean.indexOf('else shadow =', start), lean.indexOf('* 0.2;', start))
  expect([...early.matchAll(/vogelDiskSample\( (\d)/g)].map(([, index]) => index)).toEqual([
    '2',
    '3',
    '4',
  ])
  expect([...late.matchAll(/vogelDiskSample\( (\d)/g)].map(([, index]) => index)).toEqual([
    '0',
    '1',
  ])
})

test('an edge still gets all five shadow reads and other filters stay as they are', () => {
  const lean = leanShadowReads(fitted)
  expect(lean.match(/planeShadow\( shadowMap, shadowCoord/g)).toHaveLength(5)
  expect(lean).toContain('shadow = ( shadowRim + ')
  const tail = (chunk: string) => chunk.slice(chunk.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )'))
  expect(tail(lean)).toBe(tail(fitted))
  expect(leanShadowReads(lean)).toBe(lean)
  expect(leanShadowReads(ShaderChunk.shadowmap_pars_fragment)).toBe(
    ShaderChunk.shadowmap_pars_fragment,
  )
})
