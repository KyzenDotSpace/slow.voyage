const fix = async (path: string, pick: (ours: string, theirs: string, n: number) => string) => {
  let n = 0
  const text = await Bun.file(path).text()
  await Bun.write(path, text.replace(/<<<<<<< [^\n]*\n([\s\S]*?)=======\n([\s\S]*?)>>>>>>> [^\n]*\n/g, (_, a, b) => pick(a, b, n++)))
}
await fix('src/game/cast.ts', (_, b) => b)
await fix('src/game/roaming-meadow.test.ts', () => "import { BufferSwap, swapReach } from './buffer-swap'\n")
await fix('src/game/traffic.ts', (a, b, n) => [
  a + b,
  `    const bodies: Body[] = []
    for (const scene of scenes) {
      const body = await paced(bodySteps(scene))
      const far = body.geometries[4]
      await new Promise((settle) => setTimeout(settle))
      if (far) body.geometries.push(await farBody(far))
      bodies.push(body)
    }
    return paced(this.assemble(bodies))
  }

  private *assemble(bodies: readonly Body[]) {
`,
  `    this.drawOnlyInView(batch)
    const shapes: TrafficShape[] = []
    for (const { geometries, ...shape } of bodies) {
      yield
`,
  `        parts: [ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0, ids[3] ?? 0, ids[4] ?? 0, ids[5] ?? 0],
      })
    }
    this.shapes = shapes
    yield
`][n]!)
const cast = await Bun.file('src/game/cast.ts').text()
await Bun.write('src/game/cast.ts', cast.replace(`    const scale = tall > 0 ? source.height / tall : 1
    const pace = new`, `    const scale = tall > 0 ? source.height / tall : 1
    const span = Math.max(...boundsOf(scene).getSize(new THREE.Vector3()).toArray())
    const geometries: THREE.BufferGeometry[] = []
    scene.traverse((part) => {
      if (part instanceof THREE.SkinnedMesh) geometries.push(part.geometry)
    })
    for (const geometry of geometries) {
      yield
      leanSoon(geometry, span * scale, () => !this.disposed)
    }
    yield
    const pace = new`))
