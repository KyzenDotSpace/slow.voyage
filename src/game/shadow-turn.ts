const soft = /vogelDiskSample\( (\d), 5, phi \) \* radius/g
const angle = /float phi = interleavedGradientNoise\( gl_FragCoord\.xy \) \* PI2;/

const golden = 2.399963229728653

export function softOffset(index: number, count = 5) {
  const reach = Math.sqrt((index + 0.5) / count)
  return [Math.cos(index * golden) * reach, Math.sin(index * golden) * reach] as const
}

const placed = (index: number) => {
  const [x, y] = softOffset(index)
  return `softTurn * vec2( ${x.toFixed(8)}, ${y.toFixed(8)} )`
}

export function turnShadowReadsOnce(chunk: string) {
  const start = chunk.search(angle)
  const end = chunk.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )', start)
  if (start < 0 || end < 0) return chunk
  const filter = chunk.slice(start, end)
  if ([...filter.matchAll(soft)].length !== 5) return chunk
  const turned = filter
    .replace(
      angle,
      (found) => `${found}
				vec2 softSpin = vec2( cos( phi ), sin( phi ) );
				mat2 softTurn = mat2( softSpin * radius, vec2( - softSpin.y, softSpin.x ) * radius );`,
    )
    .replace(soft, (_, index) => placed(Number(index)))
  return chunk.slice(0, start) + turned + chunk.slice(end)
}
