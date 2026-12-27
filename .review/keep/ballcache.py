p='src/game/listed-batch.ts';s=open(p).read()
def r(a,b):
  global s
  assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
r("  _geometryInfo: { start: number; count: number }[]\n","  _geometryInfo: Span[]\n")
r("interface Inner {","""interface Span {
  start: number
  count: number
  boundingSphere: THREE.Sphere | null
}

interface Inner {""")
r("  private shown: Entry[] = []\n","""  private shown: Entry[] = []
  private balls: number[] = []
  private known: (THREE.Sphere | null)[] = []
  private turn = 0
  private turns: number[] = []
""")
r("""  override setMatrixAt(""","""  override addInstance(geometryId: number) {
    const id = super.addInstance(geometryId)
    this.known[id] = null
    return id
  }

  override setMatrixAt(""")
r("    this.moved = true\n    return super","    this.moved = true\n    this.known[instanceId] = null\n    return super")
i=s.index("  private touches("); j=s.index("  arrange(")
s=s[:i]+"""  private touches(id: number, geometryId: number) {
    const { balls, known, inner } = this
    const at = id * 4
    const span = inner._geometryInfo[geometryId] as Span
    if (!known[id] || known[id] !== span.boundingSphere) {
      this.getMatrixAt(id, pose)
      this.getBoundingSphereAt(geometryId, sphere)
      sphere.applyMatrix4(pose)
      balls[at] = sphere.center.x
      balls[at + 1] = sphere.center.y
      balls[at + 2] = sphere.center.z
      balls[at + 3] = sphere.radius
      known[id] = span.boundingSphere
    }
    const x = balls[at] as number
    const y = balls[at + 1] as number
    const z = balls[at + 2] as number
    const least = -(balls[at + 3] as number)
    for (const { normal, constant } of frustum.planes)
      if (normal.x * x + normal.y * y + normal.z * z + constant < least) return false
    return true
  }

"""+s[j:]
r("    shown.length = 0\n","    shown.length = 0\n    const { balls, turns } = this\n    const turn = ++this.turn\n")
r("      entry.depth = sphere.center.sub(eye).dot(forward)\n","""      entry.depth =
        ((balls[id * 4] as number) - eye.x) * forward.x +
        ((balls[id * 4 + 1] as number) - eye.y) * forward.y +
        ((balls[id * 4 + 2] as number) - eye.z) * forward.z
      turns[id] = turn
""")
r("""      const inView = new Set<number>()
      for (const { id } of shown) inView.add(id)
""","")
r("visible && active && !inView.has(id)","visible && active && turns[id] !== turn")
open(p,'w').write(s)
