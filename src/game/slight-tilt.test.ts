import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { shaderProbe } from './shader-probe'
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
  const rng = random(8)
  const sided = () => rng() * 2 - 1
  for (let index = 0; index < 200; index++) {
    const facing = new THREE.Vector3(sided() * 0.3, 1, sided() * 0.3).normalize()
    const [across, down] = [
      new THREE.Vector3(1, sided() * 0.1, sided() * 0.2),
      new THREE.Vector3(sided() * 0.2, sided() * 0.1, -8),
    ].map((way) => way.projectOnPlane(facing).multiplyScalar(0.01))
    for (const size of [0.2, leastTilt * 0.999]) {
      const turn = rng() * Math.PI * 2
      const part = size / (Math.abs(Math.cos(turn)) + Math.abs(Math.sin(turn)))
      const { values } = probe.run({
        across: across?.toArray(),
        down: down?.toArray(),
        facing: facing.toArray(),
        rise: [Math.cos(turn) * part, Math.sin(turn) * part],
      })
      const [was, now] = [values.was, values.now].map((value) =>
        new THREE.Vector3().fromArray(value as number[]),
      ) as [THREE.Vector3, THREE.Vector3]
      if (size > leastTilt) expect(now.distanceTo(was)).toBe(0)
      else {
        expect(now.distanceTo(facing)).toBe(0)
        expect(was.distanceTo(facing) * 255).toBeLessThan(0.5)
      }
    }
  }
})

test('slopes are read before the choice, so no pixel reads a neighbour that left it out', () => {
  expect(tiltShader).not.toContain('surf_pos')
  const [slopes = '', chosen = ''] = tiltShader.split('if ( abs( dHdxy.x )')
  expect(slopes.match(/dFd[xy]\( -vViewPosition \)/g)).toHaveLength(2)
  expect(chosen).toContain('return surf_norm;')
  expect(chosen).not.toMatch(/dFd|fwidth/)
  expect(slightTilts()).toBe('#include <slight_tilt>')
  expect(Reflect.get(THREE.ShaderChunk, 'slight_tilt')).toBe(tiltShader)
})
