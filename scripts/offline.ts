import { createHash } from 'node:crypto'
import { carPictureFor } from '../src/game/car-pictures'
import { defaults } from '../src/game/world'

const root = 'dist/client'
const paths = Array.from(new Bun.Glob('**/*').scanSync({ cwd: root, onlyFiles: true }))
  .filter((path) => !['sw.js', '_headers', '404.html'].includes(path) && !path.endsWith('.woff'))
  .sort()
const sources = (folder: string, extension: string) =>
  Array.from(
    new Bun.Glob(`*.${extension}`).scanSync({
      cwd: `src/assets/models/${folder}`,
      onlyFiles: true,
    }),
  ).map((file) => file.slice(0, -extension.length - 1))
const bodies = sources('cars/bodies', 'glb')
const bikes = sources('bikes', 'glb')
const startingPicture = carPictureFor(defaults)
const pictures = sources('cars/thumbs', 'webp').filter(
  (name) => !name.endsWith('-mask') && name !== startingPicture,
)
const builtFrom = (path: string, id: string, pattern: RegExp) =>
  path.startsWith(`assets/${id}-`) && pattern.test(path.slice(8 + id.length))
const shell = paths.filter(
  (path) =>
    /^assets\/[^/]+\.(js|css|woff2)$/.test(path) ||
    /^(index\.html|manifest\.webmanifest|icon\.svg|icon-\d+\.png|apple-touch-icon\.png)$/.test(
      path,
    ),
)
const vehicles = paths.filter(
  (path) =>
    bodies.some((id) => builtFrom(path, id, /^[A-Za-z0-9_-]+\.glb$/)) ||
    bikes.some((id) => builtFrom(path, id, /^[A-Za-z0-9_-]{8}\.glb$/)) ||
    pictures.some((id) => builtFrom(path, id, /^(mask-)?[A-Za-z0-9_-]+\.webp$/)),
)
const firstCopies = paths.filter((path) => /^assets\/[^/]+-first-[\w-]{8}\.avif$/.test(path))
const scenery = paths.filter(
  (path) =>
    path.startsWith('assets/') &&
    !shell.includes(path) &&
    !vehicles.includes(path) &&
    !firstCopies.includes(path),
)
const lazy = paths.filter(
  (path) =>
    !shell.includes(path) &&
    !scenery.includes(path) &&
    !vehicles.includes(path) &&
    !firstCopies.includes(path),
)
const hash = createHash('sha256')
for (const path of paths)
  hash.update(new Uint8Array(await Bun.file(`${root}/${path}`).arrayBuffer()))
const urls = (list: string[]) => JSON.stringify(list.map((path) => `/${path}`))
const result = await Bun.build({
  entrypoints: ['worker/sw.ts'],
  target: 'browser',
  minify: true,
  define: {
    __CACHE_NAME__: JSON.stringify(`slow-voyage-${hash.digest('hex').slice(0, 12)}`),
    __SHELL_URLS__: urls(shell),
    __SCENERY_URLS__: urls(scenery),
    __VEHICLE_URLS__: urls(vehicles),
    __LAZY_URLS__: urls(lazy),
  },
})
if (!result.success) throw new AggregateError(result.logs, 'Offline worker build failed')
const output = result.outputs[0]
if (!output) throw new Error('Offline worker build produced no output')
await Bun.write(`${root}/sw.js`, output)
const megabytes = (list: string[]) =>
  (list.reduce((total, path) => total + Bun.file(`${root}/${path}`).size, 0) / 1048576).toFixed(1)
console.log(
  `Offline cache prepared: ${shell.length} shell files (${megabytes(shell)} MB) installed, ${scenery.length} scenery files (${megabytes(scenery)} MB) and ${vehicles.length} vehicle files (${megabytes(vehicles)} MB) filled later, ${lazy.length} cached on first use`,
)
