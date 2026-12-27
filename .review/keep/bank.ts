import * as THREE from 'three'
import { groundRows } from '../../src/game/ground'
import { World, defaults } from '../../src/game/world'
const world = new World({ ...defaults, landscape: 'highlands' })
const it = groundRows(world, 360, new THREE.Color('#4c5a32'), new THREE.Color('#7c8a4c'), 96, 1, 32)
let r = it.next(); while (!r.done) r = it.next()
const g: any = r.value; const geo = g.isBufferGeometry ? g : (g.geometry ?? g.ground ?? Object.values(g).find((v: any) => v?.isBufferGeometry))
const p = geo.attributes.position, n = geo.attributes.normal, c = geo.attributes.color
console.log(Object.keys(geo.attributes), p.count)
const rows = new Map<string, number[]>()
for (let i = 0; i < p.count; i++) { const z = p.getZ(i).toFixed(2); rows.set(z, [...(rows.get(z) ?? []), i]) }
const keys = [...rows.keys()]
for (let q = 16; q < 40; q += 4) { const k = keys[q]!; let line = k + ': '; const list = rows.get(k)!; const s0 = 360 - Number(k); const road = world.road(s0); for (const i of list) { const off = p.getX(i) - road.x; if (off > 5 && off < 18) line += off.toFixed(1) + '/' + (2 * (1 - n.getY(i))).toFixed(2) + ' ' } console.log(line, 'y', road.y.toFixed(1)) }
const x: number[] = rows.get(keys[24]!)!.map((i) => p.getX(i) - world.road(360 - Number(keys[24])).x); console.log(Math.min(...x), Math.max(...x))
for (const s of [405, 410, 415, 420]) { const r = world.road(s); let l = ''; for (let o = 6; o < 18; o += 0.5) l += (world.ground(r.x + o, s) - r.y).toFixed(2) + ' '; console.log(s, l) }
