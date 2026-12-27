const [root, ...names] = process.argv.slice(2)
for (const f of new Bun.Glob('assets/{routes,ground}-*.js').scanSync(root!)) {
  const lines = (await Bun.file(`${root}/${f}`).text()).split('\n')
  let owner = 'steps', count = 0
  for (const [i, l] of lines.entries()) for (const m of l.matchAll(/function\*\s*(\w*)\s*\(|^\s*(?:static\s+)?\*(\w+)\s*\(|\byield;/g)) {
    if (m[0] !== 'yield;') { owner = m[1] || m[2] || 'steps'; count = 0; continue }
    count++
    if (names.includes(`${owner}#${count}`)) console.log(`== ${owner}#${count} ${f}:${i + 1}\n` + lines.slice(Math.max(0, i - 6), i + 5).join('\n'))
  }
}
