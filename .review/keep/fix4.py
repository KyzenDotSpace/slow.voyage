exec(open('/tmp/step2.py').read().split("sub('src")[0])
open('src/game/slight-tilt.ts','w').write("""import { ShaderChunk } from 'three'
import { steadyPerturb } from './steady-bump'

export const leastTilt = 0.001

export const tiltShader = steadyPerturb
  .replace(
    'vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection )',
    'vec3 slightTilt( vec3 surf_norm, vec2 dHdxy, float faceDirection )',
  )
  .replace('dFdx( surf_pos.xyz )', 'dFdx( -vViewPosition )')
  .replace(
    'dFdy( surf_pos.xyz );',
    `dFdy( -vViewPosition );
		if ( abs( dHdxy.x ) + abs( dHdxy.y ) <= ${leastTilt.toFixed(4)} ) return surf_norm;`,
  )

export function slightTilts() {
  Object.assign(ShaderChunk, { slight_tilt: tiltShader })
  return '#include <slight_tilt>'
}
""")
sub('src/game/steady-bump.ts',[("const steadyPerturb =","export const steadyPerturb =")])
sub('src/game/road-surface.ts',[
("${tiltedWhere('roadTilt', roadTiltLeast)}`,","normal = slightTilt(normal, roadTilt, faceDirection);`,"),
("import { tiltedWhere, tiltShader } from","import { slightTilts } from"),
("${tiltShader}\n","${slightTilts()}\n"),
("export const roadTiltLeast = 0.001\n\n",""),
("varying vec2 roadBroad;`","varying float roadBroad;`"),
("roadBroad = vec2(fieldBroadAt(roadPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7)), fieldCoarseAt(roadPosition * 25.0, vec2(0.0, 25.0)));","roadBroad = fieldBroadAt(roadPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7));"),
("float roadPatchy = roadBroad.x + ","float roadPatchy = roadBroad + "),
("float roadVariation = roadBroad.y + fieldMiddleAt(roadPosition * 25.0, vec2(0.0, 25.0)) + fieldFineAt(roadPosition * 25.0, vec2(0.0, 25.0));","float roadVariation = fieldVariationAt(roadPosition * 25.0, vec2(0.0, 25.0));"),
])
sub('src/game/ground.ts',[
("vec2 bumpTilt = bumpRise * bumpScale * bumpKept;\n  ${tiltedWhere('bumpTilt', groundTiltLeast)}","normal = slightTilt(normal, bumpRise * bumpScale * bumpKept, faceDirection);"),
("import { tiltedWhere, tiltShader } from","import { slightTilts } from"),
("${tiltShader}\n","${slightTilts()}\n"),
("export const groundTiltLeast = 0.001\n\n",""),
])
p='src/game/slight-tilt.test.ts'; s=open(p).read()
a=s.index("import { groundTiltLeast"); b=s.index("  const rng = random(8)")
s=s[:a]+"""import { shaderProbe } from './shader-probe'
import { leastTilt, slightTilts, tiltShader } from './slight-tilt'
import { steadyPerturb } from './steady-bump'
import { random } from './world'

const held = (text: string, place: string) =>
  text.replace(`dFdx( ${place} )`, 'across').replace(`dFdy( ${place} )`, 'down')

test('a tilt turns the surface as before, and the turns that are left out are too small to see', async () => {
  const probe = await shaderProbe(
    `uniform vec3 across; uniform vec3 down; uniform vec3 facing; uniform vec2 rise;
${held(steadyPerturb, 'surf_pos.xyz')}
${held(tiltShader, '-vViewPosition')}`,
    'vec3 was = perturbNormalArb(across, facing, rise, 1.0); vec3 now = slightTilt(facing, rise, 1.0);',
    ['was', 'now'],
  )
"""+s[b:]
s=s.replace("[0.2, least]","[0.2, leastTilt * 0.999]").replace("""      expect(now.distanceTo(was)).toBeLessThan(1e-6)
      if (size === least) expect(was.distanceTo(facing) * 255).toBeLessThan(0.5)
""","""      if (size > leastTilt) expect(now.distanceTo(was)).toBe(0)
      else {
        expect(now.distanceTo(facing)).toBe(0)
        expect(was.distanceTo(facing) * 255).toBeLessThan(0.5)
      }
""")
c=s.index("test('slopes are read")
s=s[:c]+"""test('slopes are read before the choice, so no pixel reads a neighbour that left it out', () => {
  expect(tiltShader).not.toContain('surf_pos')
  const [slopes = '', chosen = ''] = tiltShader.split('if ( abs( dHdxy.x )')
  expect(slopes.match(/dFd[xy]\\( -vViewPosition \\)/g)).toHaveLength(2)
  expect(chosen).toContain('return surf_norm;')
  expect(chosen).not.toMatch(/dFd|fwidth/)
  expect(slightTilts()).toBe('#include <slight_tilt>')
  expect(Reflect.get(THREE.ShaderChunk, 'slight_tilt')).toBe(tiltShader)
})
"""
open(p,'w').write(s)
