const fix = async (path: string, picks: ((ours: string, theirs: string) => string)[]) => {
  let n = 0
  const text = await Bun.file(path).text()
  const out = text.replace(/<<<<<<< [^\n]*\n([\s\S]*?)=======\n([\s\S]*?)>>>>>>> [^\n]*\n/g, (_, a, b) => picks[n++]!(a, b))
  if (n !== picks.length) throw new Error(`${path} ${n}`)
  await Bun.write(path, out)
}
const must = (text: string, from: string, to: string) => {
  if (text.split(from).length !== 2) throw new Error(`${text.split(from).length - 1} ${from}`)
  return text.replace(from, () => to)
}
const ours = (a: string) => a
await fix('src/game/ground-blocks.ts', [() => `export function roadBlocks(landscape?: Landscape, season?: Season): Settled {
  const snow = landscape ? covers(landscape, season) : []
  const every = landscape ? offered(landscape) : []
  const sand = every.map((settings) => roadSandiness(terrainColors(settings).base))
  return settledWhere({ roadSnowField: snow, markSnow: snow, roadSandy: sand })
`])
await fix('src/game/long-drive.test.ts', [ours, ours, ours])
await fix('src/game/road-reads.test.ts', [() => `  const body = unrolled(
    main.slice(main.indexOf('#include <map_fragment>'), main.indexOf('vec2 roadTilt = ')),
`])
const glance = '0.05 + 0.95 * pow4(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0))'
await fix('src/game/road-surface.ts', [
  (_, b) => must(b, 'land: { landscape?: Landscape } = {},', 'land: { landscape?: Landscape; season?: Season } = {},'),
  (_, b) => b,
  () => '    this.land.season = season\n',
  (_, b) => b,
  () => `float roadMidJoint = 0.0;
float roadMidOff = roadFrame.x + (roadPatchy - 0.5) * 0.16 + (roadVariation - 0.5) * 0.05;
float roadMidSpread = fwidth(roadMidOff);
if (abs(roadMidOff) < max(\${asphaltLook.lane.seam.toFixed(3)}, roadMidSpread * 1.3)) roadMidJoint = roadLineWide(roadMidOff, \${asphaltLook.lane.seam.toFixed(3)}, roadMidSpread) * roadAged * smoothstep(0.36, 0.56, roadPatchy);
`,
  (_, b) => must(b, 'normal = perturbNormalArb(-vViewPosition, normal, vec2(dFdx(roadRelief), dFdy(roadRelief)), faceDirection);', 'vec2 roadTilt = vec2(dFdx(roadRelief), dFdy(roadRelief));\nnormal = slightTilt(normal, roadTilt, faceDirection);'),
  () => `float roadBare = 1.0 - max(roadDirt * 0.3, max(roadCrumble, roadCreep) * 0.85);
float roadWater = max(roadPuddle, roadSheet * roadBare);
bool roadSoaked = roadWater > 0.0;
bool roadLit = false;
#if NUM_DIR_LIGHTS > 0
roadLit = directLight.color.r + directLight.color.g + directLight.color.b > 0.0;
#endif
float roadGlance = roadSoaked || roadLit ? ${glance} : 0.0;
`,
  (_, b) => must(must(b, 'float roadDryGlow = ', '}\nif (roadLit) {\nfloat roadDryGlow = '), 'pow(max(dot(roadSunMirror, roadSunToward), 0.0), ${fixed(drySheen.power, 1)})', 'pow3(pow3(max(dot(roadSunMirror, roadSunToward), 0.0)))'),
  (_, b) => must(b, 'if (roadWater > 0.0) {', 'if (roadSoaked) {'),
])
const p = 'src/game/road-surface.ts'
let t = await Bun.file(p).text()
t = must(t, 'if (roadSunLow > 0.0 && (roadDamp || roadLit)) {', 'if (roadSunLow > 0.0 && (roadSoaked || roadLit)) {')
t = must(t, 'if (roadDamp) {', 'if (roadSoaked) {')
t = must(t, 'float roadPatchy = fieldVariationAt(roadPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7));', 'float roadPatchy = roadBroad + fieldFineAt(roadPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7));')
t = must(t, 'function settleBlocks(material: THREE.Material, land: { landscape?: Landscape }) {', 'function settleBlocks(material: THREE.Material, land: { landscape?: Landscape; season?: Season }) {')
t = must(t, 'chooseBlocks(shader, roadBlocks(land.landscape))', 'chooseBlocks(shader, roadBlocks(land.landscape, land.season))')
t = must(t, '`${key()}-${blocksKey(roadBlocks(land.landscape))}`', '`${key()}-${blocksKey(roadBlocks(land.landscape, land.season))}`')
await Bun.write(p, t)
