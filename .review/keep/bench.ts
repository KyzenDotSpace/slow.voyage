const [entry] = process.argv.slice(2)
const out = await Bun.build({ entrypoints: [entry as string], target: 'node', outdir: '.review/keep/out', plugins: [{ name: 'assets', setup(b) {
  b.onResolve({ filter: /\?url$|\.(glb|webp|png|jpg|ktx2|mp3|ogg|hdr)(\?|$)/ }, (a) => ({ path: a.path, namespace: 'asset' }))
  b.onLoad({ filter: /.*/, namespace: 'asset' }, () => ({ contents: 'export default ""', loader: 'js' }))
} }] })
if (!out.success) console.log(out.logs)
