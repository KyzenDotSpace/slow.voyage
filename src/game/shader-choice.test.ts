import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { blocksKey, chooseBlocks, chosen, programKey, settledWhere } from './shader-choice'

const none = new Set<string>()
const fold = (
  source: string,
  settled: Record<string, number>,
  shared: ReadonlySet<string> = none,
) => chosen(source, settled, shared).replace(/\s+/g, ' ').trim()

test('a block behind a uniform that is always nought is left out with its uniform and its helpers', () => {
  const source = `uniform float snow;
uniform float wind;
float flake(vec2 place) { return fract(place.x * 3.0); }
void main() {
  vec3 colour = vec3(wind);
  if (snow > 0.0) {
    float cover = flake(colour.xy);
    colour = mix(colour, vec3(1.0), cover * snow);
  }
  gl_FragColor = vec4(colour, 1.0);
}`
  expect(fold(source, { snow: 0 }, new Set(['gl_FragColor']))).toBe(
    'uniform float wind; void main() { vec3 colour = vec3(wind); gl_FragColor = vec4(colour, 1.0); }',
  )
  expect(fold(source, {}, new Set(['gl_FragColor']))).toBe(source.replace(/\s+/g, ' '))
})

test('a value that is always one loses its test and its factor but keeps the block', () => {
  const source = `uniform float sand;
uniform vec3 tone;
void main() {
  vec3 colour = tone;
  if (sand > 0.0) colour *= mix(vec3(1.0), tone, sand);
  else colour = vec3(0.5);
  gl_FragColor = vec4(colour * sand, 1.0 - sand);
}`
  expect(fold(source, { sand: 1 }, new Set(['gl_FragColor']))).toBe(
    'uniform vec3 tone; void main() { vec3 colour = tone; colour *= tone; gl_FragColor = vec4(colour, 0.0); }',
  )
})

test('any other settled value only decides comparisons and stays a uniform in the sums', () => {
  const source = `uniform float line;
void main() {
  float cover = line < 9000.0 ? 1.0 : 0.5;
  if (line > 100.0) cover *= line;
  gl_FragColor = vec4(cover);
}`
  const text = fold(source, { line: 155 }, new Set(['gl_FragColor']))
  expect(text).toContain('cover *= line;')
  expect(text).toContain('uniform float line;')
  expect(text).not.toContain('if (')
  expect(text).not.toContain('155')
})

test('names that included chunks read are never taken away', () => {
  const source = `void main() {
  float specularStrength = 1.0;
  float spare = 2.0;
  #include <lights_fragment_begin>
}`
  const text = fold(source, {}, new Set(['specularStrength']))
  expect(text).toContain('float specularStrength = 1.0;')
  expect(text).not.toContain('spare')
})

test('a name declared twice keeps its own block, so the two never meet', () => {
  const source = `uniform float live;
uniform float other;
void main() {
  float sum = other;
  if (live > 0.0) { float part = other * 2.0; sum += part; }
  if (other > 0.5) { float part = other * 3.0; sum += part; }
  gl_FragColor = vec4(sum);
}`
  const text = fold(source, { live: 1 }, new Set(['gl_FragColor']))
  expect(text).toContain('{ float part = other * 2.0; sum += part; }')
})

test('a blend that falls away to one side keeps that side together', () => {
  const source = `uniform float sandy;
uniform vec3 tone;
uniform float tuft;
void main() {
  vec3 lone = mix(tone * tuft, tone, sandy);
  gl_FragColor = vec4(lone + tone * mix(0.4 + tuft * 0.45, 0.72, sandy), 1.0);
  gl_FragColor.rgb *= 1.0 - mix(tuft - 0.5, tuft, sandy);
}`
  const text = fold(source, { sandy: 0 }, new Set(['gl_FragColor']))
  expect(text).toContain('vec3 lone = tone * tuft;')
  expect(text).toContain('tone * (0.4 + tuft * 0.45)')
  expect(text).toContain('1.0 - (tuft - 0.5)')
  expect(text).not.toContain('sandy')
})

test('only a value that every offered setting shares counts as settled', () => {
  expect(settledWhere({ same: [2, 2, 2], moves: [0, 0, 1], unknown: [] })).toEqual({ same: 2 })
  expect(blocksKey({})).toBe('')
  expect(blocksKey({ snow: 0, sand: 1 })).toBe('snow:0,sand:1')
})

test('with nothing settled the text stays letter for letter the same', () => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
  const shader = { vertexShader, fragmentShader }
  chooseBlocks(shader, {})
  expect(shader).toEqual({ vertexShader, fragmentShader })
})

test('a wrapped material follows the key of the material below it', () => {
  const material = new THREE.MeshStandardMaterial()
  let look = 'jungle'
  material.customProgramCacheKey = () => look
  const key = programKey(material)
  expect(key()).toBe('jungle')
  look = 'fjord'
  expect(key()).toBe('fjord')
})
