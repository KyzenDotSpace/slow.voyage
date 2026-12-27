import * as THREE from 'three'

export const glowTaps = { shrink: 0.75, grow: 0.577, small: 3, reads: 24, gutter: 2 } as const

export const glowSpread = [
  {
    outer: [0.306513, -0.573086, 0.344864, -0.063243],
    inner: [0.402022, 0.219257, -0.534592, 0.189728],
  },
  {
    outer: [0.291273, -0.441601, 0.128745, 0.039314],
    inner: [0.418164, 0.0552, -0.226165, 0.025632],
  },
] as const

export const levelsVertex = `
uniform vec4 places[${glowTaps.small}];
varying vec2 vUv;
flat out int level;
void main() {
  level = int(position.z);
  vUv = position.xy;
  gl_Position = vec4((places[level].xy + position.xy * places[level].zw) * 2.0 - 1.0, 0.0, 1.0);
}`

export const levelsFragment = `
uniform sampler2D source;
uniform vec2 texel;
uniform vec2 sizes[${glowTaps.small}];
varying vec2 vUv;
flat in int level;
const int most = ${glowTaps.reads};
struct Row {
  float at[most];
  float share[most];
  int count;
};
vec4 halves(float spot, out float first) {
  first = floor(spot - ${(glowTaps.shrink + 0.5).toFixed(2)}) + 0.5;
  vec4 away = first + vec4(0.0, 1.0, 2.0, 3.0) - spot;
  return 0.5 * (max(1.0 - abs(away + ${glowTaps.shrink.toFixed(2)}), 0.0) + max(1.0 - abs(away - ${glowTaps.shrink.toFixed(2)}), 0.0));
}
void put(inout Row row, float middle, float share) {
  row.at[row.count] = middle - ${glowTaps.shrink.toFixed(2)};
  row.share[row.count] = share * 0.5;
  row.at[row.count + 1] = middle + ${glowTaps.shrink.toFixed(2)};
  row.share[row.count + 1] = share * 0.5;
  row.count += 2;
}
Row reads(float across, vec4 size) {
  Row row;
  row.count = 0;
  float first;
  if (level == 0) put(row, across * size.x, 1.0);
  else if (level == 1) {
    vec4 share = halves(across * size.y, first);
    for (int index = 0; index < 4; index++)
      if (share[index] > 0.0) put(row, clamp(first + float(index), 0.5, size.y - 0.5) * size.x / size.y, share[index]);
  } else {
    float held[most / 2];
    for (int index = 0; index < most / 2; index++) held[index] = 0.0;
    vec4 share = halves(across * size.z, first);
    float start = 0.0;
    for (int index = 0; index < 4; index++) {
      float inner;
      vec4 part = halves(clamp(first + float(index), 0.5, size.z - 0.5) * size.y / size.z, inner) * share[index];
      if (index == 0) start = inner;
      int from = int(inner - start + 0.5);
      for (int next = 0; next < 4; next++) held[from + next] += part[next];
    }
    for (int index = 0; index < most / 2; index++)
      if (held[index] > 0.0) put(row, clamp(start + float(index), 0.5, size.y - 0.5) * size.x / size.y, held[index]);
  }
  return row;
}
void main() {
  Row across = reads(vUv.x, vec4(sizes[0].x, sizes[1].x, sizes[2].x, 0.0));
  Row up = reads(vUv.y, vec4(sizes[0].y, sizes[1].y, sizes[2].y, 0.0));
  vec3 color = vec3(0.0);
  for (int row = 0; row < up.count; row++)
    for (int column = 0; column < across.count; column++)
      color += texture2D(source, texel * vec2(across.at[column], up.at[row])).rgb * (across.share[column] * up.share[row]);
  gl_FragColor = vec4(color, 1.0);
}`

export const gatherFragment = `
uniform sampler2D source;
uniform sampler2D detail;
uniform vec4 places[${glowTaps.small}];
uniform vec4 inner[${glowTaps.small}];
uniform vec2 texel;
varying vec2 vUv;
vec3 near(int level, vec2 at) {
  return texture2D(source, clamp(places[level].xy + at * texel, inner[level].xy, inner[level].zw)).rgb;
}
vec3 four(int level, vec2 low, vec2 high, vec2 share) {
  return mix(
    mix(near(level, high), near(level, vec2(low.x, high.y)), share.x),
    mix(near(level, vec2(high.x, low.y)), near(level, low), share.x),
    share.y
  );
}
vec2 curve(vec4 shape, vec2 part) {
  return shape.x + part * (shape.y + part * (shape.z + part * shape.w));
}
vec3 wide(int level, vec4 outer, vec4 middle) {
  vec2 spot = vUv * places[level].zw / texel - 0.5;
  vec2 base = floor(spot);
  vec2 part = spot - base;
  vec2 second = curve(middle, part);
  vec2 low = curve(outer, part) + second;
  vec2 fourth = curve(outer, 1.0 - part);
  vec2 high = curve(middle, 1.0 - part) + fourth;
  return four(level, base - 0.5 + second / low, base + 1.5 + fourth / high, low);
}
void main() {
  vec2 spot = vUv * places[0].zw / texel;
  vec3 color = four(0, spot - ${glowTaps.grow.toFixed(3)}, spot + ${glowTaps.grow.toFixed(3)}, vec2(0.5));
  color += ${glowSpread.map(({ outer, inner }, index) => `wide(${index + 1}, vec4(${outer.map((value) => value.toFixed(6)).join(', ')}), vec4(${inner.map((value) => value.toFixed(6)).join(', ')}))`).join(' + ')};
  gl_FragColor = vec4(color + texture2D(detail, vUv).rgb, 1.0);
}`

export function levelLayout(width: number, height: number) {
  const sizes: [number, number][] = []
  let w = width
  let h = height
  for (let level = 0; level < glowTaps.small; level++) {
    w = Math.max(1, Math.floor(w / 2))
    h = Math.max(1, Math.floor(h / 2))
    sizes.push([w, h])
  }
  const [first, second, third] = sizes as [[number, number], [number, number], [number, number]]
  const aside = first[0] + glowTaps.gutter
  const above = second[1] + glowTaps.gutter
  return {
    width: aside + Math.max(second[0], third[0]),
    height: Math.max(first[1], above + third[1]),
    levels: [
      [0, 0, ...first],
      [aside, 0, ...second],
      [aside, above, ...third],
    ] as [number, number, number, number][],
  }
}

export function levelQuads() {
  const geometry = new THREE.BufferGeometry()
  const places: number[] = []
  for (let level = 0; level < glowTaps.small; level++)
    for (const [x, y] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ] as const)
      places.push(x, y, level)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3))
  return geometry
}
