import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { rideable } from './collision'
import { crossingsIn } from './crossings'
import { kerbLayout, kerbReason, kerbs } from './kerbs'
import { roadCoordinates } from './road'
import { retroreflective, roadMarkingMaterial } from './road-surface'
import { chevronSpots, chevronStyles, roadCurvature, roadsideLayout } from './roadside'
import { defaults, World } from './world'

const stretch = 8000

test('kerbs line only the tightest bends and bridge approaches', () => {
  for (const landscape of ['alpine', 'canyon', 'fjord'] as const) {
    const world = new World({ ...defaults, landscape })
    let kerbed = 0
    for (let s = 0; s < stretch; s += kerbLayout.stone) {
      const reason = kerbReason(world, s)
      if (!reason) continue
      kerbed += kerbLayout.stone
      if (reason === 'bend')
        expect(
          Math.max(
            ...[-kerbLayout.run, 0, kerbLayout.run].map((along) =>
              Math.abs(roadCurvature(world, s + along)),
            ),
          ),
        ).toBeGreaterThan(kerbLayout.tight)
      else {
        const bridge = crossingsIn(world, s - 40, 80).find((site) => site.kind === 'bridge')
        if (!bridge) throw new Error('A bridge kerb has no bridge')
        expect(Math.min(Math.abs(s - bridge.start), Math.abs(s - bridge.end))).toBeLessThanOrEqual(
          kerbLayout.approach + 1,
        )
      }
    }
    expect(kerbed / stretch).toBeLessThan(0.05)
  }
})

test('every kerb stone stands off the lane and carries solids the wheels must climb', () => {
  const world = new World({ ...defaults, landscape: 'alpine' })
  let stones = 0
  for (let start = 0; start < stretch; start += 120) {
    const built = kerbs(world, start, 120)
    stones += built.stones.length
    expect(built.solids.length).toBe(built.stones.length * 3)
    for (const solid of built.solids) {
      const { distance } = roadCoordinates(world, solid.x, solid.s)
      expect(Math.abs(distance) - solid.radius).toBeGreaterThan(world.roadway.halfWidth - 0.2)
      expect(solid.rise).toBe(kerbLayout.height)
      expect(solid.material).toBe('masonry')
      expect(rideable(solid, 0.33)).toBe(true)
    }
    for (const stone of built.stones) stone.dispose()
  }
  expect(stones).toBeGreaterThan(20)
})

test('every tight bend gets chevrons on its outside, on the rail where one runs', () => {
  for (const landscape of ['alpine', 'fjord'] as const) {
    const world = new World({ ...defaults, landscape })
    const spots = chevronSpots(world, 0, stretch)
    let railed = 0
    for (const spot of spots) {
      const { distance, s } = roadCoordinates(world, spot.x, spot.s)
      expect(Math.sign(distance)).toBe(Math.sign(roadCurvature(world, s)))
      expect(Math.abs(distance)).toBeGreaterThan(world.roadway.halfWidth + 0.4)
      if (spot.railed) {
        railed++
        expect(Math.abs(distance)).toBeGreaterThan(world.roadway.railOffset)
      }
    }
    expect(railed).toBeGreaterThan(0)
    for (let s = 0; s < stretch; s += 2) {
      if (Math.abs(roadCurvature(world, s)) < 1 / 150) continue
      expect(spots.some((spot) => Math.abs(spot.s - s) < roadsideLayout.chevronSpacing * 3)).toBe(
        true,
      )
    }
  }
  expect(chevronStyles.alpine).toBe('white')
  expect(chevronStyles.desert).toBe('amber')
})

test('boards return the headlights like the road markings do', () => {
  const marking = roadMarkingMaterial({ value: null })
  const material = retroreflective(new THREE.MeshStandardMaterial(), marking.lamp, 'chevron')
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  }
  material.onBeforeCompile(shader as never, {} as never)
  expect((shader.uniforms as Record<string, unknown>).boardLevel).toBe(marking.lamp.level)
  expect(shader.fragmentShader).toContain('totalEmissiveRadiance += diffuseColor.rgb * boardLevel')
  expect(material.customProgramCacheKey()).toBe('retroreflective-chevron')
})
