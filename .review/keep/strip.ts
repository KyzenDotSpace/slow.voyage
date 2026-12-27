import * as THREE from 'three'
import { compiled, identity, programsFor, samplers } from '../../src/game/ground-probe'
import { MoorField } from '../../src/game/moor'
import { World, defaults } from '../../src/game/world'
const settings = { ...defaults, landscape: 'highlands' as const }
const world = new World(settings)
const { near, wide } = programsFor('highlands', false, 'summer', true)
const { material } = compiled(settings)
const uniforms: any = { originSteps: 0, bumpScale: 0.02, terrainLightFrame: [0, 0, 0, 0] }
for (const [k, u] of Object.entries(material.fieldUniforms)) { const v: any = (u as any).value; uniforms[k] = v instanceof THREE.Color ? v.toArray() : v }
uniforms.fieldFrost = 0
Object.assign(uniforms, samplers)
const s0 = Number(process.argv[2] ?? 412)
const r = world.road(s0)
const y = (x: number, s: number) => world.ground(x, s)
for (let off = Number(process.argv[3] ?? 7); off < Number(process.argv[4] ?? 11); off += Number(process.argv[5] ?? 0.1)) {
  const at = (dx: number, dy: number) => {
    const x = r.x + off + dx * 0.012, s = s0 - dy * 0.02, h = y(x, s), e = 0.4
    const gx = (y(x + e, s) - y(x - e, s)) / (2 * e), gs = (y(x, s + e) - y(x, s - e)) / (2 * e)
    const l = Math.hypot(gx, 1, gs), normal = [-gx / l, 1 / l, gs / l]
    const camera = [r.x + 1.5, r.y + 2.5, -(s0 - 11)]
    const v = wide.run({ ...uniforms, modelMatrix: identity, cameraPosition: camera, position: [x, h, -s], normal, roadDistance: off - world.roadway.halfWidth, groveCover: 0, bankHeight: h - r.y }).values
    const share = MoorField.of(world).at(x, s, h, normal[1]!, 0.5)
    const uv = [x / 7, s / 7]
    return { ...uniforms, ...v, cameraPosition: camera, vViewPosition: [camera[0]! - x, camera[1]! - h, camera[2]! + s], vNormal: normal, vColor: [share.heather, share.bracken, share.wet], vMapUv: uv, vBumpMapUv: uv, vNormalMapUv: uv, gl_FrontFacing: true, diffuseColor: [0.2, 0.24, 0.09, 1] }
  }
  const { values } = near.quad(at) as any
  const f = (n: string) => `${n} ${Array.isArray(values[n]) ? values[n].map((q: number) => q.toFixed(2)).join('/') : Number(values[n]).toFixed(2)}`
  const own: any = at(0, 0)
  console.log(off.toFixed(1), 'h', own.fieldHeight.toFixed(2), 'slope', own.fieldSlope.toFixed(2), ['rockBlend', 'cutFace', 'grassPocket', 'earthBlend', 'cutRock', 'cutMoss', 'cutLayers', 'moorRag', 'fieldVariation', 'fieldBare', 'fieldScree', 'sheerGround', 'diffuseColor'].map(f).join(' '))
}
