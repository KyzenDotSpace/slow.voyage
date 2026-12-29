import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { fieldNoiseLayout } from './field-noise'
import { dustLook, Particles, particleBudget, particleKind, sprayNear } from './particles'

test('particles reuse their slots once the pool for the quality level is full', () => {
  const particles = new Particles({ value: null })
  const tone = new THREE.Color('#ffffff')
  const emit = () =>
    particles.emit(particleKind.smoke, 0, 0, 0, 0, 1, 0, 2, 0.5, 3, 0.2, tone, 0.4, 1)
  expect(emit()).toBe(-1)
  particles.setLevel('high')
  const slots = new Set<number>()
  for (let index = 0; index < particleBudget.high.capacity + 5; index++) slots.add(emit())
  expect(slots.size).toBe(particleBudget.high.capacity)
  expect(emit()).toBe(5)
  expect(particles.mesh.geometry.instanceCount).toBe(particleBudget.high.capacity)
  particles.setLevel('ultra')
  expect(particles.mesh.geometry.instanceCount).toBe(particleBudget.ultra.capacity)
  expect(particleBudget.ultra.capacity).toBeGreaterThan(particleBudget.high.capacity)
  particles.setLevel('off')
  expect(particles.mesh.visible).toBe(false)
  expect(emit()).toBe(-1)
  particles.dispose()
})

test('spray fades out close to the lens so a low camera never sits inside a white sheet', () => {
  const particles = new Particles({ value: null })
  expect(sprayNear[0]).toBeGreaterThan(0)
  expect(sprayNear[1]).toBeGreaterThan(sprayNear[0])
  expect(particles.mesh.material.fragmentShader).toContain(
    `smoothstep(${sprayNear[0].toFixed(1)}, ${sprayNear[1].toFixed(1)}, length(puffWorld - cameraPosition))`,
  )
})

test('a cleared pool is sent whole once and then only where particles are born', () => {
  const particles = new Particles({ value: null })
  particles.setLevel('ultra')
  const { buffer } = particles as unknown as { buffer: THREE.InstancedInterleavedBuffer }
  const born = () => particles.emit(0, 1, 2, 3, 0, 0, 0, 2, 1, 1, 0, new THREE.Color(), 1, 0)
  const sent = () => {
    const ranges = buffer.updateRanges.length
    buffer.onUploadCallback()
    buffer.clearUpdateRanges()
    return ranges
  }
  born()
  particles.update(0)
  expect(sent()).toBe(0)
  born()
  particles.update(0)
  expect(sent()).toBe(1)
  particles.clear()
  born()
  particles.update(0)
  born()
  particles.update(0)
  expect(sent()).toBe(0)
  born()
  particles.update(0)
  expect(sent()).toBe(1)
})

