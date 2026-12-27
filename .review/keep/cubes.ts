const edit = async (p: string, pairs: [string, string][]) => { let t = await Bun.file(p).text(); for (const [a, b] of pairs) { if (t.split(a).length !== 2) throw new Error(p + a); t = t.replace(a, () => b) } await Bun.write(p, t) }
await edit('src/game/glass-cubes.ts', [
["      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)\n", "      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)\n      mesh.count = 0\n"],
["    const world = new THREE.Vector3()\n    for (const point of burst.points) {", "    const world = new THREE.Vector3()\n    if (burst.points.length) {\n      this.road.count = cubeLayout.outside\n      this.cabin.count = cubeLayout.inside\n    }\n    for (const point of burst.points) {"],
["    this.outside = []\n    this.road.instanceMatrix", "    this.outside = []\n    this.road.count = 0\n    this.road.instanceMatrix"],
["    this.inside = []\n    this.cabin.instanceMatrix", "    this.inside = []\n    this.cabin.count = 0\n    this.cabin.instanceMatrix"],
])
await edit('src/game/glass-cubes.test.ts', [["  test('a resting cube on the road is pushed by a tyre', () => {", `  test('no cube is drawn before a pane breaks or after the cubes are cleared', () => {
    const cubes = new GlassCubes()
    const car = new THREE.Group()
    const road = cubes.group.children[0] as THREE.InstancedMesh
    const drawn = () => [road.count, cubes.cabin.count]
    const kept = [road.instanceMatrix.count, cubes.cabin.instanceMatrix.count]
    const seat = { floor: 0.5, halfWidth: 0.6, front: 0.6, rear: 1.2 }
    cubes.fit(car, seat)
    cubes.update(1 / 60, flat, null)
    expect(drawn()).toEqual([0, 0])
    expect(kept).toEqual([cubeLayout.outside, cubeLayout.inside])
    cubes.burst(
      { points: scatter(pane(), 20), inward: new THREE.Vector3(-1, 0, 0), share: 0.5 },
      new THREE.Matrix4(),
      { velocityX: 0, velocityS: 0 },
    )
    expect(drawn()).toEqual(kept)
    cubes.sync('another road')
    expect(drawn()).toEqual([0, cubeLayout.inside])
    cubes.fit(car, seat)
    expect(drawn()).toEqual([0, 0])
    cubes.dispose()
  })

  test('a resting cube on the road is pushed by a tyre', () => {`]])
await edit('src/game/grime.test.ts', [["test('settled snow on the glass melts", `test('the body shader steps over the dirt of a clean car and the coats of an untouched one', () => {
  const grime = new GrimeUniforms()
  const body = new THREE.MeshPhysicalMaterial({ clearcoat: 1 })
  applyGrime(body, grime)
  const shader = compiled(body)
  const paint = shader.fragmentShader
  expect(shader.uniforms.grimeCovers).toBe(grime.cover.touched)
  const worn = paint.indexOf('if (grimeLayered) {')
  const coated = paint.indexOf('if (grimeCoated) {')
  expect(worn).toBeGreaterThan(0)
  expect(coated).toBeGreaterThan(worn)
  for (const part of ['float grimeRag = (grimeCloud(', 'grimeDrift = grimeCloud('])
    expect(paint.indexOf(part)).toBeGreaterThan(worn)
  for (const part of ['texture2D(grimeCoats', 'grimeBubbles = grimeNoise('])
    expect(paint.indexOf(part)).toBeGreaterThan(coated)
  expect(paint.match(/if \\(grimeWorn\\) \\{/g)).toHaveLength(2)
  body.dispose()
})

test('a coat counts as touched from the first drop until every coat is gone', () => {
  const cover = new Coverage()
  expect(cover.touched.value).toBe(0)
  for (const kind of coverKinds) cover.fill(kind, 0)
  expect(cover.touched.value).toBe(0)
  cover.stamp('foam', 'left', 0.5, 0.5, 0.1)
  expect(cover.touched.value).toBe(1)
  cover.fill('paint', 0)
  expect(cover.touched.value).toBe(1)
  cover.fill('foam', 0)
  expect(cover.touched.value).toBe(0)
  cover.raise('rinse', 0)
  expect(cover.touched.value).toBe(0)
  cover.raise('rinse', 0.4)
  expect(cover.touched.value).toBe(1)
})

test('one look at the dirt noise works out each side of its cell once', () => {
  const body = new THREE.MeshPhysicalMaterial()
  applyGrime(body, new GrimeUniforms())
  const paint = compiled(body).fragmentShader
  const from = paint.indexOf('float grimeNoise(')
  const noise = paint.slice(from, paint.indexOf('float grimeCloud('))
  expect(noise).not.toContain('grimeHash(')
  expect(noise.match(/fract\\(/g)).toHaveLength(5)
  body.dispose()
})

test('settled snow on the glass melts`]])
await edit('src/game/skyline.test.ts', [["test('the reflected ridge rises where", `test('a skyline at zero strength is stepped over', () => {
  const paint = new THREE.MeshPhysicalMaterial()
  reflectSkyline(paint)
  const { fragmentShader } = compiled(paint)
  const open = fragmentShader.indexOf('if (skylineStrength * skylineGain > 0.0) {')
  expect(open).toBeGreaterThan(0)
  expect(fragmentShader.indexOf('vec3 skylineView')).toBeGreaterThan(open)
  expect(fragmentShader.indexOf('outgoingLight += skylineSettled')).toBeGreaterThan(open)
  paint.dispose()
})

test('the reflected ridge rises where`]])
