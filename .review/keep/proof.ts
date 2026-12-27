const root = process.argv[2]!
const { streamProof } = await import(`${root}/scripts/stream-proof`)
const file = `${root}/scripts/stream-proof.json`
const all = await Bun.file(file).json()
all.highlands = await streamProof('highlands')
await Bun.write(file, `${JSON.stringify(all, null, 2)}\n`)