function shaded(name: string, stage: 'vertexShader' | 'fragmentShader', uniform: string) {
  const particles = new Particles({ value: null })
  const { material } = particles.mesh
  const source = new RegExp(`float ${name}\\(([^)]*)\\) \\{([\\s\\S]*?)\\n\\}`).exec(
    material[stage],
  )
  const names = (source?.[1] ?? '').split(',').map((part) => part.trim().split(' ')[1] ?? '')
  const body = (source?.[2] ?? '')
    .replaceAll('float ', 'const ')
    .replace(/\b(pow|max|mix|smoothstep)\(/g, 'gl.$1(')
  const clamp = (value: number) => Math.max(0, Math.min(1, value))
  const gl = {
    pow: Math.pow,
    max: Math.max,
    mix: (from: number, to: number, share: number) => from + (to - from) * share,
    smoothstep: (from: number, to: number, value: number) => {
      const t = clamp((value - from) / (to - from))
      return t * t * (3 - 2 * t)
    },
  }
  const run = new Function('gl', uniform, ...names, body)
  const look = material.uniforms[uniform]?.value
  particles.dispose()
  return (...values: number[]): number => run(gl, look, ...values)
}

function dustSun() {
  const lit = shaded('dustSun', 'fragmentShader', 'dustLight')
  return (facing: number, toward: number, thin: number, hollow = 0) =>
    lit(facing, toward, thin, hollow)
}

test('dust is bright on the sunny side and in shadow on the other', () => {
  const lit = dustSun()
  expect(lit(1, 0, 0)).toBeCloseTo(1, 6)
  expect(lit(-1, 0, 0)).toBeCloseTo(dustLook.shade, 6)
  expect(lit(0.3, 0, 0, 0.5)).toBeLessThan(lit(0.3, 0, 0) * 0.8)
})

test('a low sun behind the cloud lights a rim brighter than the core', () => {
  const lit = dustSun()
  const rim = lit(-0.2, 1, 0.9)
  const core = lit(-0.2, 1, 0.1)
  expect(rim).toBeGreaterThan(core * 1.8)
  expect(rim).toBeGreaterThan(lit(-0.2, -1, 0.9) * 2)
})

test('a thin sunlit patch blends into its cloud instead of standing out as a pale slab', () => {
  const lit = dustSun()
  expect(lit(0.6, 1, 1)).toBeLessThan(lit(0.6, 1, 0.3) * 2)
  const { fragmentShader } = new Particles({ value: null }).mesh.material
  expect(fragmentShader).toContain('smoothstep(0.05, 0.95, billow)')
})

test('dust counts as solid over the sky so it is graded like the ground it came from', () => {
  const { material } = new Particles({ value: null }).mesh
  expect(material.blendSrcAlpha).toBe(THREE.OneMinusDstAlphaFactor)
  expect(material.blendDstAlpha).toBe(THREE.OneFactor)
})

test('puffs that would fill the view thin out smoothly instead of stacking up on the lens', () => {
  const room = shaded('dustRoom', 'vertexShader', 'dustCrowd')
  const [near, far] = dustLook.crowd
  const turns = Array.from({ length: 50 }, (_, index) => index / 50)
  const shown = (reach: number) =>
    turns.reduce((sum, turn) => sum + (room(reach, turn) > 0.01 ? 1 : 0), 0) / turns.length
  expect(shown(near)).toBe(0)
  expect(shown((near + far) / 3)).toBeLessThan(0.6)
  expect(shown(far)).toBe(1)
  for (const turn of turns) {
    expect(room(far, turn)).toBeCloseTo(1, 6)
    for (let reach = 0; reach < far; reach += 0.02)
      expect(Math.abs(room(reach + 0.02, turn) - room(reach, turn))).toBeLessThan(0.08)
  }
})

test('dust lifts while it is young and sinks back before it is gone', () => {
  const { vertexShader } = new Particles({ value: null }).mesh.material
  const sink = Number(/dustSettle \* \(1\.0 - ([\d.]+) \* spent\)/.exec(vertexShader)?.[1])
  const lift = (spent: number) => dustLook.settle * (1 - sink * spent) * spent
  expect(lift(0.4)).toBeGreaterThan(0)
  expect(lift(1)).toBeLessThan(0)
})

test('big puffs meet the ground over a deeper band than small ones, so no flat line shows under a cloud', () => {
  const { fragmentShader } = new Particles({ value: null }).mesh.material
  const [, band] = fragmentShader.match(/dusty \? (.+) : 0\.3, rest\)/) ?? []
  const mix = (from: number, to: number, share: number) => from + (to - from) * share
  const depth = new Function('mix', 'puffRest', 'cloud', `return ${band}`)
  const under = (radius: number, cloud: number): number => depth(mix, { y: radius }, cloud)
  for (const cloud of [0, 0.5, 1]) expect(under(2, cloud)).toBeGreaterThan(under(0.7, cloud) + 0.15)
  expect(under(1.5, 0) - under(1.5, 1)).toBeGreaterThan(1.2)
  expect(fragmentShader).toContain('kind > 0.5 ? 0.6 * clamp(puffRest.y, 1.0, 1.8) : 0.6')
})

test('puffs too faint to see are not drawn while visible ones keep their strength', () => {
  const seen = shaded('dustSeen', 'vertexShader', 'dustFaint')
  expect(seen(dustLook.faint)).toBe(0)
  expect(seen(dustLook.faint * 3)).toBeCloseTo(dustLook.faint * 3, 6)
  expect(seen(0.4)).toBeCloseTo(0.4, 6)
})

test('clear pixels of a puff stop before the lighting is worked out', () => {
  const { fragmentShader } = new Particles({ value: null }).mesh.material
  const stop = fragmentShader.indexOf('if (alpha < 0.003) discard;')
  expect(stop).toBeGreaterThan(0)
  expect(stop).toBeLessThan(fragmentShader.indexOf('vec3 normal = normalize('))
})

test('each puff turns its own way and eases between the few noise cells it spans, so no straight edge shows', () => {
  const { fragmentShader } = new Particles({ value: null }).mesh.material
  expect(fragmentShader).toContain(`* ${fieldNoiseLayout.size.toFixed(1)} - 0.5`)
  expect(fragmentShader).toContain('dusty ? dustEase(swirl) : swirl')
  expect(fragmentShader).toContain('roll * corner * 0.025')
  expect(fragmentShader).toContain('mat2 roll = mat2(1.0);')
  expect(fragmentShader.match(/texture2D\(noiseMap/g)?.length).toBe(3)
})
